import { normalizePhoneNumber } from "./phone.js";

/**
 * TEMPORARY switch (client request, Dec 2026): lets the same mobile
 * number register more than one customer account.
 *
 * Env: ALLOW_DUPLICATE_PHONE_SIGNUP
 *   - unset / empty  → OFF. One account per mobile number (normal rule).
 *   - "*"            → ON for every mobile number.
 *   - "98xxxxxxxx,+9197xxxxxxxx" → ON only for the listed numbers.
 *
 * Read at call time (not module load) because index.js runs
 * dotenv.config() after its imports are evaluated.
 *
 * To restore the rule: empty the variable and restart. The unique
 * phone index is then rebuilt on startup — this FAILS (logged, not
 * fatal) while duplicate accounts still exist, so clean those up first.
 */
function readSetting() {
    return String(process.env.ALLOW_DUPLICATE_PHONE_SIGNUP || "").trim();
}

/** True when the switch is on in any form (all numbers or a list). */
export function isDuplicatePhoneModeEnabled() {
    return readSetting() !== "";
}

/** True when `phone` (any format) may be used for another account. */
export function isDuplicatePhoneAllowed(phone) {
    const setting = readSetting();
    if (!setting) return false;
    if (setting === "*") return true;

    const target = normalizePhoneNumber(phone);
    return setting
        .split(",")
        .map((entry) => normalizePhoneNumber(entry))
        .some((entry) => entry && entry === target);
}
