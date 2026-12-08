import { describe, expect, it } from "vitest";

import {
  assertArticleUnchangedSincePlan,
  assertWorkbenchDraftPromotionAllowed,
  buildVerifiedWorkbenchPromotionPlan,
  buildWorkbenchApplyDraft,
  buildWorkbenchPromotionPlan,
} from "./workbench-draft-adapter.mjs";
import { createArticle, createWorkbenchDraft } from "./workbench-draft-adapter.fixtures.mjs";

describe("workbench draft adapter", () => {
  it("unconditionally rejects permanently local proposal drafts", () => {
    const article = createArticle();
    article.summary = "Proposal prose that also happens to equal the live article.";
    const workbenchDraft = {
      ...createWorkbenchDraft(),
      provenance: { source: "local_section_proposal", taskMode: "local_experiment", applyBound: false },
      promotion: { allowed: false, policy: "never" },
      inputBinding: {
        schemaVersion: "dosewiki_local_proposal_binding_v1",
        kind: "local_section_proposal",
        slug: "2c-b",
        section: "summary",
      },
      markedSections: { summary: article.summary },
    };

    expect(() => assertWorkbenchDraftPromotionAllowed(workbenchDraft)).toThrow(/permanently review-only/);
    expect(() => buildWorkbenchApplyDraft({ article, workbenchDraft })).toThrow(/permanently review-only/);
    expect(() => buildWorkbenchPromotionPlan({ article, workbenchDraft })).toThrow(/permanently review-only/);
  });

  it("rejects each no-promotion signal before constructing a promotion plan", () => {
    expect(() => buildWorkbenchPromotionPlan({
      article: null,
      workbenchDraft: { taskId: "2c-b--proposal-summary--abcdef123456" },
    })).toThrow(/permanently review-only/);
    expect(() => buildWorkbenchPromotionPlan({
      article: null,
      workbenchDraft: { provenance: { applyBound: false } },
    })).toThrow(/Non-apply-bound/);
    expect(() => buildWorkbenchPromotionPlan({
      article: null,
      workbenchDraft: { promotion: { allowed: false } },
    })).toThrow(/explicitly forbidden/);
  });

  it("refuses the write when the article changed after the plan was built", () => {
    const planned = createArticle();
    expect(() => assertArticleUnchangedSincePlan(planned, structuredClone(planned))).not.toThrow();

    const editedElsewhere = structuredClone(planned);
    editedElsewhere.summary = `${editedElsewhere.summary ?? ""} Edited in another session.`;
    expect(() => assertArticleUnchangedSincePlan(planned, editedElsewhere))
      .toThrow(/article changed after this plan was built.*Nothing was written/);
  });

  describe("reference identity gate", () => {
    const carmoTitle = "Metabolic pathways of 4-bromo-2,5-dimethoxyphenethylamine (2C-B): analysis of phase I metabolism with hepatocytes of six species including human";
    const routes = {
      "https://doi.org/10.1016/j.tox.2004.10.003": {
        title: "In vivo effects of protein kinase and phosphatase inhibitors on CYP2B induction in rat liver",
        "container-title": "Toxicology",
        issued: { "date-parts": [[2005]] },
      },
      "https://doi.org/10.1016/j.forsciint.2008.11.013": {
        title: "Fluoromethcathinone, a new substance of abuse",
        "container-title": "Forensic Science International",
        issued: { "date-parts": [[2009]] },
      },
      "pmid:15590110": {
        result: {
          uids: ["15590110"],
          15590110: {
            uid: "15590110",
            title: `${carmoTitle}.`,
            fulljournalname: "Toxicology",
            pubdate: "2005",
            articleids: [{ idtype: "doi", value: "10.1016/j.tox.2004.07.004" }],
          },
        },
      },
    };

    function recordedFetch() {
      const calls = [];
      const fetchImpl = async (url) => {
        calls.push(url);
        const key = url.startsWith("https://doi.org/") ? url : `pmid:${new URL(url).searchParams.get("id")}`;
        const body = routes[key];
        if (!body) throw new Error(`No recorded payload for ${url}`);
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "content-type": key.startsWith("pmid:") ? "application/json" : "application/vnd.citationstyles.csl+json" },
        });
      };
      return { fetchImpl, calls };
    }

    function articleWithLiveCarmo() {
      const article = createArticle();
      article.references = [{ id: "carmo-2004", type: "journal_article", title: carmoTitle, authors: [], pmid: "15590110" }];
      return article;
    }

    it("refuses to apply a draft whose changed DOI names a different paper than its PMID", async () => {
      const { fetchImpl } = recordedFetch();
      const workbenchDraft = createWorkbenchDraft();
      workbenchDraft.references.push({
        id: "carmo-2004",
        type: "journal_article",
        title: carmoTitle,
        doi: "10.1016/j.tox.2004.10.003",
        pmid: "15590110",
      });

      await expect(buildVerifiedWorkbenchPromotionPlan({
        article: articleWithLiveCarmo(),
        workbenchDraft,
        verifyOptions: { fetchImpl, sleepImpl: async () => {} },
      })).rejects.toThrow(/carmo-2004.*doi_pmid_disagree.*CYP2B induction/);
    });

    it("checks only new or changed identifiers and records the resolver that verified them", async () => {
      const { fetchImpl, calls } = recordedFetch();
      const workbenchDraft = createWorkbenchDraft();
      workbenchDraft.references.push(
        { id: "carmo-2004", type: "journal_article", title: carmoTitle, pmid: "15590110" },
        { id: "archer-2009", type: "journal_article", title: "Fluoromethcathinone, a new substance of abuse", doi: "10.1016/j.forsciint.2008.11.013" },
      );

      const { promotionPlan, checkedReferenceIds } = await buildVerifiedWorkbenchPromotionPlan({
        article: articleWithLiveCarmo(),
        workbenchDraft,
        verifyOptions: { fetchImpl, sleepImpl: async () => {} },
      });

      expect(checkedReferenceIds).toEqual(["archer-2009"]);
      expect(calls).toEqual(["https://doi.org/10.1016/j.forsciint.2008.11.013"]);
      const archer = promotionPlan.references.find((reference) => reference.id === "archer-2009");
      expect(archer.metadataProvenance).toContainEqual({
        kind: "fetched",
        source: "reference-identity-gate",
        provider: "doi.org",
        fields: ["doi"],
      });
    });

    const archerTitle = "Fluoromethcathinone, a new substance of abuse";
    const archerDoi = "10.1016/j.forsciint.2008.11.013";
    const placeholderTitle = "Placeholder body text from the page";
    const inspectedTitle = [{ kind: "inspected", source: "citation-workbench", fields: ["title"] }];

    function articleWithLiveReferences(...references) {
      const article = createArticle();
      article.references = references;
      return article;
    }

    it("verifies the stored title when a new DOI joins a live title that the merge keeps", async () => {
      const { fetchImpl } = recordedFetch();
      const workbenchDraft = createWorkbenchDraft();
      workbenchDraft.references.push({ id: "archer-2009", type: "journal_article", title: archerTitle, doi: archerDoi });

      await expect(buildVerifiedWorkbenchPromotionPlan({
        article: articleWithLiveReferences({
          id: "archer-2009",
          type: "journal_article",
          title: placeholderTitle,
          authors: [],
          metadataProvenance: inspectedTitle,
        }),
        workbenchDraft,
        verifyOptions: { fetchImpl, sleepImpl: async () => {} },
      })).rejects.toThrow(/archer-2009 failed the identity gate \(mismatch\): doi_title_mismatch.*Placeholder body text from the page/);
    });

    it("verifies the stored title when a draft reference joins a live one through a shared URL", async () => {
      const { fetchImpl } = recordedFetch();
      const url = "https://example.com/fluoromethcathinone";
      const workbenchDraft = createWorkbenchDraft();
      workbenchDraft.references.push({ id: "archer-2009", type: "journal_article", title: archerTitle, doi: archerDoi, url });

      await expect(buildVerifiedWorkbenchPromotionPlan({
        article: articleWithLiveReferences({
          id: "forensic-page",
          type: "webpage",
          title: placeholderTitle,
          authors: [],
          url,
          metadataProvenance: inspectedTitle,
        }),
        workbenchDraft,
        verifyOptions: { fetchImpl, sleepImpl: async () => {} },
      })).rejects.toThrow(/forensic-page failed the identity gate \(mismatch\): doi_title_mismatch.*Placeholder body text from the page/);
    });

    it("verifies a title the draft changes under an identifier it leaves alone", async () => {
      const { fetchImpl, calls } = recordedFetch();
      const workbenchDraft = createWorkbenchDraft();
      workbenchDraft.references.push({
        id: "archer-2009",
        type: "journal_article",
        title: "Smith J, Jones K, Lee M, et al.",
        doi: archerDoi,
      });

      await expect(buildVerifiedWorkbenchPromotionPlan({
        article: articleWithLiveReferences({
          id: "archer-2009",
          type: "journal_article",
          title: archerTitle,
          authors: [],
          doi: archerDoi,
        }),
        workbenchDraft,
        verifyOptions: { fetchImpl, sleepImpl: async () => {} },
      })).rejects.toThrow(/archer-2009 failed the identity gate \(mismatch\): doi_title_mismatch.*Smith J, Jones K, Lee M/);
      expect(calls).toEqual([`https://doi.org/${archerDoi}`]);
    });

    it("verifies a link the draft adds beside an identifier it leaves alone", async () => {
      const { fetchImpl } = recordedFetch();
      const workbenchDraft = createWorkbenchDraft();
      workbenchDraft.references.push({
        id: "archer-2009",
        type: "journal_article",
        title: archerTitle,
        doi: archerDoi,
        url: "https://doi.org/10.1016/j.tox.2004.07.004",
      });

      await expect(buildVerifiedWorkbenchPromotionPlan({
        article: articleWithLiveReferences({
          id: "archer-2009",
          type: "journal_article",
          title: archerTitle,
          authors: [],
          doi: archerDoi,
        }),
        workbenchDraft,
        verifyOptions: { fetchImpl, sleepImpl: async () => {} },
      })).rejects.toThrow(/archer-2009 failed the identity gate \(mismatch\): doi_url_conflict on url/);
    });

    it("stamps the stored reference when the live title it keeps matches the new DOI", async () => {
      const { fetchImpl } = recordedFetch();
      const workbenchDraft = createWorkbenchDraft();
      workbenchDraft.references.push({ id: "archer-2009", type: "journal_article", title: archerTitle, doi: archerDoi });

      const { promotionPlan, checkedReferenceIds } = await buildVerifiedWorkbenchPromotionPlan({
        article: articleWithLiveReferences({
          id: "archer-2009",
          type: "journal_article",
          title: archerTitle,
          authors: [],
          metadataProvenance: inspectedTitle,
        }),
        workbenchDraft,
        verifyOptions: { fetchImpl, sleepImpl: async () => {} },
      });

      expect(checkedReferenceIds).toEqual(["archer-2009"]);
      const stored = promotionPlan.writePayload.article.references.find((reference) => reference.id === "archer-2009");
      expect(stored).toMatchObject({ title: archerTitle, doi: archerDoi });
      expect(stored.metadataProvenance).toContainEqual({
        kind: "fetched",
        source: "reference-identity-gate",
        provider: "doi.org",
        fields: ["doi"],
      });
    });
  });
});
