# Index panels and link coverage

The Substance Index sets the visual standard for counted lists in columns. Use the same panel for an effect category, related substances, or a group of experience reports. The heading opens the subject, the count and chevron fold the list, and the icon opens the list actions.

## Coverage on 15 December 2026

These counts come from the English public pages rendered locally against the read-only public data available that day. A row is one appearance in a list. The same substance can appear under Common and again in a family, or in multiple classes. The totals below will change with publication and layout edits.

| Surface | What was different | Destinations now |
| --- | --- | --- |
| Substance Index and class tabs | The preferred header and section styling lived on this route. The name folded the list and class navigation lived in a menu. | All 13 class names open a guide or class list. All 41 section labels have destinations. All 293 substance rows link to 240 distinct public articles. |
| Related Substances on effect pages and mechanism groups | These shared the list data but had boxed icons, dividers and uppercase sections. | The same class, section and article links apply here. Related rows respect the page's set of linkable substances. Mechanism qualifiers have separate control IDs. |
| Class guides and lists | A section could become a card and lose its destination. Further Effects used separate card markup. | Chemical headings open their tree nodes. All 13 configured Further Effects headings resolve to effect categories. A card already at its own destination has a plain heading. |
| Chemical tree detail | A separate layout handled structure images and long lists. | Substance rows open their articles. Headings open the corresponding psychoactive lists. Depressant opens the combined view. Additional classes such as Oneirogen use a published member's classification, when available. |
| Subjective Effect Index, filtered views and category pages | Parent, filtered and detail cards had different headers, copy actions and routes. | All seven named parents and 18 named sections have destinations. Sixteen sections have category pages. Taste and Smell land on their respective sections of the combined page. All 232 effect rows link to articles. The three filtered views reuse these destinations. |
| Embedded effect lists in articles and intensity scales | The article renderer had its own handling of titles, qualifiers and nested links. | Explicit destinations take priority. Scope repeated labels such as Amplifications to their parent. Keep qualifiers and nested rows. Both pattern recognition aliases now resolve to current effects. |
| Experience Reports, all three groupings | Report titles used accent text, separators and a separate row layout. The byline and substances were part of the same link. | All 274 report titles open reports. Substance labels and contributor names link independently. A grouped author name links only when every report identifies the same profile. Detail badges share the substance lookup. |
| Editor layout board, contextual previews and UI kit | Editing controls had separate heading and row styling. | The shared card and section support editing actions, counts and drag handles. Verified public rows and published headings open in a new tab. Class section links use the saved layout. Chemical headings must match a tree node and mechanism headings must match a populated mechanism. Draft labels, missing records and hidden entries stay plain. The UI kit demonstrates the same interactions. |

The effects Library keeps its descriptive article sections and links the class headings to their guides. Article prose, individual name chips, chemical ancestry, search results, featured report previews and the report filter controls each serve different reading or navigation tasks. They retain their layouts.

## What already has a destination

- **Class pages.** Psychedelic, Dissociative and Deliriant have guides. The other ten top-level classes have lists at the same `/category/<key>` route pattern.
- **Tree nodes.** Twenty-one section placements link to 17 distinct `/chemical-classes/<key>` pages. The [section resolver](../../src/data/config/categoryLinks.ts) checks names, aliases and plurals against the registered tree. Examples include Scalines → Scaline, GABA analogues → Gabapentinoid, Modafinil-like → Diphenylmethanethiol and Fentanyl analogues → Anilidopiperidine. An icon can represent several subjects and cannot establish an article match.
- **Editorial groups.** Twenty more placements link to exact headings on the class page. These include seven Common lists, seven Other lists, Antihistamines, Z-drugs, Natural, Synthetic, Racetam and peptide-like, and Supplements and oneirogens. For example, `/category/psychedelic#common-list-heading` opens that list even if the reader previously closed it.
- **Effects.** The [effect resolver](../../src/features/effects/pages/effectCategoryLinks.ts) uses the category registry and parent tags. Visual and cognitive Suppressions open different pages. Taste and Smell use `#taste` and `#smell`. Sensory opens the sensory view. Uncomfortable Effects opens the broader Uncomfortable Physical Effects page.
- **Reports.** The [report resolver](../../lib/next/reportSubstanceLinks.ts) matched 101 of 179 distinct substance labels to 97 listed articles. That covers 415 of 515 report and substance pairs. Ninety names matched directly and eleven used aliases, including two spellings of Nitrous oxide. Of 30 shelves, 25 of 28 named substance shelves have public article links. Combinations and Other substances contain multiple subjects. Twenty-two of 26 author groups identify one profile, covering 270 reports.

## Gaps and next steps

| Priority | Gap | Smallest useful change |
| --- | --- | --- |
| Editorial placement | The public lookup contains 267 eligible articles. Twenty-seven are absent from the 240 distinct articles in the current All layout. | Review unplaced entries in the editor layout board. An editor can place them without creating pages or changing visibility. Some omissions may be intentional. |
| Report links | The three unlinked named shelves are 4-PrO-DMT, 5-MeO-MET and Gaboxadol. The first two are direct-access only in this snapshot. Gaboxadol has no verified listed match. | If a matching article becomes listed under the same name, the link appears automatically. Add a tested alias only for a verified synonym. Keep direct-access and obscure records out of public discovery. |
| Contributor links | Four author groups lack a unique profile. | Associate each report with a verified public profile where appropriate. Preserve anonymity and avoid guessing from a display name. |
| Classification | Other effects currently contains Identity alteration. Other and letter headings are organizational. The NBOMes list also includes related compounds outside that precise family. | Review effect tags and mixed family membership with an editor. A tree link describes the named family. It does not assert that every member of an editorial list belongs to that family. |
| New content | Antihistamines and Z-drugs have section links. Neither has a dedicated tree node. The embedded Psychedelic therapy reference lacks a verified effect article. | Keep section links where they exist. A standalone page needs a defined scope and appropriate content. Mixed sections such as Racetam and peptide-like should not send everyone to a single narrower family. |

### Eligible articles absent from All

These 27 articles appear in the same public lookup used by the index. Compare this list with the editor board before changing any placements.

| Initial | Public article names |
| --- | --- |
| 2–5 | 2-Aminoindane · 25b-NBOMe · 25c-NBOMe · 25e-NBOMe · 4-CMC · 4-Fluorobutyrfentanyl · 4-MeO-Butyrfentanyl · 4-Methylmethylphenidate · 5-Methylethylone |
| B–M | bk-2c-B · Butyrfentanyl · Ethketamine · Ethylphenidate · H-2c-B · Isomethadone · K-2c-I · Meclonazepam · Methoxyacetyl-Fentanyl · Methoxyketamine · Methylmethaqualone |
| N–V | N-Methylbisfluoromodafinil · Nicomorphine · Nitemazepam · Parafluorofentanyl · Pipradrol · Thiopropamine · Valerylfentanyl |

### Remaining report labels

The 78 unmatched labels cover 100 report and substance pairs. Review these labels individually before treating them as missing articles. Some names are unlisted, ambiguous or outside the substance taxonomy. For example, THC and Cannabis are different subjects. A label offering two alternatives cannot safely select one.

| Reports per label | Labels |
| --- | --- |
| 5 | DALT |
| 4 | MXPr |
| 3 | 4-AcO-DPT · Syrian Rue |
| 2 | 3-F-PCiPr · 3-Me-PCP · 4-HO-EPT · 4-PrO-DMT · 5-APDB · 5-MeO-MET · Gaboxadol · Methoxphenidine · MPT · MXiPr · PCiPr |
| 1 | 1D-LSD · 1F-LSD · 2-FXE · 2B-DCK · 2C-iP · 3-Cl-PCP · 3-FPM · 3-Me-PCE · 3-MeO-PCiPr · 3,4-DCMP · 3,4-MD-PCiPr · 3,4-MD-PCP · 3,4-MD-PCPr · 3C-E · 3C-P · 3F-PCP · 4-AcO-EPT · 4-AcO-MiPT or 4-HO-MiPT · 4-AcO-MPT · 4-HO-DET · 4-HO-DPT · 4-HO-MALT · 4-HO-PiPT · 4-MeO-MiPT · 5-MeO-DALT · 5-MeO-DPT · 5-MeO-MALT · Acetaminophen · alpha-Pinene · Aripiprazole · Benzydamine · BOD · Dexoxadrol · Diethyl ether · Difluoromethyl-ALEPH · DOF · DOiP · DOPr · Doxylamine · E-Cinnamal · FXiPr · Glaucine · Isopropylphenidine · Loperamide · Loratadine · MALT · Meditation · MiPT · Mirogabalin · Mirtazapine · MXM · MXPCP · N-Ethylhexedrone · Norflurazepam · O-PCP · O-PCPr · PiPT · POxP · Psilocin · PThP · THC · Unknown · α-PCyP |

## Shared component contract

1. Compose [IndexCard](../../src/components/common/IndexCard.tsx), `IndexCardSection`, `IndexCardList` and `IndexCardListItem` inside [IndexPanelGrid or IndexPanelMasonry](../../src/components/common/IndexPanelLayout.tsx). The [card stylesheet](../../src/styles/index-cards.css) loads with the component. Use the shared 320px columns, accent glyphs, count badges, sentence-case section labels with quiet counts, solid row bullets and space between sections. Use a hollow bullet for a nested row.
2. Resolve a destination from a stable key or original label before translating its display text. Pass a real `titleHref` or row `href` through `SmartLink` so the reader locale follows the link. Leave unresolved and self-referential headings plain. Keep secondary links in `details`, outside the main link.
3. Let the common [disclosure rules](../../src/components/common/indexCardRules.ts) keep lists of one to three items open. The count and chevron form one control for longer lists. The heading stays usable when folded, and folded content leaves keyboard navigation. At 18 visible rows, offer a return to the heading. Reports may start folded for browsing. Structure lists over ten items initially show eight rows and keep their Show all control.
4. Supply `copySections` for lists with a meaningful icon. The icon menu copies the full list as Markdown, reports success or failure and can also open the heading destination. A group without an icon of its own shows its class icon, so sibling headings start at the same place. Editors retain their own editing controls.

## How to recheck

Run the app and workflow suites and verify the generated reader packs after changing translated labels. Check the unfiltered and filtered indexes, an effect with related substances, a class guide, a chemical tree page, an embedded list, a mechanism and each report grouping. Follow a heading, section, row and byline separately. Check a saved closed section through its direct link and verify copy and keyboard focus on a folded card.

For this audit all 53 distinct class, tree and effect category page paths linked by the two main indexes returned a page heading. All 22 fragment targets existed. All 22 linked contributor groups reached public profiles, including redirected links. Row coverage counts rendered links, including folded rows. Individual detail pages were sampled. In a 320px touch viewport, the Substance Index and an embedded DMT list matched in each reader style. Title sizes were 14px in Wiki, 15px in Clinical and 16px in Vivid. All three used 12px section labels and 44px link heights in the samples. No records, classifications, review flags or publication settings were changed.
