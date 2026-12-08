import { describe, expect, it } from "vitest";

import {
  assertReferenceIdentityVerified,
  referenceIdentityProvenance,
  titleTokenOverlap,
  verifyReferenceIdentity,
} from "./referenceIdentityVerification.mjs";
import { normalizeDoi, normalizePmid } from "./referenceIdentity.mjs";

type Recorded = { status: number; body?: unknown; contentType?: string };

type ResolvedRecord = { title: string; titles: string[]; containerTitle: string | null; year: number | null; doi?: string | null; pmcid?: string | null };

type IdentityResult = {
  status: string;
  findings: Array<{ code: string; field: string; message: string }>;
  resolved: { doi: ResolvedRecord | null; pmid: ResolvedRecord | null };
};

function csl(title: string, containerTitle: string, year: number): Recorded {
  return {
    status: 200,
    contentType: "application/vnd.citationstyles.csl+json",
    body: { title, "container-title": containerTitle, issued: { "date-parts": [[year]] } },
  };
}

function esummary(pmid: string, record: Record<string, unknown>): Recorded {
  return { status: 200, contentType: "application/json", body: { result: { uids: [pmid], [pmid]: { uid: pmid, ...record } } } };
}

function articleIds(ids: Record<string, string>) {
  return Object.entries(ids).map(([idtype, value]) => ({ idtype, value }));
}

function recordedFetch(routes: Record<string, Recorded>) {
  const calls: string[] = [];
  const fetchImpl = async (url: string) => {
    calls.push(url);
    const key = url.startsWith("https://doi.org/")
      ? `doi:${decodeURIComponent(url.slice("https://doi.org/".length))}`
      : `pmid:${new URL(url).searchParams.get("id")}`;
    const recorded = routes[key];
    if (!recorded) throw new Error(`No recorded payload for ${url}`);
    return new Response(recorded.body === undefined ? "" : JSON.stringify(recorded.body), {
      status: recorded.status,
      headers: { "content-type": recorded.contentType ?? "text/html" },
    });
  };
  return { fetchImpl, calls };
}

async function verify(reference: Record<string, unknown>, routes: Record<string, Recorded>): Promise<IdentityResult> {
  const { fetchImpl } = recordedFetch(routes);
  return await verifyReferenceIdentity(reference, { fetchImpl, sleepImpl: async () => {} }) as IdentityResult;
}

describe("reference identifier normalizers", () => {
  it("accepts only the DOI shape, even behind a doi: or doi.org prefix", () => {
    expect(normalizeDoi("doi:dbc3139042e2b2baf5a2e6c65edc6afe9b131f79")).toBe("");
    expect(normalizeDoi("https://doi.org/not-a-doi")).toBe("");
    expect(normalizeDoi("doi: 10.1016/J.TOX.2004.07.004.")).toBe("10.1016/j.tox.2004.07.004");
    expect(normalizeDoi("https://doi.org/10.1002/dta.1946")).toBe("10.1002/dta.1946");
  });

  it("keeps accepting bare PMID digits", () => {
    expect(normalizePmid("4389397")).toBe("4389397");
    expect(normalizePmid("PMC4389397")).toBe("");
  });
});

describe("verifyReferenceIdentity", () => {
  it("accepts a StatPearls chapter stored under the book title", async () => {
    const result = await verify(
      { id: "pmid-30252293", title: "StatPearls [Internet]", pmid: "30252293", url: "https://pubmed.ncbi.nlm.nih.gov/30252293/" },
      { "pmid:30252293": esummary("30252293", { title: "Baclofen.", booktitle: "StatPearls", pubdate: "2024 Jan", articleids: articleIds({ pubmed: "30252293" }) }) },
    );
    expect(result.status).toBe("verified");
    expect(result.resolved.pmid?.titles).toEqual(["Baclofen.", "StatPearls"]);
  });

  it("rejects a StatPearls PMID that names a different chapter", async () => {
    const result = await verify(
      { id: "statpearls-csa", title: "Controlled Substance Act", containerTitle: "StatPearls", pmid: "32119273" },
      { "pmid:32119273": esummary("32119273", { title: "Physiology, Integument.", booktitle: "StatPearls", pubdate: "2023 Jan" }) },
    );
    expect(result.status).toBe("mismatch");
    expect(result.findings.map((entry) => entry.code)).toEqual(["pmid_title_mismatch"]);
  });

  it("accepts a French paper stored under PubMed's bracketed English title", async () => {
    const result = await verify(
      { id: "tramadol", title: "[Pharmacology of tramadol]", doi: "10.2165/00003495-199700532-00006", pmid: "9190321" },
      {
        "doi:10.2165/00003495-199700532-00006": csl("Pharmacologie du tramadol", "Drugs", 1997),
        "pmid:9190321": esummary("9190321", {
          title: "[Pharmacology of tramadol].",
          vernaculartitle: "Pharmacologie du tramadol.",
          fulljournalname: "Drugs",
          pubdate: "1997",
          articleids: articleIds({ doi: "10.2165/00003495-199700532-00006" }),
        }),
      },
    );
    expect(result).toMatchObject({ status: "verified", findings: [] });
  });

  it("accepts a transliterated Russian title against PubMed's vernacular title", async () => {
    const result = await verify(
      {
        id: "fonturacetam",
        title: "Farmakologičeskie èffekty fonturacetama (Aktitropil) i perspektivy ego kliničeskogo primenenija",
        doi: "10.17116/jnevro202412408121",
        pmid: "39269293",
      },
      {
        "doi:10.17116/jnevro202412408121": csl("Pharmacological effects of fonturacetam (Actitropil) and prospects for its clinical use", "S.S. Korsakov Journal of Neurology and Psychiatry", 2024),
        "pmid:39269293": esummary("39269293", {
          title: "[Pharmacological effects of fonturacetam (Actitropil) and prospects for its clinical use].",
          vernaculartitle: "Farmakologicheskie effekty fonturatsetama (Aktitropil) i perspektivy ego klinicheskogo primeneniya.",
          pubdate: "2024",
          articleids: articleIds({ doi: "10.17116/jnevro202412408121" }),
        }),
      },
    );
    expect(result.status).toBe("verified");
  });

  it("accepts a letter whose DOI is registered under the letters column", async () => {
    const result = await verify(
      {
        id: "shulgin-1991",
        title: "Central nervous system (CNS) activity of two new psychoactive compounds",
        doi: "10.1080/02791072.1991.10472583",
        pmid: "1941371",
      },
      {
        "doi:10.1080/02791072.1991.10472583": csl("LETTERS TO THE EDITOR", "Journal of Psychoactive Drugs", 1991),
        "pmid:1941371": esummary("1941371", {
          title: "Central nervous system (CNS) activity of two new psychoactive compounds.",
          fulljournalname: "Journal of psychoactive drugs",
          pubdate: "1991 Jan-Mar",
          articleids: articleIds({ pubmed: "1941371" }),
        }),
      },
    );
    expect(result.status).toBe("verified");
  });

  it("rejects a DOI and PMID that name different papers", async () => {
    const result = await verify(
      {
        id: "carmo-2004",
        title: "Metabolic pathways of 4-bromo-2,5-dimethoxyphenethylamine (2C-B): analysis of phase I metabolism with hepatocytes of six species including human",
        doi: "10.1016/j.tox.2004.10.003",
        pmid: "15590110",
      },
      {
        "doi:10.1016/j.tox.2004.10.003": csl("In vivo effects of protein kinase and phosphatase inhibitors on CYP2B induction in rat liver", "Toxicology", 2005),
        "pmid:15590110": esummary("15590110", {
          title: "Metabolic pathways of 4-bromo-2,5-dimethoxyphenethylamine (2C-B): analysis of phase I metabolism with hepatocytes of six species including human.",
          fulljournalname: "Toxicology",
          pubdate: "2005",
          articleids: articleIds({ doi: "10.1016/j.tox.2004.07.004" }),
        }),
      },
    );
    expect(result.status).toBe("mismatch");
    expect(result.findings.map((entry) => entry.code)).toEqual(["doi_title_mismatch", "doi_pmid_disagree"]);
    expect(result.resolved.pmid?.doi).toBe("10.1016/j.tox.2004.07.004");
  });

  it("rejects body text stored as the title even when both identifiers agree", async () => {
    const result = await verify(
      {
        id: "doi-10-1016-j-jpba-2024-115987",
        title: "The predicted human percent unbound to blood plasma Protein|proteins was 45.5%, compared to 31.6% in mice. The predicted volume of distribution",
        doi: "10.1016/j.jpba.2024.115987",
        pmid: "38280235",
      },
      {
        "doi:10.1016/j.jpba.2024.115987": csl("Biotransformation of 5-methoxy-N-isopropyl-N-methyltryptamine by zebrafish and human liver microsome with high-resolution mass spectrometry", "Journal of Pharmaceutical and Biomedical Analysis", 2024),
        "pmid:38280235": esummary("38280235", {
          title: "Biotransformation of 5-methoxy-N-isopropyl-N-methyltryptamine by zebrafish and human liver microsome with high-resolution mass spectrometry.",
          pubdate: "2024",
          articleids: articleIds({ doi: "10.1016/j.jpba.2024.115987" }),
        }),
      },
    );
    expect(result.status).toBe("mismatch");
    expect(() => assertReferenceIdentityVerified({ id: "doi-10-1016-j-jpba-2024-115987" }, result))
      .toThrow(/doi-10-1016-j-jpba-2024-115987.*doi_title_mismatch.*pmid_title_mismatch.*Biotransformation of 5-methoxy/);
  });

  it("does not take an erratum notice for the paper it corrects", async () => {
    const title = "Hippocampal subfield volumes in treatment resistant depression and serial ketamine treatment";
    const erratumDoi = {
      "doi:10.3389/fpsyt.2024.1371092": csl(`Erratum: ${title}`, "Frontiers in Psychiatry", 2024),
    };
    const originalPmid = {
      "pmid:37876623": esummary("37876623", {
        title: `${title}.`,
        fulljournalname: "Frontiers in psychiatry",
        pubdate: "2023",
        articleids: articleIds({ pubmed: "37876623", pmc: "PMC10590913", doi: "10.3389/fpsyt.2023.1227879" }),
      }),
    };

    const doiOnly = await verify({ id: "erratum-doi", title, doi: "10.3389/fpsyt.2024.1371092" }, erratumDoi);
    expect(doiOnly.findings.map((entry) => entry.code)).toEqual(["doi_title_mismatch"]);

    const withOriginalPmid = await verify(
      { id: "erratum-doi", title, doi: "10.3389/fpsyt.2024.1371092", pmid: "37876623" },
      { ...erratumDoi, ...originalPmid },
    );
    expect(withOriginalPmid.findings.map((entry) => entry.code)).toEqual(["doi_title_mismatch", "doi_pmid_disagree"]);

    const citedAsErratum = await verify({ id: "erratum", title: `Erratum: ${title}`, doi: "10.3389/fpsyt.2024.1371092" }, erratumDoi);
    expect(citedAsErratum.status).toBe("verified");

    for (const prefix of ["Author Correction:", "Publisher Correction:", "Expression of Concern:", "Notice of Retraction:", "Addendum:"]) {
      const notice = await verify(
        { id: "notice-doi", title, doi: "10.3389/fpsyt.2024.1371092" },
        { "doi:10.3389/fpsyt.2024.1371092": csl(`${prefix} ${title}`, "Frontiers in Psychiatry", 2024) },
      );
      expect(notice.findings.map((entry) => entry.code)).toEqual(["doi_title_mismatch"]);
    }
  });

  it("reads a double hyphen in a PubMed title as a word break", async () => {
    const result = await verify(
      { id: "pmid-12931077", title: "Suspected Moonflower Intoxication \u2013 Ohio, 2002", pmid: "12931077" },
      {
        "pmid:12931077": esummary("12931077", {
          title: "Suspected moonflower intoxication--Ohio, 2002.",
          fulljournalname: "MMWR. Morbidity and mortality weekly report",
          pubdate: "2003 Aug 22",
          articleids: articleIds({ pubmed: "12931077" }),
        }),
      },
    );
    expect(result.status).toBe("verified");
  });

  it("rejects a PMC number stored as the PMID", async () => {
    const result = await verify(
      { id: "bharati-bansal-2014", title: "Phytochemical investigation of natural and in vitro raised Vṛddhadāruka plants", pmid: "4389397", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4389397/" },
      { "pmid:4389397": esummary("4389397", { title: "Protection of cattle against experimentally induced anaphylaxis.", pubdate: "1969 Jul 19", articleids: articleIds({ doi: "10.1038/223314a0" }) }) },
    );
    expect(result.status).toBe("malformed");
    expect(result.findings.map((entry) => entry.code)).toEqual(["pmid_is_pmc_number"]);
  });

  it("rejects a malformed DOI before any lookup of it", async () => {
    const { fetchImpl, calls } = recordedFetch({
      "pmid:8742794": esummary("8742794", { title: "Lysergamides revisited.", pubdate: "1994" }),
    });
    const result = await verifyReferenceIdentity(
      { id: "lysergamides", title: "Lysergamides revisited", doi: "doi:dbc3139042e2b2baf5a2e6c65edc6afe9b131f79", pmid: "8742794" },
      { fetchImpl },
    );
    expect(result.status).toBe("malformed");
    expect(result.findings.map((entry) => entry.code)).toEqual(["doi_malformed"]);
    expect(calls.every((url) => !url.startsWith("https://doi.org/"))).toBe(true);
  });

  it("reports dead identifiers from doi.org and PubMed", async () => {
    const result = await verify(
      { id: "dead", title: "The history of barbiturates a century after their clinical introduction", doi: "10.3390/ijms21134480", pmid: "18696988" },
      {
        "doi:10.3390/ijms21134480": { status: 404 },
        "pmid:18696988": esummary("18696988", { error: "cannot get document summary" }),
      },
    );
    expect(result.status).toBe("dead");
    expect(result.findings.map((entry) => entry.code)).toEqual(["doi_not_found", "pmid_not_found"]);
  });

  it("refuses to pass a reference when a resolver keeps failing", async () => {
    const reference = { id: "throttled", title: "Fluoromethcathinone, a new substance of abuse", doi: "10.1016/j.forsciint.2008.11.013" };
    const result = await verify(reference, { "doi:10.1016/j.forsciint.2008.11.013": { status: 429 } });
    expect(result.status).toBe("unverifiable");
    expect(result.findings.map((entry) => entry.code)).toEqual(["resolver_unavailable"]);
    expect(() => assertReferenceIdentityVerified(reference, result)).toThrow(/throttled.*unverifiable/);
  });

  it("passes references without identifiers and records verified identifiers honestly", async () => {
    const none = await verify({ id: "webpage", title: "A webpage", url: "https://example.com/page" }, {});
    expect(none).toEqual({ status: "no_identifier", findings: [], resolved: { doi: null, pmid: null } });
    expect(() => assertReferenceIdentityVerified({ id: "webpage" }, none)).not.toThrow();

    const verified = await verify(
      { id: "archer-2009", title: "Fluoromethcathinone, a new substance of abuse", doi: "10.1016/j.forsciint.2008.11.013" },
      { "doi:10.1016/j.forsciint.2008.11.013": csl("Fluoromethcathinone, a new substance of abuse", "Forensic Science International", 2009) },
    );
    expect(referenceIdentityProvenance(verified)).toEqual([
      { kind: "fetched", source: "reference-identity-gate", provider: "doi.org", fields: ["doi"] },
    ]);
  });
});

describe("titleTokenOverlap", () => {
  it("measures shared tokens against the smaller title", () => {
    expect(titleTokenOverlap("Gabapentin for Off-Label Use", "Gabapentin for Off-Label Use: Evidence-Based or Cause for Concern?")).toBe(1);
    expect(titleTokenOverlap("Pharmacokinetics and metabolism of brotizolam in humans", "Pharmacology and hypnogenic properties of brotizolam in animals")).toBe(0.25);
    expect(titleTokenOverlap("", "Anything")).toBe(0);
  });
});
