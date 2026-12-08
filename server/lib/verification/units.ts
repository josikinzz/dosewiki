const MASS_MG_PER_UNIT: Record<string, number> = {
  "µg": 0.001,
  mg: 1,
  g: 1000,
};

const MINUTES_PER_UNIT: Record<string, number> = {
  s: 1 / 60,
  sec: 1 / 60,
  secs: 1 / 60,
  second: 1 / 60,
  seconds: 1 / 60,
  min: 1,
  mins: 1,
  minute: 1,
  minutes: 1,
  h: 60,
  hr: 60,
  hrs: 60,
  hour: 60,
  hours: 60,
  d: 1440,
  day: 1440,
  days: 1440,
  week: 10080,
  weeks: 10080,
};

export function foldDoseUnit(unit: string | null | undefined): string {
  const key = (unit ?? "").trim().replace(/μ/g, "µ").toLowerCase();
  if (key === "ug" || key === "mcg") return "µg";
  return key;
}

export function doseMilligrams(value: number, unit: string | null | undefined): number | null {
  const factor = MASS_MG_PER_UNIT[foldDoseUnit(unit)];
  return factor === undefined ? null : value * factor;
}

export function isMassUnit(unit: string | null | undefined): boolean {
  return MASS_MG_PER_UNIT[foldDoseUnit(unit)] !== undefined;
}

export function durationMinutes(value: number, unit: string | null | undefined): number | null {
  const factor = MINUTES_PER_UNIT[foldDoseUnit(unit)];
  return factor === undefined ? null : value * factor;
}
