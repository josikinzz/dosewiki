const ELEMENTS = new Set(
  (
    "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr " +
    "Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu " +
    "Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr " +
    "Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og D T"
  ).split(" "),
);

const SUBSCRIPT_DIGITS = "₀₁₂₃₄₅₆₇₈₉";
const COMPONENT_SEPARATOR = /\s*[·•∙⋅*]\s*|\./u;
const COEFFICIENT = /^(?:\d+|½|x|n)/u;
const CHARGE = /(?:\d*[+-]|[⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻])$/u;
const SMILES_BRACKET_ATOM = /^\d*([A-Z][a-z]?|se|as|te|c|n|o|p|s|b)/u;
const SMILES_ORGANIC_ATOM = /Cl|Br|[BCNOPSFI]|[bcnops]/gu;

export type FormulaCheck = { ok: true } | { ok: false; reason: string };

function plainDigits(text: string): string {
  return text.replace(/[₀-₉]/gu, (digit) => String(SUBSCRIPT_DIGITS.indexOf(digit)));
}

type ParsedComponent = { elements: string[]; topLevel: string[]; atoms: number; counted: boolean };

function parseComponent(raw: string): ParsedComponent | string {
  const uncharged = raw.replace(COEFFICIENT, "");
  const charge = CHARGE.exec(uncharged);
  const text = charge ? uncharged.slice(0, charge.index) : uncharged;
  const elements: string[] = [];
  const topLevel: string[] = [];
  const stack: string[] = [];
  let atoms = 0;
  let counted = false;
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === "(" || char === "[") {
      stack.push(char === "(" ? ")" : "]");
      index += 1;
      continue;
    }
    if (char === ")" || char === "]") {
      if (stack.pop() !== char) return "Brackets in the formula do not balance.";
      index += 1;
      const count = /^[\d₀-₉]+/u.exec(text.slice(index));
      if (count) { counted = true; index += count[0].length; }
      continue;
    }
    const symbol = /^[A-Z][a-z]?/u.exec(text.slice(index));
    if (!symbol) return `Unexpected "${text.slice(index, index + 12)}" in the formula. Write element symbols with counts, such as C17H21NO4.`;
    let element = symbol[0];
    if (!ELEMENTS.has(element) && element.length === 2 && ELEMENTS.has(element[0])) element = element[0];
    if (!ELEMENTS.has(element)) return `${element} is not an element symbol.`;
    index += element.length;
    const count = /^[\d₀-₉]+/u.exec(text.slice(index));
    if (count) {
      if (Number(plainDigits(count[0])) === 0) return `${element} cannot have a count of zero.`;
      counted = true;
      index += count[0].length;
    }
    if (stack.length === 0) {
      if (topLevel.includes(element)) return `${element} appears twice. Write each element once, with its total count, or check for a truncated symbol such as Cl or Br.`;
      topLevel.push(element);
    }
    elements.push(element);
    atoms += count ? Number(plainDigits(count[0])) : 1;
  }
  if (stack.length > 0) return "Brackets in the formula do not balance.";
  if (elements.length === 0) return "Each part of the formula needs at least one element.";
  return { elements, topLevel, atoms, counted };
}

export function smilesElements(smiles: string): Set<string> {
  const found = new Set<string>();
  const outside = smiles.replace(/\[([^\]]*)\]/gu, (_whole, inner: string) => {
    const atom = SMILES_BRACKET_ATOM.exec(inner);
    if (atom) found.add(atom[1].length === 1 || atom[1] === atom[1].toLowerCase() ? atom[1][0].toUpperCase() + atom[1].slice(1) : atom[1]);
    return " ";
  });
  for (const match of outside.matchAll(SMILES_ORGANIC_ATOM)) found.add(match[0][0].toUpperCase() + match[0].slice(1));
  found.delete("H");
  return found;
}

export function checkMolecularFormula(formula: string, smiles = ""): FormulaCheck {
  const text = formula.trim();
  if (!text) return { ok: true };
  if (/\s/u.test(text.replace(/\s*[·•∙⋅*]\s*/gu, "·"))) {
    return { ok: false, reason: "Enter only the formula, such as C17H21NO4 or C17H21NO4·HCl, without words or spaces." };
  }
  const parts = text.split(COMPONENT_SEPARATOR);
  if (parts.some((part) => !part)) return { ok: false, reason: "A salt or hydrate separator needs a formula on each side." };
  const components: ParsedComponent[] = [];
  for (const part of parts) {
    const parsed = parseComponent(part);
    if (typeof parsed === "string") return { ok: false, reason: parsed };
    components.push(parsed);
  }
  const elements = new Set(components.flatMap((component) => component.elements));
  const expected = smilesElements(smiles.trim());
  if (components.length === 1 && components[0].atoms === 1 && !components[0].counted) {
    const [only] = components[0].elements;
    if (expected.size !== 1 || !expected.has(only)) return { ok: false, reason: `${only} alone is not a molecular formula. Check for a truncated value.` };
  }
  const missing = [...expected].filter((element) => !elements.has(element));
  if (missing.length > 0) {
    return { ok: false, reason: `The SMILES contains ${missing.join(", ")}, which the formula does not. Check for a truncated symbol such as Cl or Br.` };
  }
  return { ok: true };
}
