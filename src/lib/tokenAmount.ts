/**
 * An amount typed by the user, in atomic units; null when it is not a valid
 * positive amount.
 *
 * Phone keyboards type the decimal separator of the system language, and
 * `parseFloat('1,5')` is 1: a comma counts like a dot. "1,000" is therefore 1, so
 * the amount read must be shown to the user before anything is sent.
 * Mixed or repeated separators are refused.
 */
export function parseAmount(input: string, precision: number): number | null {
  if (!Number.isInteger(precision) || precision < 0 || input.length > 40) return null;
  const m = /^(\d*)(?:[.,](\d*))?$/.exec(input.trim());
  if (!m) return null;
  const whole = m[1];
  const frac = (m[2] ?? '').replace(/0+$/, '');
  if ((!whole && !m[2]) || frac.length > precision) return null;
  // Digits only, no floating point in between.
  const atomic = Number(`${whole}${frac.padEnd(precision, '0')}`);
  return Number.isSafeInteger(atomic) && atomic > 0 ? atomic : null;
}
