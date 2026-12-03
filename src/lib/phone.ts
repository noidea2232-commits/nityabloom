/**
 * Normalize Indian mobile numbers to strict E.164 format (+91XXXXXXXXXX).
 * Accepts: 9845012345, 09845012345, 919845012345, +91 98450 12345.
 * Returns null if invalid.
 */
export function normalizeIndianPhone(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');

  let local10: string;
  if (digits.length === 10) {
    local10 = digits;
  } else if (digits.length === 11 && digits.startsWith('0')) {
    local10 = digits.slice(1);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    local10 = digits.slice(2);
  } else {
    return null;
  }

  // Indian mobile numbers start with 6, 7, 8, or 9 and are 10 digits
  if (!/^[6-9]\d{9}$/.test(local10)) {
    return null;
  }

  return `+91${local10}`;
}

export function parseAdminPhones(raw: string | undefined): Set<string> {
  const set = new Set<string>();
  if (!raw) return set;
  for (const part of raw.split(',')) {
    const normalized = normalizeIndianPhone(part.trim());
    if (normalized) set.add(normalized);
  }
  return set;
}
