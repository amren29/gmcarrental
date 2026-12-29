// 00 is an international access prefix, not part of the subscriber number.
// Keep legacy local numbers intact unless a country code follows 00.
function internationalDigits(value: string) {
  const digits = value.replace(/\D/g, "");
  return /^00[1-9]\d{6,14}$/.test(digits) && !value.startsWith("+") ? digits.slice(2) : digits;
}

export function validBookingPhone(value: string) {
  return value.length <= 32 && /^\+?[\d ()-]+$/.test(value) && /^\d{7,15}$/.test(internationalDigits(value));
}

export function normalizedPhone(value: string) {
  const digits = internationalDigits(value);
  return digits.startsWith("0") && !digits.startsWith("00") ? "6" + digits : digits;
}
