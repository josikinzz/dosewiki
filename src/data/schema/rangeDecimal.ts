// The range parser accepts decimal bounds. Expand the shortest round-trip
// representation without rounding very small values to zero.
export function rangeDecimal(value: number | null | undefined): string {
  if (value == null) return "";
  const text = String(value);
  if (!text.includes("e")) return text;
  const [coefficient, exponent] = text.split("e");
  const digits = coefficient.replace(/[-.]/g, "");
  const point = 1 + Number(exponent);
  const sign = value < 0 ? "-" : "";
  if (point <= 0) return sign + "0." + "0".repeat(-point) + digits;
  if (point >= digits.length) return sign + digits.padEnd(point, "0");
  return sign + digits.slice(0, point) + "." + digits.slice(point);
}
