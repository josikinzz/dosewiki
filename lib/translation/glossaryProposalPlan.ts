import { EMPTY_GLOSSARY_DETAILS, GlossaryDetailsError, normalizeGlossaryDetails, sameGlossaryDetails, type GlossaryDetails, type GlossaryDetailsInput, type MatchCase } from "./glossaryDetails";

export type GlossaryProposal = {
  term: string;
  current?: string | null;
  proposed: string;
  reason: string;
  variants?: string[];
  usageNote?: string;
  reference?: string;
  labelOnly?: boolean;
  matchCase?: MatchCase;
  replaceDraft?: string;
};
export type GlossaryProposalRow = { term: string; target: string; kind: string; status: string; updatedAt: number; details: GlossaryDetails };
export type GlossaryProposalEntry = { sourceId: string; revision: number; draft: { target: string; details: GlossaryDetails } | null; approved?: unknown };
export type ListedGlossaryTerm = { term: string; kind: string };
export type PlannedGlossaryProposal = {
  term: string;
  creates: boolean;
  current: string | null;
  proposed: string;
  reason: string;
  kind: string;
  updatedAt: number | null;
  reviewRevision: number;
  currentDetails: GlossaryDetails | null;
  details: GlossaryDetails;
  replacesDraft: string | null;
};
export type BlockedGlossaryProposal = { term: string; reason: string };

const DETAIL_KEYS = ["variants", "usageNote", "reference", "labelOnly", "matchCase"] as const;

function carried(base: GlossaryDetails, proposal: GlossaryProposal, target: string): GlossaryDetails {
  const merged: GlossaryDetailsInput = { ...base };
  for (const key of DETAIL_KEYS) if (proposal[key] !== undefined) merged[key] = proposal[key];
  return normalizeGlossaryDetails(merged, target);
}

const fold = (term: string) => term.toLowerCase();
const introduces = (proposal: GlossaryProposal) => proposal.current === undefined || proposal.current === null;

export function plansNewGlossaryTerm(proposals: readonly GlossaryProposal[]): boolean {
  return proposals.some(introduces);
}

function listedKind(proposal: GlossaryProposal, listed: readonly ListedGlossaryTerm[]): { kind: string } | { blocked: string } {
  const exact = listed.find((entry) => entry.term === proposal.term);
  if (exact) return { kind: exact.kind };
  const folded = listed.find((entry) => fold(entry.term) === fold(proposal.term));
  return { blocked: folded ? `the code lists this term as ${JSON.stringify(folded.term)}; use that spelling` : "the code does not list this term, so it cannot get a new row" };
}

function rowWithOtherCase(proposal: GlossaryProposal, rows: readonly GlossaryProposalRow[]): GlossaryProposalRow | undefined {
  return rows.find((row) => row.term !== proposal.term && fold(row.term) === fold(proposal.term));
}

function newTermProposal(
  proposal: GlossaryProposal,
  proposed: string,
  rows: readonly GlossaryProposalRow[],
  entries: readonly GlossaryProposalEntry[],
  listed: readonly ListedGlossaryTerm[],
): PlannedGlossaryProposal | string {
  const existing = rows.find((row) => row.term === proposal.term) ?? rowWithOtherCase(proposal, rows);
  if (existing) return `a glossary row already holds this term as ${JSON.stringify(existing.term)} (${existing.status}); write the change against its live wording instead of current: null`;
  if (entries.some((entry) => fold(entry.sourceId) === fold(proposal.term))) return "a review entry already exists for this term without a glossary row";
  const kind = listedKind(proposal, listed);
  if ("blocked" in kind) return kind.blocked;
  if (proposed === "") return "the proposal has no wording";
  if (proposal.replaceDraft !== undefined) return "replaceDraft names a draft, but a new term has no draft to replace";
  let details: GlossaryDetails;
  try {
    details = carried(EMPTY_GLOSSARY_DETAILS, proposal, proposed);
  } catch (error) {
    if (!(error instanceof GlossaryDetailsError)) throw error;
    return error.message;
  }
  return {
    term: proposal.term,
    creates: true,
    current: null,
    proposed,
    reason: proposal.reason,
    kind: kind.kind,
    updatedAt: null,
    reviewRevision: 0,
    currentDetails: null,
    details,
    replacesDraft: null,
  };
}

export function planGlossaryProposals(
  proposals: readonly GlossaryProposal[],
  rows: readonly GlossaryProposalRow[],
  entries: readonly GlossaryProposalEntry[],
  listed: readonly ListedGlossaryTerm[] = [],
): { planned: PlannedGlossaryProposal[]; blocked: BlockedGlossaryProposal[] } {
  const byTerm = new Map(rows.map((row) => [row.term, row]));
  const reviews = new Map(entries.map((entry) => [entry.sourceId, entry]));
  const seen = new Set<string>();
  const planned: PlannedGlossaryProposal[] = [];
  const blocked: BlockedGlossaryProposal[] = [];
  for (const proposal of proposals) {
    const block = (reason: string) => blocked.push({ term: proposal.term, reason });
    if (seen.has(fold(proposal.term))) {
      block("term is listed more than once in the plan");
      continue;
    }
    seen.add(fold(proposal.term));
    const row = byTerm.get(proposal.term);
    const draft = reviews.get(proposal.term)?.draft ?? null;
    const proposed = proposal.proposed.trim();
    if (introduces(proposal)) {
      const outcome = newTermProposal(proposal, proposed, rows, entries, listed);
      if (typeof outcome === "string") block(outcome);
      else planned.push(outcome);
    } else if (!row) block("no glossary row holds this term");
    else if (row.status !== "approved") block("the row is itself an unapproved draft");
    else if (row.target !== proposal.current) block(`live wording is ${JSON.stringify(row.target)}, not the wording the plan was written against`);
    else if (proposed === "") block("the proposal has no wording");
    else if (proposal.replaceDraft === undefined && draft) block("an unapproved draft is already waiting on this term");
    else if (proposal.replaceDraft !== undefined && !draft) block("replaceDraft names a draft, but no draft is waiting on this term");
    else if (proposal.replaceDraft !== undefined && draft && draft.target !== proposal.replaceDraft) block(`the waiting draft is ${JSON.stringify(draft.target)}, not the draft this proposal may replace`);
    else {
      let details: GlossaryDetails;
      try {
        details = carried(draft ? draft.details : row.details, proposal, proposed);
      } catch (error) {
        if (!(error instanceof GlossaryDetailsError)) throw error;
        block(error.message);
        continue;
      }
      if (proposed === row.target.trim() && sameGlossaryDetails(details, row.details)) block("the proposal does not change the wording or the details");
      else planned.push({
        term: proposal.term,
        creates: false,
        current: row.target,
        proposed,
        reason: proposal.reason,
        kind: row.kind,
        updatedAt: row.updatedAt,
        reviewRevision: reviews.get(proposal.term)?.revision ?? 0,
        currentDetails: row.details,
        details,
        replacesDraft: draft ? draft.target : null,
      });
    }
  }
  planned.sort((a, b) => (a.term < b.term ? -1 : a.term > b.term ? 1 : 0));
  return { planned, blocked };
}

export type GlossaryApprovalEntry = { sourceId: string; revision: number; draft: { target: string; context: string; details: GlossaryDetails } | null; approved?: unknown };
export type PlannedGlossaryApproval = {
  term: string;
  kind: string;
  creates: boolean;
  current: string | null;
  proposed: string;
  reason: string;
  updatedAt: number;
  reviewRevision: number;
  currentDetails: GlossaryDetails | null;
  details: GlossaryDetails;
};

function newTermApproval(
  proposal: GlossaryProposal,
  proposed: string,
  row: GlossaryProposalRow | undefined,
  review: GlossaryApprovalEntry | undefined,
  rows: readonly GlossaryProposalRow[],
  listed: readonly ListedGlossaryTerm[],
): PlannedGlossaryApproval | string {
  if (!row) {
    const other = rowWithOtherCase(proposal, rows);
    return other ? `the glossary row holds this term as ${JSON.stringify(other.term)}; use that spelling` : "no glossary row holds this term; save it as a new-term draft with propose-drafts first";
  }
  if (row.status === "approved") return "the row is already approved, so it is not a new term; write the change against its live wording instead of current: null";
  const kind = listedKind(proposal, listed);
  if ("blocked" in kind) return kind.blocked;
  if (row.kind !== kind.kind) return `the row's kind is ${JSON.stringify(row.kind)}, but the code lists the term as ${JSON.stringify(kind.kind)}`;
  if (proposed === "") return "the proposal has no wording";
  const draft = review?.draft ?? null;
  if (!review || !draft) return "no draft is waiting on this term";
  if (review.approved !== undefined && review.approved !== null) return "the review entry already holds an approved wording, so the term is not new";
  if (draft.target !== proposed) return `the waiting draft is ${JSON.stringify(draft.target)}, not the wording the plan approves`;
  if (draft.context !== row.kind) return `the waiting draft changes the kind to ${JSON.stringify(draft.context)}, which the plan does not describe`;
  let details: GlossaryDetails;
  try {
    details = carried(EMPTY_GLOSSARY_DETAILS, proposal, proposed);
  } catch (error) {
    if (!(error instanceof GlossaryDetailsError)) throw error;
    return error.message;
  }
  if (!sameGlossaryDetails(draft.details, details)) return "the waiting draft's details differ from the details the plan describes";
  return {
    term: proposal.term,
    kind: row.kind,
    creates: true,
    current: null,
    proposed,
    reason: proposal.reason,
    updatedAt: row.updatedAt,
    reviewRevision: review.revision,
    currentDetails: null,
    details,
  };
}

export function planGlossaryApprovals(
  proposals: readonly GlossaryProposal[],
  rows: readonly GlossaryProposalRow[],
  entries: readonly GlossaryApprovalEntry[],
  listed: readonly ListedGlossaryTerm[] = [],
): { planned: PlannedGlossaryApproval[]; blocked: BlockedGlossaryProposal[] } {
  const byTerm = new Map(rows.map((row) => [row.term, row]));
  const reviews = new Map(entries.map((entry) => [entry.sourceId, entry]));
  const seen = new Set<string>();
  const planned: PlannedGlossaryApproval[] = [];
  const blocked: BlockedGlossaryProposal[] = [];
  for (const proposal of proposals) {
    const block = (reason: string) => blocked.push({ term: proposal.term, reason });
    if (seen.has(fold(proposal.term))) {
      block("term is listed more than once in the plan");
      continue;
    }
    seen.add(fold(proposal.term));
    const row = byTerm.get(proposal.term);
    const review = reviews.get(proposal.term);
    const draft = review?.draft ?? null;
    const proposed = proposal.proposed.trim();
    if (introduces(proposal)) {
      const outcome = newTermApproval(proposal, proposed, row, review, rows, listed);
      if (typeof outcome === "string") block(outcome);
      else planned.push(outcome);
    } else if (!row) block("no glossary row holds this term");
    else if (row.status !== "approved") block("the row is itself an unapproved draft");
    else if (row.target !== proposal.current) block(`live wording is ${JSON.stringify(row.target)}, not the wording the plan was written against`);
    else if (proposed === "") block("the proposal has no wording");
    else if (!review || !draft) block("no draft is waiting on this term");
    else if (draft.target !== proposed) block(`the waiting draft is ${JSON.stringify(draft.target)}, not the wording the plan approves`);
    else if (draft.context !== row.kind) block(`the waiting draft changes the kind to ${JSON.stringify(draft.context)}, which the plan does not describe`);
    else {
      let details: GlossaryDetails;
      try {
        details = carried(row.details, proposal, proposed);
      } catch (error) {
        if (!(error instanceof GlossaryDetailsError)) throw error;
        block(error.message);
        continue;
      }
      if (!sameGlossaryDetails(draft.details, details)) block("the waiting draft's details differ from the details the plan describes");
      else if (proposed === row.target.trim() && sameGlossaryDetails(details, row.details)) block("the plan does not change the wording or the details");
      else planned.push({
        term: proposal.term,
        kind: row.kind,
        creates: false,
        current: row.target,
        proposed,
        reason: proposal.reason,
        updatedAt: row.updatedAt,
        reviewRevision: review.revision,
        currentDetails: row.details,
        details,
      });
    }
  }
  planned.sort((a, b) => (a.term < b.term ? -1 : a.term > b.term ? 1 : 0));
  return { planned, blocked };
}
