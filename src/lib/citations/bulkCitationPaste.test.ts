import { afterEach, describe, expect, it, vi } from "vitest";
import type { Reference } from "@/schema/substance/shared";
import { findInlineCitationLinks, resolveInlineCitationLinks } from "./bulkCitationPaste";
import {
  buildQuickAddReference,
  createEmptyReference,
  detectQuickAddReference,
  fetchReferenceMetadata,
  type QuickAddReferenceDetection,
  type ReferenceMetadata,
} from "./referenceIntake";

const SUMMARY = "2C-B is a synthetic psychedelic and hallucinogen of the phenethylamine class[https://doi.org/10.1016/S1355-0306(02)71832-7] and one of the most frequently used members of the 2C-X class[https://doi.org/10.1080/00952990.2016.1181179], which are structurally related to mescaline.[https://doi.org/10.1002/wfs2.1197] First synthesized by Alexander Shulgin in 1974[https://doi.org/10.1016/S1355-0306(02)71832-7][cite:poulie-2020-dark-classics-nbomes], he saw the possibility as an aid in psychiatric therapy.[cite:shulgin-carter-1975-centrally-active-phenethylamines] 2C-B is characterized by warm, bodily component[https://isomerdesign.com/pihkal/read/pk/20][https://pubmed.ncbi.nlm.nih.gov/3724306/], colorful visuals[https://isomerdesign.com/pihkal/read/pk/20][https://doi.org/10.3389/fphar.2018.00206], and mild entactogenic qualities.[https://doi.org/10.1155/2015/643878][https://doi.org/10.1007/s00204-020-02693-7] It is generally less impairing than classical psychedelics like LSD or psilocybin,[https://doi.org/10.1002/cpt.2958][https://doi.org/10.1177/0269881111431752][https://doi.org/10.1002/hup.2719] though anecdotal data suggests its effect profile is largely dose dependent.[https://doi.org/10.1002/9781118105955.ch10]";

const PHARMACODYNAMICS = "2C-B is a potent agonist of the serotonin 5-HT2A, 5-HT2B, and 5-HT2C receptors.[https://doi.org/10.1038%2Fs41467-023-44016-1][https://doi.org/10.1016%2Fj.neuropharm.2015.08.034][https://doi.org/10.1371%2Fjournal.pone.0009019] 5-HT2A (and 5-HT2C) agonist efficacy is signaling-pathway dependent (functionally selective), exhibiting full- or near-full efficacy in Gq-mediated signaling (5-HT2A Emax 92–101% of 5-HT in Ca²⁺ mobilization and Gq BRET) and partial efficacy in β-arrestin2-mediated signaling (5-HT2A Emax 60–84% of 5-HT in β-arrestin2 recruitment assays).[https://doi.org/10.1007%2Fs00210-026-05566-5][https://doi.org/10.1038%2Fs41467-023-44016-1] Earlier PLC- and PLA2-mediated assays reported partial-to-weak agonism, with efficacy varying by pathway and receptor subtype.[https://doi.org/10.1124%2Fjpet.106.117507][https://doi.org/10.1016%2Fj.drugalcdep.2015.10.011] In Xenopus laevis oocyte chloride-current assays, 2C-B and related phenethylamines instead acted as potent 5-HT2A receptor antagonists.[https://doi.org/10.1038%2Fsj.bjp.0705722] Outside of 5-HT2, 2C-B shows affinity, albeit generally lower, for other serotonin receptors,[https://doi.org/10.1016/j.drugalcdep.2015.10.011][https://doi.org/10.1016/j.neuropharm.2015.08.034][https://doi.org/10.1371/journal.pone.0009019] and acts as a low-potency, non-competitive (possibly allosteric) inhibitor of the serotonin transporter.[https://doi.org/10.1038/sj.bjp.0707473][https://doi.org/10.3389/fphar.2019.00157]";

function existingReference(overrides: Partial<Reference>): Reference {
  return { ...createEmptyReference(), type: "journal_article", ...overrides };
}

const EXISTING: Reference[] = [
  existingReference({ id: "poulie-2020-dark-classics-nbomes", title: "Dark classics in chemical neuroscience: NBOMes", doi: "10.1021/acschemneuro.9b00528" }),
  existingReference({ id: "shulgin-carter-1975-centrally-active-phenethylamines", title: "Centrally active phenethylamines", year: 1975 }),
  existingReference({ id: "de-boer-2002-2c-b-review", title: "4-Bromo-2,5-dimethoxyphenethylamine (2C-B): a review of the public domain literature", doi: "10.1016/S1355-0306(02)71832-7" }),
];

function metadataFor(detection: QuickAddReferenceDetection): ReferenceMetadata {
  const key = detection.doi ?? detection.pmid ?? "";
  return {
    title: `Looked up ${key}`,
    authors: ["Ada Lovelace", "Alan Turing"],
    year: "2019",
    containerTitle: "Journal of Fixtures",
    volume: "12",
    issue: "3",
    pages: "45-67",
    url: detection.url ?? null,
  };
}

function collector() {
  const added: Reference[] = [];
  return { added, addReference: (reference: Reference) => { added.push(reference); return reference.id; } };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("findInlineCitationLinks", () => {
  it("finds every bracketed source link in the 2C-B summary and pharmacodynamics paragraphs", () => {
    expect(findInlineCitationLinks(SUMMARY)).toHaveLength(14);
    expect(findInlineCitationLinks(PHARMACODYNAMICS)).toHaveLength(13);
  });

  it("keeps parentheses inside DOIs and decodes percent-encoded DOI links", () => {
    const [withParens] = findInlineCitationLinks(SUMMARY);
    expect(withParens.raw).toBe("[https://doi.org/10.1016/S1355-0306(02)71832-7]");
    expect(withParens.detection.doi).toBe("10.1016/s1355-0306(02)71832-7");

    const [encoded] = findInlineCitationLinks(PHARMACODYNAMICS);
    expect(encoded.detection.doi).toBe("10.1038/s41467-023-44016-1");
  });

  it("classifies labelled identifiers, PubMed links, and web pages", () => {
    const links = findInlineCitationLinks("A[doi:10.1002/wfs2.1197] B[pmid:3724306] C[10.1155/2015/643878] D[https://pubmed.ncbi.nlm.nih.gov/3724306/] E[https://isomerdesign.com/pihkal/read/pk/20]");
    expect(links.map((link) => link.detection.kind)).toEqual(["doi", "pmid", "doi", "pmid", "url"]);
    expect(links[1].detection.id).toBe(links[3].detection.id);
  });

  it("leaves citation markers, markdown links, footnotes, and ordinary brackets alone", () => {
    const text = "See [cite:poulie-2020-dark-classics-nbomes], [the paper](https://doi.org/10.1002/wfs2.1197), ![figure](https://example.org/a.png), [citation needed], [1], [citation-needed], and [https://doi.org/10.1002/wfs2.1197](https://example.org).";
    expect(findInlineCitationLinks(text)).toEqual([]);
  });
});

describe("resolveInlineCitationLinks", () => {
  it("rewrites the summary to cite markers, reusing known sources and adding each new one once", async () => {
    const { added, addReference } = collector();
    const fetchMetadata = vi.fn(async (detection: QuickAddReferenceDetection) => metadataFor(detection));

    const result = await resolveInlineCitationLinks({ text: SUMMARY, references: EXISTING, addReference, fetchMetadata });

    expect(result.replacedCount).toBe(14);
    expect(result.reusedCount).toBe(1);
    expect(result.addedCount).toBe(11);
    expect(result.failedLookups).toEqual([]);
    expect(added).toHaveLength(11);
    expect(new Set(added.map((reference) => reference.id)).size).toBe(11);
    expect(fetchMetadata).toHaveBeenCalledTimes(10);

    expect(findInlineCitationLinks(result.text)).toEqual([]);
    expect(result.text).toContain("phenethylamine class[cite:de-boer-2002-2c-b-review] and one");
    expect(result.text).toContain("in 1974[cite:de-boer-2002-2c-b-review][cite:poulie-2020-dark-classics-nbomes], he saw");
    expect(result.text).toContain("psychiatric therapy.[cite:shulgin-carter-1975-centrally-active-phenethylamines] 2C-B");
    expect(result.text).toContain("bodily component[cite:url-isomerdesign-");
    expect(result.text).toContain("[cite:pmid-3724306], colorful visuals");
    expect(result.text.endsWith("largely dose dependent.[cite:doi-10-1002-9781118105955-ch10]")).toBe(true);
    expect(result.text.replace(/\[cite:[^\]]+\]/g, "")).toBe(SUMMARY.replace(/\[[^\]]*(?:\([^)]*\)[^\]]*)?\]/g, ""));
  });

  it("adds a repeated DOI once whether it is percent-encoded or not", async () => {
    const { added, addReference } = collector();
    const result = await resolveInlineCitationLinks({
      text: PHARMACODYNAMICS,
      references: [],
      addReference,
      fetchMetadata: async (detection) => metadataFor(detection),
    });
    expect(result.replacedCount).toBe(13);
    expect(result.addedCount).toBe(9);
    expect(added.map((reference) => reference.doi)).toEqual([
      "10.1038/s41467-023-44016-1",
      "10.1016/j.neuropharm.2015.08.034",
      "10.1371/journal.pone.0009019",
      "10.1007/s00210-026-05566-5",
      "10.1124/jpet.106.117507",
      "10.1016/j.drugalcdep.2015.10.011",
      "10.1038/sj.bjp.0705722",
      "10.1038/sj.bjp.0707473",
      "10.3389/fphar.2019.00157",
    ]);
    expect(result.text.match(/\[cite:doi-10-1038-s41467-023-44016-1\]/g)).toHaveLength(2);
    expect(result.text.match(/\[cite:doi-10-1016-j-drugalcdep-2015-10-011\]/g)).toHaveLength(2);
  });

  it("keeps authors, year, journal, and issue details from the lookup", async () => {
    const { added, addReference } = collector();
    await resolveInlineCitationLinks({
      text: "Claim.[https://doi.org/10.1002/wfs2.1197]",
      references: [],
      addReference,
      fetchMetadata: async (detection) => metadataFor(detection),
    });
    expect(added[0]).toMatchObject({
      id: "doi-10-1002-wfs2-1197",
      title: "Looked up 10.1002/wfs2.1197",
      authors: ["Ada Lovelace", "Alan Turing"],
      year: "2019",
      containerTitle: "Journal of Fixtures",
      volume: "12",
      issue: "3",
      pages: "45-67",
      doi: "10.1002/wfs2.1197",
      supportStatus: "needs_review",
    });
  });

  it("falls back to a deterministic reference and reports the failed lookup", async () => {
    const run = async () => {
      const { added, addReference } = collector();
      const result = await resolveInlineCitationLinks({
        text: "A[doi:10.1002/hup.2719] B[pmid:3724306] C[https://isomerdesign.com/pihkal/read/pk/20]",
        references: [],
        addReference,
        fetchMetadata: async () => { throw new Error("offline"); },
      });
      return { added, result };
    };
    const first = await run();
    const second = await run();

    expect(first.result.failedLookups).toEqual(["doi:10.1002/hup.2719", "pmid:3724306"]);
    expect(first.result.addedCount).toBe(3);
    expect(first.added.map((reference) => reference.id)).toEqual(second.added.map((reference) => reference.id));
    expect(first.added.map((reference) => reference.title)).toEqual([
      "doi:10.1002/hup.2719",
      "PMID 3724306",
      "https://isomerdesign.com/pihkal/read/pk/20",
    ]);
    expect(first.result.text).toBe(`A[cite:doi-10-1002-hup-2719] B[cite:pmid-3724306] C[cite:${first.added[2].id}]`);
  });

  it("limits concurrent lookups", async () => {
    let active = 0;
    let peak = 0;
    const { addReference } = collector();
    await resolveInlineCitationLinks({
      text: PHARMACODYNAMICS,
      references: [],
      addReference,
      concurrency: 3,
      fetchMetadata: async (detection) => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 1));
        active -= 1;
        return metadataFor(detection);
      },
    });
    expect(peak).toBe(3);
  });

  it("uses the id the host returns when the host already holds the source", async () => {
    const result = await resolveInlineCitationLinks({
      text: "X[doi:10.1002/hup.2719]",
      references: [],
      addReference: () => "kept-by-host",
      fetchMetadata: async () => null,
    });
    expect(result).toMatchObject({ text: "X[cite:kept-by-host]", addedCount: 0, reusedCount: 1 });
  });
});

describe("fetchReferenceMetadata", () => {
  function stubJson(body: unknown) {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
  }

  it("keeps the Crossref authors, date, journal, and pagination", async () => {
    stubJson({
      message: {
        title: ["Pharmacology of 2C-B"],
        author: [{ given: "Ada", family: "Lovelace" }, { name: "Fixture Consortium" }],
        issued: { "date-parts": [[2023, 12, 4]] },
        "container-title": ["Nature Communications"],
        publisher: "Springer Science and Business Media LLC",
        volume: "14",
        issue: "1",
        page: "8221",
        URL: "https://doi.org/10.1038/s41467-023-44016-1",
      },
    });
    const detection = detectQuickAddReference("https://doi.org/10.1038%2Fs41467-023-44016-1")!;
    const metadata = await fetchReferenceMetadata(detection);
    const reference = buildQuickAddReference({ ...metadata!, detection, title: metadata!.title });
    expect(reference).toMatchObject({
      title: "Pharmacology of 2C-B",
      authors: ["Ada Lovelace", "Fixture Consortium"],
      year: "2023",
      date: "2023-12-04",
      containerTitle: "Nature Communications",
      publisher: "Springer Science and Business Media LLC",
      volume: "14",
      issue: "1",
      pages: "8221",
      doi: "10.1038/s41467-023-44016-1",
    });
  });

  it("keeps the PubMed authors, year, journal, and linked DOI", async () => {
    stubJson({
      result: {
        "3724306": {
          title: "A phenethylamine study.",
          authors: [{ name: "Lovelace A", authtype: "Author" }, { name: "Fixture Group", authtype: "CollectiveName" }],
          pubdate: "1986 Jun",
          fulljournalname: "Journal of Fixture Pharmacology",
          source: "J Fixture Pharmacol",
          volume: "7",
          issue: "2",
          pages: "101-9",
          articleids: [{ idtype: "pubmed", value: "3724306" }, { idtype: "doi", value: "10.1000/fixture.1986" }],
        },
      },
    });
    const detection = detectQuickAddReference("https://pubmed.ncbi.nlm.nih.gov/3724306/")!;
    const metadata = await fetchReferenceMetadata(detection);
    const reference = buildQuickAddReference({ ...metadata!, detection, title: metadata!.title });
    expect(reference).toMatchObject({
      id: "pmid-3724306",
      authors: ["Lovelace A"],
      year: "1986",
      containerTitle: "Journal of Fixture Pharmacology",
      volume: "7",
      issue: "2",
      pages: "101-9",
      pmid: "3724306",
      doi: "10.1000/fixture.1986",
    });
  });

  it("batches multiple PubMed links into one esummary request", async () => {
    const fetchMock = vi.fn(async (_input: unknown) => ({
      ok: true,
      json: async () => ({
        result: {
          "3724306": { title: "First study.", authors: [{ name: "Lovelace A" }], pubdate: "1986" },
          "1223994": { title: "Second study.", authors: [{ name: "Turing A" }], pubdate: "1975" },
        },
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const added: Reference[] = [];
    const result = await resolveInlineCitationLinks({
      text: "Claim A [https://pubmed.ncbi.nlm.nih.gov/3724306/] and claim B [PMID: 1223994].",
      references: [],
      addReference: (reference) => { added.push(reference); return reference.id; },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("id=3724306%2C1223994");
    expect(result.text).toBe("Claim A [cite:pmid-3724306] and claim B [cite:pmid-1223994].");
    expect(added.map((ref) => ref.title)).toEqual(["First study.", "Second study."]);
  });
});
