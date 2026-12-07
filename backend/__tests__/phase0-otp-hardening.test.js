import { jest } from "@jest/globals";

const mockCustomerFindOne = jest.fn();
const mockCustomerFind = jest.fn();
const mockCustomerCreate = jest.fn();
const mockCustomerFindById = jest.fn();
const mockCustomerExists = jest.fn().mockResolvedValue(false);

jest.unstable_mockModule("../app/models/customer.js", () => ({
  default: {
    findOne: mockCustomerFindOne,
    find: mockCustomerFind,
    create: mockCustomerCreate,
    findById: mockCustomerFindById,
    exists: mockCustomerExists,
  },
}));

jest.unstable_mockModule("../app/utils/otp.js", () => ({
  generateOTP: jest.fn(() => "1234"),
  useRealSMS: jest.fn(() => false),
}));

const { issueCustomerOtp, verifyCustomerOtpCode } = await import(
  "../app/services/otpAuthService.js"
);

function buildCustomer(overrides = {}) {
  return {
    _id: "customer-1",
    name: "Test User",
    phone: "+919876543210",
    userId: "SE12345678",
    isVerified: false,
    otpHash: null,
    otpExpiresAt: null,
    otpFailedAttempts: 0,
    otpLockedUntil: null,
    otpLastSentAt: null,
    otpSessionVersion: 0,
    save: jest.fn().mockResolvedValue(true),
    ...overrides,
  };
}

// Chainable query mock: `.sort()` returns the query, `.select()` resolves.
function makeQuery(value) {
  const query = {
    sort: jest.fn(() => query),
    select: jest.fn().mockResolvedValue(value),
  };
  return query;
}

function mockFindOneSelect(customerOrNull) {
  mockCustomerFindOne.mockReturnValue(makeQuery(customerOrNull));
  // verifyCustomerOtpCode lists the rows holding a pending OTP.
  mockCustomerFind.mockReturnValue(
    makeQuery(customerOrNull?.otpHash ? [customerOrNull] : []),
  );
}

describe("Phase 0 OTP hardening", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.OTP_RESEND_COOLDOWN_SECONDS = "60";
    process.env.OTP_MAX_FAILED_ATTEMPTS = "5";
    process.env.OTP_LOCKOUT_MINUTES = "10";
    process.env.OTP_HASH_SECRET = "otp-test-secret";
  });

  it("enforces resend cooldown", async () => {
    const customer = buildCustomer({
      phone: "+919876543211",
      otpLastSentAt: new Date(Date.now() - 10 * 1000),
    });
    mockFindOneSelect(customer);

    await expect(
      issueCustomerOtp({
        name: "User 1",
        rawPhone: "9876543211",
        flow: "signup",
        ipAddress: "127.0.0.1",
      }),
    ).rejects.toMatchObject({ statusCode: 429 });
  });

  it("locks out number after repeated OTP verification failures", async () => {
    const customer = buildCustomer({
      phone: "+919876543212",
      otpHash: "some-other-hash",
      otpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
      otpFailedAttempts: 4,
    });
    mockFindOneSelect(customer);

    await expect(
      verifyCustomerOtpCode({
        rawPhone: "9876543212",
        otp: "9999",
        ipAddress: "127.0.0.1",
      }),
    ).rejects.toMatchObject({ statusCode: 423 });

    expect(customer.save).toHaveBeenCalled();
    expect(customer.otpLockedUntil).toBeTruthy();
  });

  it("never stores raw OTP in DB fields", async () => {
    const customer = buildCustomer({
      phone: "+919876543213",
      otpLastSentAt: new Date(Date.now() - 120 * 1000),
    });
    mockFindOneSelect(customer);

    await issueCustomerOtp({
      name: "User 3",
      rawPhone: "9876543213",
      flow: "signup",
      ipAddress: "127.0.0.1",
    });

    expect(customer.otp).toBeUndefined();
    expect(customer.otpHash).toBeTruthy();
    expect(customer.otpHash).not.toBe("1234");
    expect(customer.save).toHaveBeenCalled();
  });

  describe("temporary duplicate-phone mode", () => {
    afterEach(() => {
      delete process.env.ALLOW_DUPLICATE_PHONE_SIGNUP;
    });

    it("rejects signup on a registered number while the switch is off", async () => {
      mockFindOneSelect(buildCustomer({ phone: "+919876543220", isVerified: true }));

      await expect(
        issueCustomerOtp({ name: "Dup", rawPhone: "9876543220", flow: "signup" }),
      ).rejects.toMatchObject({ statusCode: 409, code: "PHONE_ALREADY_REGISTERED" });
    });

    it("creates a second account on a registered number when allowed", async () => {
      process.env.ALLOW_DUPLICATE_PHONE_SIGNUP = "9876543221";
      const fresh = buildCustomer({ _id: "customer-2", phone: "+919876543221" });
      // No abandoned (un-verified) row on this number to re-use.
      mockCustomerFindOne.mockReturnValue(makeQuery(null));
      mockCustomerCreate.mockResolvedValue({ _id: "customer-2" });
      mockCustomerFindById.mockReturnValue(makeQuery(fresh));

      await issueCustomerOtp({ name: "Dup", rawPhone: "9876543221", flow: "signup" });

      expect(mockCustomerFindOne).toHaveBeenCalledWith({
        phone: "+919876543221",
        isVerified: false,
      });
      expect(mockCustomerCreate).toHaveBeenCalledWith(
        expect.objectContaining({ phone: "+919876543221", isVerified: false }),
      );
      expect(fresh.otpHash).toBeTruthy();
    });

    it("keeps blocking numbers that are not on the allowlist", async () => {
      process.env.ALLOW_DUPLICATE_PHONE_SIGNUP = "9000000000";
      mockFindOneSelect(buildCustomer({ phone: "+919876543222", isVerified: true }));

      await expect(
        issueCustomerOtp({ name: "Dup", rawPhone: "9876543222", flow: "signup" }),
      ).rejects.toMatchObject({ code: "PHONE_ALREADY_REGISTERED" });
    });

    it("verifies the account whose pending OTP matches", async () => {
      process.env.ALLOW_DUPLICATE_PHONE_SIGNUP = "*";
      const phone = "+919876543223";
      const expires = new Date(Date.now() + 5 * 60 * 1000);
      // Both rows get an OTP issued; generateOTP is mocked to "1234",
      // so give the newer row a different hash.
      const older = buildCustomer({ _id: "a", phone, isVerified: true });
      mockFindOneSelect(older);
      await issueCustomerOtp({ rawPhone: phone, flow: "login" });
      const newer = buildCustomer({
        _id: "b",
        phone,
        isVerified: true,
        otpHash: "hash-of-another-code",
        otpExpiresAt: expires,
      });
      mockCustomerFind.mockReturnValue(makeQuery([newer, older]));

      const verified = await verifyCustomerOtpCode({ rawPhone: phone, otp: "1234" });

      expect(verified._id).toBe("a");
      expect(newer.otpFailedAttempts).toBe(0);
    });
  });
});
