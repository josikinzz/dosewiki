import { describe, expect, it, vi } from "vitest";

import { buildVerifiedFormalCitationPromotionPlan } from "./formal-citations-promotion.mjs";

const SLUG = "example-substance";
const TITLE = "How phenobarbital revolutionized epilepsy therapy: the story of phenobarbital therapy in epilepsy in the last 100 years";

const paper = {
  id: "example-2012",
  title: TITLE,
  doi: "10.1111/epi.12026",
  pmid: "23205960",
  url: "https://example.com/paper",
};

function liveArticle(references = []) {
  return { slug: SLUG, title: "Example substance", references };
}

function draftWith(references) {
  return {
    slug: SLUG,
    title: "Example substance",
    article: liveArticle(references),
    evidence: [],
    changes: [],
    references,
    gaps: [],
    staleEvidence: [],
  };
}

function verifierReturning(status) {
  return vi.fn(async () => ({
    status,
    findings: status === "verified"
      ? []
      : [{ code: status === "dead" ? "pmid_not_found" : "doi_title_mismatch", field: status === "dead" ? "pmid" : "doi", message: "Example finding" }],
    resolved: { doi: null, pmid: null },
  }));
}

function resolverFetch({ doiTitle, pubmedTitle, pubmedDoi }) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.startsWith("https://doi.org/")) {
      return new Response(JSON.stringify({
        title: doiTitle,
        "container-title": "Epilepsia",
        issued: { "date-parts": [[2012]] },
      }), { status: 200, headers: { "content-type": "application/vnd.citationstyles.csl+json" } });
    }
    const pmid = new URL(url).searchParams.get("id");
    if (!pubmedTitle) {
      return new Response(JSON.stringify({ result: { uids: [pmid], [pmid]: { uid: pmid, error: "cannot get document summary" } } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({
      result: {
        uids: [pmid],
        [pmid]: {
          uid: pmid,
          title: pubmedTitle,
          pubdate: "2012 Dec",
          fulljournalname: "Epilepsia",
          articleids: pubmedDoi ? [{ idtype: "doi", value: pubmedDoi }] : [],
        },
      },
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  return { fetchImpl, calls };
}

describe("formal citation promotion identity gate", () => {
  it("builds the plan when a new reference's DOI and PMID name the paper in its title", async () => {
    const { fetchImpl, calls } = resolverFetch({ doiTitle: TITLE, pubmedTitle: `${TITLE}.`, pubmedDoi: paper.doi });

    const { promotionPlan, checkedReferenceIds } = await buildVerifiedFormalCitationPromotionPlan({
      liveArticle: liveArticle(),
      draft: draftWith([paper]),
      verifyOptions: { fetchImpl, sleepImpl: async () => {} },
    });

    expect(checkedReferenceIds).toEqual(["example-2012"]);
    expect(promotionPlan.writePayload.article.references).toEqual([paper]);
    expect(calls).toHaveLength(2);
  });

  it("refuses the plan when the DOI resolves to a different paper", async () => {
    const { fetchImpl, calls } = resolverFetch({
      doiTitle: "CYP3A4 is the major CYP isoform mediating the in vitro hydroxylation of flunitrazepam",
    });
    const { pmid: _pmid, ...doiOnly } = paper;

    await expect(buildVerifiedFormalCitationPromotionPlan({
      liveArticle: liveArticle(),
      draft: draftWith([doiOnly]),
      verifyOptions: { fetchImpl, sleepImpl: async () => {} },
    })).rejects.toThrow(/Reference example-2012 failed the identity gate \(mismatch\): doi_title_mismatch.*CYP3A4/);
    expect(calls).toEqual(["https://doi.org/10.1111/epi.12026"]);
  });

  it("refuses the plan when the PMID has no PubMed record", async () => {
    const { fetchImpl } = resolverFetch({ doiTitle: TITLE, pubmedTitle: null });

    await expect(buildVerifiedFormalCitationPromotionPlan({
      liveArticle: liveArticle(),
      draft: draftWith([paper]),
      verifyOptions: { fetchImpl, sleepImpl: async () => {} },
    })).rejects.toThrow(/Reference example-2012 failed the identity gate \(dead\): pmid_not_found/);
  });

  it("verifies an existing reference whose identifier changed and refuses a mismatch from an injected verifier", async () => {
    const verifyIdentity = verifierReturning("mismatch");
    const changed = { ...paper, doi: "10.1000/other.1" };

    await expect(buildVerifiedFormalCitationPromotionPlan({
      liveArticle: liveArticle([paper]),
      draft: draftWith([changed]),
      verifyIdentity,
    })).rejects.toThrow(/Reference identity gate refused 1 reference\(s\)\. Reference example-2012 failed the identity gate \(mismatch\)/);
    expect(verifyIdentity.mock.calls[0][0]).toMatchObject({ id: "example-2012", doi: "10.1000/other.1" });
  });

  it("verifies an existing reference whose URL moved to a PMC page while its DOI, PMID, and title stayed the same", async () => {
    const verifyIdentity = verifierReturning("mismatch");
    const movedToPmc = { ...paper, url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3512345/" };

    await expect(buildVerifiedFormalCitationPromotionPlan({
      liveArticle: liveArticle([paper]),
      draft: draftWith([movedToPmc]),
      verifyIdentity,
    })).rejects.toThrow(/Reference identity gate refused 1 reference\(s\)\. Reference example-2012 failed the identity gate \(mismatch\)/);
    expect(verifyIdentity.mock.calls[0][0]).toMatchObject({ id: "example-2012", url: movedToPmc.url });
  });

  it("does not re-verify unchanged references or references without a DOI or PMID", async () => {
    const verifyIdentity = verifierReturning("verified");
    const webpage = { id: "example-page", title: "Example page", url: "https://example.com/page" };

    const { checkedReferenceIds } = await buildVerifiedFormalCitationPromotionPlan({
      liveArticle: liveArticle([paper]),
      draft: draftWith([paper, webpage]),
      verifyIdentity,
    });

    expect(checkedReferenceIds).toEqual([]);
    expect(verifyIdentity).not.toHaveBeenCalled();
  });

  it("verifies every identified reference when the target has no live article", async () => {
    const verifyIdentity = verifierReturning("verified");

    const { checkedReferenceIds } = await buildVerifiedFormalCitationPromotionPlan({
      liveArticle: null,
      draft: draftWith([paper]),
      verifyIdentity,
    });

    expect(checkedReferenceIds).toEqual(["example-2012"]);
  });
});
