// Exact money. Amounts are decimal strings outside and whole units of 1/10,000 inside, never floats.
export type Money = { amount: string; currency: string };
const DECIMAL = /^(-?)(\d{1,14})(?:\.(\d{1,4}))?$/;

export function toUnits(amount: string): bigint {
  const m = DECIMAL.exec(amount);
  if (!m) throw new Error(`Not an exact amount: "${amount.slice(0, 30)}"`);
  const units = BigInt(m[2]! + (m[3] ?? "").padEnd(4, "0"));
  return m[1] ? -units : units;
}
/** Two decimals, or up to four when the amount needs them. */
export function fromUnits(units: bigint): string {
  const digits = (units < 0n ? -units : units).toString().padStart(5, "0");
  const fraction = digits.slice(-4).replace(/0{1,2}$/, "");
  return `${units < 0n ? "-" : ""}${digits.slice(0, -4)}.${fraction}`;
}
export const normal = (amount: string) => fromUnits(toUnits(amount));
export const negate = (amount: string) => fromUnits(-toUnits(amount));
export const add = (amounts: string[]) => fromUnits(amounts.reduce((sum, a) => sum + toUnits(a), 0n));
export const magnitude = (amount: string) => { const u = toUnits(amount); return u < 0n ? -u : u; };
export const isDecimal = (value: string) => DECIMAL.test(value);
