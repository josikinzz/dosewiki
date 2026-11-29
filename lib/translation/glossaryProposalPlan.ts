import { GlossaryDetailsError, normalizeGlossaryDetails, sameGlossaryDetails, type GlossaryDetails, type GlossaryDetailsInput } from "./glossaryDetails";

export type GlossaryProposal = {
  term: string;
  current: string;
  proposed: string;
  reason: string;
  variants?: string[];
  usageNote?: string;
  reference?: string;
  labelOnly?: boolean;
  replaceDraft?: string;
};
export type GlossaryProposalRow = { term: string; target: string; kind: string; status: string; updatedAt: number; details: GlossaryDetails };
export type GlossaryProposalEntry = { sourceId: string; revision: number; draft: { target: string; details: GlossaryDetails } | null };
export type PlannedGlossaryProposal = {
  term: string;
  current: string;
  proposed: string;
  reason: string;
  kind: string;
  updatedAt: number;
  reviewRevision: number;
  currentDetails: GlossaryDetails;
  details: GlossaryDetails;
  replacesDraft: string | null;
};
export type BlockedGlossaryProposal = { term: string; reason: string };

const DETAIL_KEYS = ["variants", "usageNote", "reference", "labelOnly"] as const;

function carried(base: GlossaryDetails, proposal: GlossaryProposal, target: string): GlossaryDetails {
  const merged: GlossaryDetailsInput = { ...base };
  for (const key of DETAIL_KEYS) if (proposal[key] !== undefined) merged[key] = proposal[key];
  return normalizeGlossaryDetails(merged, target);
}

export function planGlossaryProposals(
  proposals: readonly GlossaryProposal[],
  rows: readonly GlossaryProposalRow[],
  entries: readonly GlossaryProposalEntry[],
): { planned: PlannedGlossaryProposal[]; blocked: BlockedGlossaryProposal[] } {
  const byTerm = new Map(rows.map((row) => [row.term, row]));
  const reviews = new Map(entries.map((entry) => [entry.sourceId, entry]));
  const seen = new Set<string>();
  const planned: PlannedGlossaryProposal[] = [];
  const blocked: BlockedGlossaryProposal[] = [];
  for (const proposal of proposals) {
    const block = (reason: string) => blocked.push({ term: proposal.term, reason });
    if (seen.has(proposal.term)) {
      block("term is listed more than once in the plan");
      continue;
    }
    seen.add(proposal.term);
    const row = byTerm.get(proposal.term);
    const draft = reviews.get(proposal.term)?.draft ?? null;
    const proposed = proposal.proposed.trim();
    if (!row) block("no glossary row holds this term");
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
        current: proposal.current,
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

export type GlossaryApprovalEntry = { sourceId: string; revision: number; draft: { target: string; context: string; details: GlossaryDetails } | null };
export type PlannedGlossaryApproval = {
  term: string;
  kind: string;
  current: string;
  proposed: string;
  reason: string;
  updatedAt: number;
  reviewRevision: number;
  currentDetails: GlossaryDetails;
  details: GlossaryDetails;
};

export function planGlossaryApprovals(
  proposals: readonly GlossaryProposal[],
  rows: readonly GlossaryProposalRow[],
  entries: readonly GlossaryApprovalEntry[],
): { planned: PlannedGlossaryApproval[]; blocked: BlockedGlossaryProposal[] } {
  const byTerm = new Map(rows.map((row) => [row.term, row]));
  const reviews = new Map(entries.map((entry) => [entry.sourceId, entry]));
  const seen = new Set<string>();
  const planned: PlannedGlossaryApproval[] = [];
  const blocked: BlockedGlossaryProposal[] = [];
  for (const proposal of proposals) {
    const block = (reason: string) => blocked.push({ term: proposal.term, reason });
    if (seen.has(proposal.term)) {
      block("term is listed more than once in the plan");
      continue;
    }
    seen.add(proposal.term);
    const row = byTerm.get(proposal.term);
    const review = reviews.get(proposal.term);
    const draft = review?.draft ?? null;
    const proposed = proposal.proposed.trim();
    if (!row) block("no glossary row holds this term");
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
        current: proposal.current,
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
