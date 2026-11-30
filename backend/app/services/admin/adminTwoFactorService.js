import crypto from "crypto";
import jwt from "jsonwebtoken";
import Admin from "../../models/admin.js";
import OtpSession from "../../modules/otp/otp.model.js";
import logger from "../logger.js";
import { sendSmsIndiaHubOtp } from "../smsIndiaHubService.js";
import { generateOTP, getOtpLength, normalizeMobile } from "../../utils/smsHelpers.js";

const TWO_FACTOR_PURPOSE = "TWO_FACTOR";
const PENDING_TOKEN_PURPOSE = "ADMIN_2FA_PENDING";
const PENDING_TOKEN_TTL = "10m";

function otpHashSecret() {
  return process.env.OTP_HASH_SECRET || process.env.JWT_SECRET || "unsafe-dev-secret";
}

function hashOtp(mobile, otp) {
  return crypto
    .createHmac("sha256", otpHashSecret())
    .update(`${mobile}:Admin:${TWO_FACTOR_PURPOSE}:${otp}`)
    .digest("hex");
}

function safeCompare(left, right) {
  const leftBuffer = Buffer.from(String(left || ""), "hex");
  const rightBuffer = Buffer.from(String(right || ""), "hex");
  if (leftBuffer.length === 0 || leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function isMockOtpEnabled() {
  if (process.env.USE_MOCK_OTP === "true" || process.env.USE_MOCK_OTP === "1") {
    return true;
  }
  if (process.env.USE_REAL_SMS === "true" || process.env.USE_REAL_SMS === "1") {
    return false;
  }
  return process.env.NODE_ENV !== "production";
}

function getExpiryMinutes() {
  const parsed = parseInt(process.env.OTP_EXPIRY_MINUTES || "5", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
}

function getMaxAttempts() {
  const parsed = parseInt(process.env.OTP_MAX_FAILED_ATTEMPTS || "5", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
}

function assertValidMobile(mobile) {
  const normalized = normalizeMobile(mobile);
  if (!/^\d{10}$/.test(normalized)) {
    const error = new Error("A valid 10-digit Indian mobile number is required");
    error.statusCode = 400;
    throw error;
  }
  return normalized;
}

export function maskPhone(phone) {
  const normalized = normalizeMobile(phone);
  if (!normalized) return null;
  return `${"•".repeat(Math.max(0, normalized.length - 2))}${normalized.slice(-2)}`;
}

/**
 * Short-lived token proving the admin already passed the password check.
 * Carries no admin permissions — it can only be exchanged for an OTP send
 * or redeemed (with a correct OTP) for the real login JWT below.
 */
export function issuePendingTwoFactorToken(admin) {
  return jwt.sign(
    { id: admin._id, purpose: PENDING_TOKEN_PURPOSE },
    process.env.JWT_SECRET,
    { expiresIn: PENDING_TOKEN_TTL },
  );
}

export async function resolvePendingTwoFactorToken(token) {
  let decoded;
  try {
    decoded = jwt.verify(String(token || ""), process.env.JWT_SECRET);
  } catch (err) {
    const error = new Error("2FA session expired — please log in again");
    error.statusCode = 401;
    throw error;
  }
  if (!decoded || decoded.purpose !== PENDING_TOKEN_PURPOSE || !decoded.id) {
    const error = new Error("Invalid 2FA session");
    error.statusCode = 401;
    throw error;
  }
  const admin = await Admin.findById(decoded.id);
  if (!admin) {
    const error = new Error("Admin account not found");
    error.statusCode = 404;
    throw error;
  }
  return admin;
}

/**
 * Sends a login OTP to `phone` for `admin`. If the admin already has a
 * verified phone on file, `phone` must match it exactly — a stolen
 * password alone can never redirect OTPs to an attacker-controlled
 * number. Only an admin with NO phone on file yet may supply a new one
 * (first-time 2FA setup), and it isn't persisted until OTP verification
 * succeeds.
 */
export async function sendAdminTwoFactorOtp({ admin, phone }) {
  const normalizedPhone = assertValidMobile(phone);

  if (admin.phone) {
    const existingNormalized = normalizeMobile(admin.phone);
    if (existingNormalized !== normalizedPhone) {
      const error = new Error("Phone number does not match the one on file for this account");
      error.statusCode = 403;
      throw error;
    }
  } else {
    const inUse = await Admin.findOne({
      _id: { $ne: admin._id },
      phone: normalizedPhone,
    }).lean();
    if (inUse) {
      const error = new Error("This phone number is already linked to another admin account");
      error.statusCode = 409;
      throw error;
    }
  }

  const otp = generateOTP(getOtpLength());
  const expiresAt = new Date(Date.now() + getExpiryMinutes() * 60 * 1000);
  const otpHash = hashOtp(normalizedPhone, otp);

  await OtpSession.deleteMany({
    mobile: normalizedPhone,
    userType: "Admin",
    purpose: TWO_FACTOR_PURPOSE,
  });

  const smsResult = isMockOtpEnabled()
    ? { provider: "mock", providerCode: "MOCK" }
    : await sendSmsIndiaHubOtp({ phone: normalizedPhone, otp });

  await OtpSession.create({
    mobile: normalizedPhone,
    userType: "Admin",
    purpose: TWO_FACTOR_PURPOSE,
    otpHash,
    expiresAt,
    maxAttempts: getMaxAttempts(),
  });

  logger.info("Admin 2FA OTP sent", {
    module: "admin-2fa",
    adminId: String(admin._id),
    provider: smsResult.provider,
  });

  const response = {
    sent: true,
    maskedPhone: maskPhone(normalizedPhone),
    expiresInSeconds: getExpiryMinutes() * 60,
  };
  if (isMockOtpEnabled()) {
    response.mockOtp = otp;
  }
  return response;
}

/**
 * Verifies the OTP and, on success, persists `phone` on the admin doc
 * (only meaningful the first time — it's a no-op once already set and
 * matching) and returns the admin ready for the caller to issue the
 * real session JWT.
 */
export async function verifyAdminTwoFactorOtp({ admin, phone, otp }) {
  const normalizedPhone = assertValidMobile(phone);
  const code = String(otp || "").trim();
  const otpPattern = new RegExp(`^\\d{${getOtpLength()}}$`);
  if (!otpPattern.test(code)) {
    const error = new Error(`OTP must be exactly ${getOtpLength()} digits`);
    error.statusCode = 400;
    throw error;
  }

  const session = await OtpSession.findOne({
    mobile: normalizedPhone,
    userType: "Admin",
    purpose: TWO_FACTOR_PURPOSE,
  }).select("+otpHash +expiresAt");

  if (!session) {
    const error = new Error("Invalid or expired OTP — please request a new one");
    error.statusCode = 400;
    throw error;
  }

  const now = new Date();
  if (!session.expiresAt || session.expiresAt <= now) {
    await OtpSession.deleteOne({ _id: session._id });
    const error = new Error("OTP has expired — please request a new one");
    error.statusCode = 400;
    throw error;
  }

  if ((session.attempts || 0) >= (session.maxAttempts || getMaxAttempts())) {
    await OtpSession.deleteOne({ _id: session._id });
    const error = new Error("Maximum OTP verification attempts exceeded — please request a new one");
    error.statusCode = 429;
    throw error;
  }

  const incomingHash = hashOtp(normalizedPhone, code);
  if (!safeCompare(session.otpHash, incomingHash)) {
    const nextAttempts = (session.attempts || 0) + 1;
    if (nextAttempts >= (session.maxAttempts || getMaxAttempts())) {
      await OtpSession.deleteOne({ _id: session._id });
      const error = new Error("Maximum OTP verification attempts exceeded — please request a new one");
      error.statusCode = 429;
      throw error;
    }
    session.attempts = nextAttempts;
    session.lastAttemptAt = now;
    await session.save();

    const error = new Error("Invalid OTP");
    error.statusCode = 400;
    error.attemptsRemaining = (session.maxAttempts || getMaxAttempts()) - nextAttempts;
    throw error;
  }

  await OtpSession.deleteOne({ _id: session._id });

  if (!admin.phone) {
    admin.phone = normalizedPhone;
  }
  admin.twoFactorVerifiedAt = now;
  await admin.save();

  logger.info("Admin 2FA OTP verified", {
    module: "admin-2fa",
    adminId: String(admin._id),
  });

  return admin;
}
