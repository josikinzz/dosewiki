import { describe, expect, it } from "vitest";

import {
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
