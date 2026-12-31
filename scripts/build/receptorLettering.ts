// Adapted from mdl-launch-site src/lib/{monogram,receptor-lettering}.ts at 8c061f5.
// A four-unit cap width. Open counters and a barred I keep the lettering distinct
// at ledger size, independent of font loading and platform text hinting.
const glyph: Record<string, string> = {
  1: "M.5 1.5 2 0V6M.5 6H3.5",
  2: "M0 1.6C.2-.7 4-.6 4 1.5C4 3 0 4.3 0 6H4",
  3: "M0 .8C1-.6 4-.2 4 1.5Q4 3 1.6 3Q4 3 4 4.5C4 6.3 1 6.7 0 5.2",
  4: "M3 6V0L0 4H4",
  6: "M3.8 .6C1.5-1 0 .9 0 3.8C0 6.8 4 6.8 4 4C4 1.9 1.2 1.8 0 3.5",
  7: "M0 0H4L1.3 6",
  5: "M4 0H.4L.2 2.7Q4 1.6 4 4.2C4 6.4 1 6.6 0 5",
  A: "M0 6 1.8 0H2.2L4 6M.7 4H3.3",
  B: "M0 0H2.2C4.4 0 4.4 3 2.2 3H0M2.2 3C4.6 3 4.6 6 2.2 6H0V0",
  C: "M4 1.2C3.5-.6 0-.6 0 2V4C0 6.6 3.5 6.6 4 4.8",
  D: "M0 0H1.7Q4 0 4 2.5V3.5Q4 6 1.7 6H0Z",
  E: "M4 0H0V6H4M0 3H3.2",
  F: "M0 6V0H4M0 3H3",
  G: "M4 1C3-.7 0-.4 0 2V4C0 6.6 4 6.6 4 4V3.3H2.4",
  H: "M0 0V6M0 3H4M4 0V6",
  I: "M.4 0H3.6M2 0V6M.4 6H3.6",
  K: "M0 0V6M4 0L0 3.6M1.6 2.2 4 6",
  L: "M0 0V6H4",
  M: "M0 6V0L2 3.6 4 0V6",
  N: "M0 6V0L4 6V0",
  O: "M0 2C0-.7 4-.7 4 2V4C4 6.7 0 6.7 0 4Z",
  P: "M0 6V0H2.3C4.6 0 4.6 3.4 2.3 3.4H0",
  Q: "M0 2C0-.7 4-.7 4 2V4C4 6.7 0 6.7 0 4ZM2.5 4.6 4.3 6.5",
  R: "M0 6V0H2.3C4.6 0 4.6 3.2 2.3 3.2H0M2.2 3.2 4 6",
  S: "M3.8 .9C3-.6 .1-.2 .1 1.5C.1 3.5 3.9 2.5 3.9 4.5C3.9 6.2 1 6.6 0 5",
  T: "M0 0H4M2 0V6",
  U: "M0 0V4C0 6.7 4 6.7 4 4V0",
  V: "M0 0 2 6 4 0",
  α: "M4 1.4C3.5 4.2 2.6 6 1.5 6C-.6 6-.6 1.4 1.5 1.4C2.8 1.4 3.3 4 4 6",
  β: "M0 6.7V2C0-.7 3.7-.7 3.7 1.3Q3.7 2.8 1.9 2.8C5 2.8 4.5 7 1.6 5.5",
  σ: "M4.5 1.5H2C-.7 1.5-.7 6 2 6C4.5 6 4.5 1.5 2 1.5",
  a: "M.4 2C1.5 1 4 1 4 3V6M4 3.4C-2 2.7-.4 7.8 4 5",
  "+": "M0 3H4M2 1V5",
};

// Keep family headings separate from individual targets, even where the
// original sprite used the same symbol for both (H3, calcium and MAO).
const marks: Readonly<Record<string, string>> = {
  "5-ht1a": "5HT1A",
  "5-ht1b": "5HT1B",
  "5-ht1d": "5HT1D",
  "5-ht1e": "5HT1E",
  "5-ht1f": "5HT1F",
  "5-ht2a": "5HT2A",
  "5-ht2b": "5HT2B",
  "5-ht2c": "5HT2C",
  "5-ht3": "5HT3",
  "5-ht4": "5HT4",
  "5-ht5a": "5HT5A",
  "5-ht6": "5HT6",
  "5-ht7": "5HT7",
  "5-ht7a": "5HT7a",
  "adrenergic-alpha1a": "α1A",
  "adrenergic-alpha1b": "α1B",
  "adrenergic-alpha1d": "α1D",
  "adrenergic-alpha2a": "α2A",
  "adrenergic-alpha2b": "α2B",
  "adrenergic-alpha2c": "α2C",
  "adrenergic-beta1": "β1",
  "adrenergic-beta2": "β2",
  "adrenergic-beta3": "β3",
  cb1: "CB1",
  cb2: "CB2",
  d1: "D1",
  d2: "D2",
  d3: "D3",
  d4: "D4",
  d5: "D5",
  h1: "H1",
  h2: "H2",
  h3: "H3",
  "machr-m1": "M1",
  "machr-m2": "M2",
  "machr-m3": "M3",
  "machr-m4": "M4",
  "machr-m5": "M5",
  dor: "DOR",
  kor: "KOR",
  mor: "MOR",
  nmda: "NMDA",
  "ca-channel": "Ca2+",
  net: "NET",
  dat: "DAT",
  sert: "SERT",
  vmat2: "VMAT2",
  sigma1: "σ1",
  sigma2: "σ2",
  "imidazoline-i1": "I1",
  mt1: "MT1",
  mt2: "MT2",
  "gaba-a": "GABAA",
  "gaba-b": "GABAB",
  nachr: "NACHR",
  "mao-a": "MAOA",
  "mao-b": "MAOB",
  "adenosine-a1": "A1",
  "adenosine-a2a": "A2A",
  "adenosine-a2b": "A2B",
  "adenosine-a3": "A3",
};

// Use the entire 24-unit icon grid for lettering. Keep 5HT together above
// its subtype and give short names a larger cap height on a single line.
function receptorLetters(mark: string) {
  const split = mark.length === 5 || mark.startsWith("5HT") ? 3 : 2;
  const rows =
    mark.length > 3 ? [mark.slice(0, split), mark.slice(split)] : [mark];
  return rows.flatMap((row, line) => {
    const scale = rows.length === 2 ? 1.2 : row.length === 2 ? 1.8 : 1.2;
    const step = row.length === 3 ? 6.6 : 7;
    const y = rows.length === 2 ? 3 + line * 10.8 : 12 - 3 * scale;
    return [...row].map((letter, i) => {
      const x = 12 - 2 * scale + (i - (row.length - 1) / 2) * step * scale;
      if (!glyph[letter]) throw new Error(`Missing receptor letter: ${letter}`);
      return {
        d: glyph[letter],
        transform: `translate(${x} ${y}) scale(${scale})`,
      };
    });
  });
}

// Use the MDL path geometry verbatim, including the stroke scaled with each letter.
export const receptorSymbols = new Map(
  Object.entries(marks).map(([key, mark]) => {
    const slug = `dose-target-${key}`;
    const paths = receptorLetters(mark)
      .map(({ d, transform }) => `<path d="${d}" transform="${transform}"/>`)
      .join("");
    const symbol = `  <symbol id="${slug}" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="square" stroke-linejoin="round" stroke-width="1.35">${paths}</g></symbol>`;
    return [slug, { key, mark, symbol }] as const;
  }),
);
