/** Masks all but the last 4 digits of a mobile number: +91 ••••• •3210 */
export function maskMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  return `••••••${digits.slice(-4)}`;
}

/** Normalises Indian mobile numbers to 10 digits. Returns null if invalid. */
export function normaliseMobile(input: string): string | null {
  const digits = (input ?? '').replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}
