import { describe, expect, it, vi } from "vitest";

import {
  assertLegalityPlanReferenceIdentities,
  assertLegalitySourceIdentities,
  buildLegalityCitationPlan,
  legalInstrumentOnBiomedicalHost,
} from "./apply-citations.mjs";

const pubchemCompoundUrl = "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/62436/property/IUPACName,CanonicalSMILES,MolecularFormula/JSON";

function article() {
  return {
    slug: "example-substance",
    title: "Example substance",
    references: [],
    legality: {
      countries: {
        "New Zealand": { status: "Class C", notes: "Controlled.", instrument: "Misuse of Drugs Act 1975" },
      },
    },
  };
}

function draftWithSources(sources) {
  return {
    slug: "example-substance",
    entries: {
      "New Zealand": {
        canonicalStatus: "prohibited",
        instrument: "Misuse of Drugs Act 1975",
        status: "Class C",
        notes: "Controlled.",
        sources,
      },
    },
    corrections: {},
    enrichments: {},
  };
}

function esummaryFetch(records) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const pmid = new URL(url).searchParams.get("id");
    return new Response(JSON.stringify({ result: { uids: [pmid], [pmid]: { uid: pmid, ...records[pmid] } } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { fetchImpl, calls };
}

describe("legality citation source gate", () => {
  it("refuses a statute-titled source hosted on a biomedical record", () => {
    const draft = draftWithSources([{
      url: pubchemCompoundUrl,
      title: "Misuse of Drugs Act 1975, section 2 and Schedule 3",
      supportQuote: "Example quote.",
    }]);

    expect(() => buildLegalityCitationPlan({ article: article(), draft }))
      .toThrow(/New Zealand: "Misuse of Drugs Act 1975, section 2 and Schedule 3" is a legal instrument but points at pubchem\.ncbi\.nlm\.nih\.gov/);
  });

  it("leaves PubChem compound records and papers about a law alone", () => {
    expect(legalInstrumentOnBiomedicalHost({ url: pubchemCompoundUrl, title: "PubChem PUG REST identity properties for CID 62436" })).toBe(false);
    expect(legalInstrumentOnBiomedicalHost({
      url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9632031/",
      title: "Taking the cat-and-mouse game to the next level: different perspectives on the introduction of the German New Psychoactive Substances Act",
    })).toBe(false);
    expect(legalInstrumentOnBiomedicalHost({
      url: "https://example.com/legislation/misuse-of-drugs-act-1975",
      title: "Misuse of Drugs Act 1975, section 2 and Schedule 3",
    })).toBe(false);
  });

  it("refuses a PubMed URL whose PMID names a different paper than the source title", async () => {
    const { fetchImpl } = esummaryFetch({
      11159802: {
        title: "CYP3A4 is the major CYP isoform mediating the in vitro hydroxylation and demethylation of flunitrazepam.",
        pubdate: "2001 Feb",
      },
    });
    const draft = draftWithSources([{
      url: "https://pubmed.ncbi.nlm.nih.gov/11159802/",
      title: "Ind. Code §§ 35-48-1.1-8, 35-48-4-0.5, and 35-48-2-10",
      supportQuote: "Example quote.",
    }]);

    await expect(assertLegalitySourceIdentities(draft, { fetchImpl, sleepImpl: async () => {} }))
      .rejects.toThrow(/pmid_title_mismatch.*CYP3A4 is the major CYP isoform/);
  });

  it("verifies a DOI carried in a publisher link", async () => {
    const calls = [];
    const fetchImpl = async (url) => {
      calls.push(url);
      return new Response(JSON.stringify({
        title: "How phenobarbital revolutionized epilepsy therapy: the story of phenobarbital therapy in epilepsy in the last 100 years",
        "container-title": "Epilepsia",
        issued: { "date-parts": [[2012]] },
      }), { status: 200, headers: { "content-type": "application/vnd.citationstyles.csl+json" } });
    };
    const draft = draftWithSources([{
      url: "https://onlinelibrary.wiley.com/doi/10.1111/epi.12026",
      title: "Controlled drug schedules and prescribing rules",
      supportQuote: "Example quote.",
    }]);

    await expect(assertLegalitySourceIdentities(draft, { fetchImpl, sleepImpl: async () => {} }))
      .rejects.toThrow(/doi_title_mismatch.*How phenobarbital revolutionized/);
    expect(calls).toEqual(["https://doi.org/10.1111/epi.12026"]);
  });

  it("verifies only sources that carry an identifier", async () => {
    const { fetchImpl, calls } = esummaryFetch({
      23205960: {
        title: "How phenobarbital revolutionized epilepsy therapy: the story of phenobarbital therapy in epilepsy in the last 100 years.",
        pubdate: "2012 Dec",
        articleids: [{ idtype: "doi", value: "10.1111/epi.12026" }],
      },
    });
    const draft = draftWithSources([
      {
        url: "https://pubmed.ncbi.nlm.nih.gov/23205960/",
        title: "How phenobarbital revolutionized epilepsy therapy: The story of phenobarbital therapy in epilepsy in the last 100 years",
        supportQuote: "Example quote.",
      },
      { url: pubchemCompoundUrl, title: "PubChem PUG REST identity properties for CID 62436", supportQuote: "" },
    ]);

    await expect(assertLegalitySourceIdentities(draft, { fetchImpl, sleepImpl: async () => {} })).resolves.toBe(1);
    expect(calls).toHaveLength(1);
  });
});

const officialLawUrl = "https://www.legislation.govt.nz/act/public/1975/0116/latest/whole.html";

function verifierReturning(status) {
  return vi.fn(async () => ({
    status,
    findings: status === "verified" ? [] : [{ code: "doi_not_found", field: "doi", message: "doi.org returned HTTP 404" }],
    resolved: { doi: null, pmid: null },
  }));
}

describe("legality citation source type", () => {
  it("marks a source on an official legal host as government_or_regulatory", () => {
    const draft = draftWithSources([{
      url: officialLawUrl,
      title: "Misuse of Drugs Act 1975",
      supportQuote: "Example quote.",
    }]);

    const plan = buildLegalityCitationPlan({ article: article(), draft });
    const [reference] = plan.promotionPlan.article.references;

    expect(reference).toMatchObject({ url: officialLawUrl, sourceType: "government_or_regulatory" });
    expect(reference.metadataProvenance[0].fields).toContain("sourceType");
    expect(plan.promotionPlan.evidence[0].sourceType).toBe("government_or_regulatory");
    expect(plan.promotionPlan.evidence[0].supports[0].sourceType).toBe("government_or_regulatory");
  });

  it("refuses to mark a legality instrument with a source off an official legal host", () => {
    const draft = draftWithSources([{
      url: "https://example.com/legislation/misuse-of-drugs-act-1975",
      title: "Misuse of Drugs Act 1975",
      supportQuote: "Example quote.",
    }]);

    expect(() => buildLegalityCitationPlan({ article: article(), draft }))
      .toThrow(/may cite only government_or_regulatory sources\. Nothing was written\..*New Zealand: example-com-misuse-of-drugs-act-1975 links example\.com/);
  });

  it("refuses an archived capture of a non-official page even though the archive host is neutral", () => {
    const draft = draftWithSources([{
      url: "https://web.archive.org/web/2020/https://example.com/act",
      title: "Misuse of Drugs Act 1975",
      supportQuote: "Example quote.",
    }]);

    expect(() => buildLegalityCitationPlan({ article: article(), draft })).toThrow(/links example\.com/);
  });

  it("keeps an existing government_or_regulatory reference that the source reuses", () => {
    const live = article();
    live.references = [{
      id: "legislation-govt-nz-misuse-of-drugs-act-1975",
      title: "Misuse of Drugs Act 1975",
      url: officialLawUrl,
      sourceType: "government_or_regulatory",
    }];
    const draft = draftWithSources([{ url: officialLawUrl, title: "Misuse of Drugs Act 1975", supportQuote: "Example quote." }]);

    const plan = buildLegalityCitationPlan({ article: live, draft });

    expect(plan.promotionPlan.article.references).toHaveLength(1);
    expect(plan.promotionPlan.article.references[0].sourceType).toBe("government_or_regulatory");
  });
});

describe("legality citation stored source type", () => {
  const offHostUrl = "https://example.com/legislation/misuse-of-drugs-act-1975";

  it("refuses a reused reference off an official host even when it already carries government_or_regulatory", () => {
    const live = article();
    live.references = [{
      id: "example-com-misuse-of-drugs-act-1975",
      title: "Misuse of Drugs Act 1975",
      url: offHostUrl,
      sourceType: "government_or_regulatory",
    }];
    const draft = draftWithSources([{ url: offHostUrl, title: "Misuse of Drugs Act 1975", supportQuote: "Example quote." }]);

    expect(() => buildLegalityCitationPlan({ article: live, draft }))
      .toThrow(/may cite only government_or_regulatory sources\. Nothing was written\..*example-com-misuse-of-drugs-act-1975 links example\.com/);
  });

  it("reconciles a reused reference on an official host to government_or_regulatory despite inspected prior metadata", () => {
    const live = article();
    live.references = [{
      id: "legislation-govt-nz-misuse-of-drugs-act-1975",
      title: "Misuse of Drugs Act 1975",
      url: officialLawUrl,
      sourceType: "secondary",
      metadataProvenance: [{ kind: "inspected", source: "example-review", fields: ["sourceType"] }],
    }];
    const draft = draftWithSources([{ url: officialLawUrl, title: "Misuse of Drugs Act 1975", supportQuote: "Example quote." }]);

    const plan = buildLegalityCitationPlan({ article: live, draft });

    expect(plan.promotionPlan.article.references).toHaveLength(1);
    expect(plan.promotionPlan.article.references[0].sourceType).toBe("government_or_regulatory");
    expect(plan.promotionPlan.evidence[0].sourceType).toBe("government_or_regulatory");
  });
});

describe("legality plan reference identity gate", () => {
  function planWithReferences(liveReferences, plannedReferences) {
    return {
      article: { ...article(), references: liveReferences },
      plan: { promotionPlan: { article: { ...article(), references: plannedReferences } } },
    };
  }

  const paper = {
    id: "smith-2012",
    title: "How phenobarbital revolutionized epilepsy therapy",
    doi: "10.1111/epi.12026",
    url: "https://example.com/paper",
  };

  it("verifies a new reference carrying a DOI and passes when the DOI names that paper", async () => {
    const verifyIdentity = verifierReturning("verified");
    const { article: live, plan } = planWithReferences([], [paper]);

    await expect(assertLegalityPlanReferenceIdentities({ article: live, plan, verifyIdentity })).resolves.toBe(1);
    expect(verifyIdentity).toHaveBeenCalledTimes(1);
    expect(verifyIdentity.mock.calls[0][0]).toMatchObject({ id: "smith-2012", doi: "10.1111/epi.12026" });
  });

  it("fails closed when a merged reference's DOI is dead", async () => {
    const { article: live, plan } = planWithReferences([], [paper]);

    await expect(assertLegalityPlanReferenceIdentities({ article: live, plan, verifyIdentity: verifierReturning("dead") }))
      .rejects.toThrow(/Reference smith-2012 failed the identity gate \(dead\): doi_not_found/);
  });

  it("fails closed when an existing reference's title changes and the DOI names a different paper", async () => {
    const calls = [];
    const fetchImpl = async (url) => {
      calls.push(url);
      return new Response(JSON.stringify({
        title: "CYP3A4 is the major CYP isoform mediating the in vitro hydroxylation of flunitrazepam",
        "container-title": "Example Journal",
        issued: { "date-parts": [[2001]] },
      }), { status: 200, headers: { "content-type": "application/vnd.citationstyles.csl+json" } });
    };
    const { article: live, plan } = planWithReferences([paper], [{ ...paper, title: "Controlled drug schedules" }]);

    await expect(assertLegalityPlanReferenceIdentities({
      article: live,
      plan,
      verifyOptions: { fetchImpl, sleepImpl: async () => {} },
    })).rejects.toThrow(/doi_title_mismatch.*CYP3A4 is the major CYP isoform/);
    expect(calls).toEqual(["https://doi.org/10.1111/epi.12026"]);
  });

  it("skips unchanged references and references without a DOI or PMID", async () => {
    const verifyIdentity = verifierReturning("verified");
    const law = { id: "law", title: "Misuse of Drugs Act 1975", url: officialLawUrl };
    const { article: live, plan } = planWithReferences([paper], [paper, law]);

    await expect(assertLegalityPlanReferenceIdentities({ article: live, plan, verifyIdentity })).resolves.toBe(0);
    expect(verifyIdentity).not.toHaveBeenCalled();
  });
});
