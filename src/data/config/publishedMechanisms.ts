import { slugify } from "@/utils/slug";

/** Longest first, so "partial agonist" is never read as a target acted on by an "agonist". */
export const MECHANISM_ACTIONS = [
  "positive allosteric modulator",
  "negative allosteric modulator",
  "allosteric modulator",
  "reuptake inhibitor",
  "uptake inhibitor",
  "releasing agent",
  "partial agonist",
  "inverse agonist",
  "co-agonist",
  "antagonist",
  "modulator",
  "inhibitor",
  "stimulator",
  "activator",
  "agonist",
  "blocker",
  "opener",
  "ligand",
  "agent",
];

const ACTION_AT_END = new RegExp(`^(.+?) (?:${MECHANISM_ACTIONS.join("|")})$`, "i");
const ANY_ACTION = new RegExp(`\\b(?:${MECHANISM_ACTIONS.join("|")})\\b`, "i");
const DESCRIPTION_ONLY = /^(?:(?:full|partial|weak|potent|selective|(?:high|low|higher|lower)-(?:efficacy|potency|affinity))\s*)+$/i;

const GREEK: Readonly<Record<string, string>> = {
  α: "alpha", β: "beta", γ: "gamma", δ: "delta", κ: "kappa", μ: "mu", µ: "mu", σ: "sigma",
};

// slugify drops Greek letters, which put μ-, κ- and δ-opioid labels on one page.
const mechanismSlug = (base: string) =>
  slugify(base.toLowerCase().replace(/[αβγδκμµσ]/g, (letter) => GREEK[letter]));

/**
 * Other addresses for a published mechanism: differently worded labels, and
 * addresses that existed before Greek letters were spelled out.
 */
const SAME_MECHANISM: Readonly<Record<string, string>> = {
  "cyclooxygenase-2-inhibitor": "COX-2 inhibitor",
  "dopamine-transporter-uptake-inhibitor": "Dopamine reuptake inhibitor",
  "kappa-opioid-receptor-agonist": "κ-opioid receptor agonist",
  "melatonin-receptor-1-agonist": "Melatonin MT1 receptor agonist",
  "melatonin-receptor-2-agonist": "Melatonin MT2 receptor agonist",
  "norepinephrine-transporter-uptake-inhibitor": "Norepinephrine reuptake inhibitor",
  "opioid-receptor-agonist": "μ-opioid receptor agonist",
  "opioid-receptor-allosteric-modulator": "μ-opioid receptor allosteric modulator",
  "opioid-receptor-antagonist": "μ-opioid receptor antagonist",
  "phosphodiesterase-type-5-inhibitor": "Phosphodiesterase-5 inhibitor",
  "phosphodiesterase-type-5-pde5-inhibitor": "Phosphodiesterase-5 inhibitor",
  "serotonin-transporter-uptake-inhibitor": "Serotonin reuptake inhibitor",
  "synaptic-vesicular-amine-transporter-inhibitor": "Vesicular monoamine transporter 2 inhibitor",
  "voltage-gated-calcium-channel-2-subunit-ligand": "Voltage-gated calcium channel α2δ subunit ligand",
};

const QUALIFIERS: Readonly<Record<string, string>> = {
  "barbiturate-site": "Barbiturate site",
  "benzodiazepine-site": "Benzodiazepine site",
  competitive: "Competitive",
  full: "Full",
  "mao-a": "MAO-A",
  "mao-b": "MAO-B",
  moderate: "Moderate",
  "non-competitive": "Non-competitive",
  "non-selective": "Non-selective",
  partial: "Partial",
  reversible: "Reversible",
  selective: "Selective",
  "selective-ssri": "Selective (SSRI)",
  uncompetitive: "Uncompetitive",
};

const SAME_QUALIFIER: Readonly<Record<string, string>> = {
  noncompetitive: "non-competitive",
  nonselective: "non-selective",
};

export interface PublishedMechanism {
  name: string;
  slug: string;
  qualifier?: { slug: string; label: string };
}

function publishedQualifier(qualifier: string | undefined) {
  const written = slugify(qualifier ?? "");
  const slug = SAME_QUALIFIER[written] ?? written;
  const label = QUALIFIERS[slug];
  return label ? { slug, label } : undefined;
}

/**
 * The page a mechanism label belongs to, or null when the label is an assay
 * note and not a target plus an action. Substance articles and the route
 * builder both call this, so a link and its page always agree. An unrecognised
 * qualifier files the substance under the general mechanism.
 */
export function publishedMechanism(base: string, qualifier?: string): PublishedMechanism | null {
  const label = base.trim();
  const partial = label.match(/^(.+) partial agonist$/i);
  if (partial) return publishedMechanism(`${partial[1]} agonist`, "partial");

  const target = label.match(ACTION_AT_END)?.[1];
  if (!target || ANY_ACTION.test(label.slice(0, target.length)) || /[;:]/.test(target) || DESCRIPTION_ONLY.test(target)) {
    return null;
  }
  // "uptake inhibitor" on its own names no target.
  if (MECHANISM_ACTIONS.includes(label.toLowerCase())) return null;

  const name = SAME_MECHANISM[mechanismSlug(label)] ?? label;
  return { name, slug: mechanismSlug(name), qualifier: publishedQualifier(qualifier) };
}

/** Where an older mechanism address lives now, or null when it has not moved. */
export function movedMechanism(slug: string, qualifierSlug?: string) {
  const name = SAME_MECHANISM[slug];
  const currentSlug = name ? mechanismSlug(name) : slug;
  const currentQualifier = qualifierSlug && (SAME_QUALIFIER[qualifierSlug] ?? qualifierSlug);
  return currentSlug === slug && currentQualifier === qualifierSlug
    ? null
    : { mechanismSlug: currentSlug, qualifierSlug: currentQualifier };
}

const QUALIFIER_AFTER_NAME = new Set(["mao-a", "mao-b", "barbiturate-site", "benzodiazepine-site"]);

/** "Full 5-HT2A receptor agonist", "Monoamine oxidase inhibitor (MAO-B)". */
export function qualifiedMechanismName(name: string, qualifierSlug: string): string {
  const label = QUALIFIERS[qualifierSlug];
  if (!label) return name;
  if (QUALIFIER_AFTER_NAME.has(qualifierSlug)) {
    return `${name} (${qualifierSlug.startsWith("mao") ? label : label.toLowerCase()})`;
  }
  const inSentence = /^[A-Z][a-z]/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name;
  return qualifierSlug === "selective-ssri" ? `Selective ${inSentence} (SSRI)` : `${label} ${inSentence}`;
}
