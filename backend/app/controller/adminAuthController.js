import Admin from "../models/admin.js";
import jwt from "jsonwebtoken";
import handleResponse from "../utils/helper.js";
import {
  bootstrapAdminSchema,
  loginAdminSchema,
  validateSchema,
} from "../validation/adminAuthValidation.js";
import {
  ensureSuperAdminRole,
  resolveAdminAccess,
  sanitizeAdminForResponse,
} from "../services/admin/adminRbacService.js";
import {
  issuePendingTwoFactorToken,
  resolvePendingTwoFactorToken,
  sendAdminTwoFactorOtp,
  verifyAdminTwoFactorOtp,
} from "../services/admin/adminTwoFactorService.js";

const PUBLIC_ADMIN_SIGNUP_ENABLED = () =>
  process.env.ENABLE_PUBLIC_ADMIN_SIGNUP === "true";

const generateToken = (admin, access = {}) =>
  jwt.sign(
    {
      id: admin._id,
      role: "admin",
      adminRoleId: access.role?._id || admin.roleId || null,
      adminRoleKey: access.roleKey || access.role?.key || null,
      tokenVersion: Number(admin.tokenVersion || 0),
    },
    process.env.JWT_SECRET,
    { expiresIn: "7d" },
  );

function readBootstrapSecret(req) {
  return String(
    req.headers["x-admin-bootstrap-secret"] ||
      req.body?.adminSecret ||
      "",
  ).trim();
}

async function buildLoginPayload(adminDoc) {
  const access = await resolveAdminAccess(adminDoc._id);
  const token = generateToken(access.admin, access);
  return {
    token,
    admin: sanitizeAdminForResponse(access.admin, access.role),
  };
}

export const bootstrapAdmin = async (req, res) => {
  try {
    const configuredSecret = String(process.env.ADMIN_BOOTSTRAP_SECRET || "").trim();
    if (!configuredSecret) {
      return handleResponse(res, 503, "Admin bootstrap is not configured");
    }

    const suppliedSecret = readBootstrapSecret(req);
    if (!suppliedSecret || suppliedSecret !== configuredSecret) {
      return handleResponse(res, 403, "Invalid admin bootstrap secret");
    }

    const existingCount = await Admin.countDocuments({});
    if (existingCount > 0) {
      return handleResponse(res, 409, "Admin bootstrap is disabled after initial setup");
    }

    const payload = validateSchema(bootstrapAdminSchema, req.body || {});
    const duplicate = await Admin.findOne({ email: payload.email }).lean();
    if (duplicate) {
      return handleResponse(res, 409, "Admin already exists");
    }

    const superRole = await ensureSuperAdminRole();
    const admin = await Admin.create({
      name: payload.name,
      email: payload.email,
      password: payload.password,
      role: "admin",
      roleId: superRole._id,
      isVerified: true,
      isActive: true,
      tokenVersion: 0,
    });

    const loginPayload = await buildLoginPayload(admin);
    return handleResponse(res, 201, "Admin bootstrapped successfully", loginPayload);
  } catch (error) {
    return handleResponse(res, error.statusCode || 500, error.message);
  }
};

export const signupAdmin = async (req, res) => {
  try {
    if (!PUBLIC_ADMIN_SIGNUP_ENABLED()) {
      return handleResponse(
        res,
        403,
        "Public admin signup is disabled. Use secure bootstrap flow.",
      );
    }

    const existingCount = await Admin.countDocuments({});
    if (existingCount > 0) {
      return handleResponse(res, 403, "Public admin signup is disabled after bootstrap");
    }

    const payload = validateSchema(bootstrapAdminSchema, req.body || {});
    const superRole = await ensureSuperAdminRole();
    const admin = await Admin.create({
      name: payload.name,
      email: payload.email,
      password: payload.password,
      role: "admin",
      roleId: superRole._id,
      isVerified: true,
      isActive: true,
      tokenVersion: 0,
    });

    const loginPayload = await buildLoginPayload(admin);
    return handleResponse(res, 201, "Admin registered successfully", loginPayload);
  } catch (error) {
    return handleResponse(res, error.statusCode || 500, error.message);
  }
};

export const loginAdmin = async (req, res) => {
  try {
    const payload = validateSchema(loginAdminSchema, req.body || {});

    const admin = await Admin.findOne({ email: payload.email }).select("+password");
    if (!admin) {
      return handleResponse(res, 401, "Invalid credentials");
    }

    const isMatch = await admin.comparePassword(payload.password);
    if (!isMatch) {
      return handleResponse(res, 401, "Invalid credentials");
    }

    if (admin.isActive === false) {
      return handleResponse(res, 403, "Admin account is disabled");
    }

    if (admin.isVerified === false) {
      return handleResponse(res, 403, "Admin account is not verified");
    }

    // Ensure legacy admins without roleId get super_admin before login.
    if (!admin.roleId) {
      const superRole = await ensureSuperAdminRole();
      admin.roleId = superRole._id;
      if (admin.tokenVersion == null) admin.tokenVersion = 0;
      if (admin.isActive == null) admin.isActive = true;
    }

    admin.lastLogin = new Date();
    await admin.save();

    // Password verified — now require SMS OTP before issuing the real
    // session token. Admins who already have a phone on file get the OTP
    // sent immediately; first-time admins are asked to supply a phone
    // number via /2fa/send before one can be sent.
    const pendingToken = issuePendingTwoFactorToken(admin);
    if (admin.phone) {
      const sendResult = await sendAdminTwoFactorOtp({ admin, phone: admin.phone });
      return handleResponse(res, 200, "OTP sent to your registered phone", {
        twoFactorRequired: true,
        phoneOnFile: true,
        pendingToken,
        ...sendResult,
      });
    }

    return handleResponse(res, 200, "Phone verification required to finish login", {
      twoFactorRequired: true,
      phoneOnFile: false,
      pendingToken,
    });
  } catch (error) {
    return handleResponse(res, error.statusCode || 500, error.message);
  }
};

/**
 * Step 2a (first-time 2FA setup only): admin supplies the phone number to
 * verify and receive their OTP on. Admins who already have a phone on
 * file get their OTP automatically in `loginAdmin` and don't call this.
 */
export const sendAdminTwoFactorOtpController = async (req, res) => {
  try {
    const { pendingToken, phone } = req.body || {};
    const admin = await resolvePendingTwoFactorToken(pendingToken);
    // Resend case: admin already has a phone on file and the client
    // only knows the masked version, so default to the stored one.
    const targetPhone = phone || admin.phone;
    const sendResult = await sendAdminTwoFactorOtp({ admin, phone: targetPhone });
    return handleResponse(res, 200, "OTP sent", sendResult);
  } catch (error) {
    return handleResponse(res, error.statusCode || 500, error.message);
  }
};

/**
 * Step 2b: admin submits the OTP. On success, issues the real admin
 * session JWT — same response shape as `loginAdmin` used to return
 * directly, so the frontend's existing login-success handling still
 * applies unchanged.
 */
export const verifyAdminTwoFactorOtpController = async (req, res) => {
  try {
    const { pendingToken, phone, otp } = req.body || {};
    const admin = await resolvePendingTwoFactorToken(pendingToken);
    const verifiedPhone = phone || admin.phone;
    const verifiedAdmin = await verifyAdminTwoFactorOtp({ admin, phone: verifiedPhone, otp });

    const loginPayload = await buildLoginPayload(verifiedAdmin);
    return handleResponse(res, 200, "Login successful", loginPayload);
  } catch (error) {
    return handleResponse(res, error.statusCode || 500, error.message);
  }
};
