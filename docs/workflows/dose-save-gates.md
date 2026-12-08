# Dose save gates

The save path runs four deterministic checks over changed dosage and duration
routes and changed identification. Each one refuses a save with
`ARTICLE_INVALID` and one plain message. They give the same answer on every run
and never call the network or a model. The pure functions live in
`server/lib/verification/`, and `validateArticleChange` in
`server/lib/articleLifecycleValidation.ts` calls them. A route or field the save
does not touch is never rechecked, so an article that already breaks a rule
keeps loading and fails only when someone edits the offending route.

The gates refuse; they never rewrite a value. A refused save keeps the editor's
draft so the number or unit can be corrected by hand.

## Ladder order

Within one changed dosage route, the lower bounds must not fall from threshold
to light to moderate to strong to heavy, and the upper bounds likewise. The
check compares tiers only when they share one unit after folding the microgram
spellings (`ug`, `mcg`, `µg`, `μg`) together and converting mass units to
milligrams, so a ladder that climbs `500 µg` then `1 mg` reads as rising. Bands
may still overlap: a light tier that reaches into the moderate band is common
and allowed. A routine single-unit mix is already refused by the existing one
unit per route check, so this gate stays silent there.

Reason: a tier that starts below the tier beneath it is a transposed row or a
slipped value, and a reader scanning the ladder from smallest to largest is
misled by it.

## Class ceilings

`data/verification/dose-class-ceilings.json` holds one entry per potent class,
each with its `max_tier_mg`, a citation, and a reason. A class whose members are
active in micrograms cannot carry a milligram tier without a unit slip. The save
places a substance in a class by structure: `scaffold_smiles` is matched as a
substructure against `identification.smiles`, so a mistyped free-text class
cannot hide a member. When an article has no SMILES, `class_aliases` match the
free-text `chemical_class` instead.

A tier whose value in milligrams is above the ceiling is refused unless one of
two things holds: the substance is named in that class's `exempt_substances`
(the member the class premise does not hold for, with its own citation), or the
route cites a reference whose `sourceType` is in `bypass_source_types` (a
primary, review, book, regulatory, medical database, drug database, or harm
reduction source). A community wiki reference does not lift the ceiling, because
the ceiling exists to catch the copied community ladders that carry the slip.

The gate fails closed. For a substance in a gated class, a populated tier whose
unit is not a mass (mg, µg, or g) is refused too, because a unit the ceiling
cannot read in milligrams is where a slip would hide. The check also follows a
structure or `chemical_class` change: a save that newly places a substance in a
gated class rechecks every dosage route, not only the routes it edits, so a
milligram ladder that was fine for one substance cannot ride a structure edit
into a potent class. An edit to a substance already in the class leaves its
untouched routes alone.

Reason: for a fentanyl analog or a nitazene, a tier above two milligrams is a
milligram written for a microgram, and a published ladder in milligrams presents
a lethal amount as an ordinary dose.

## Absorption floors

On a route that works through a membrane or the gut (oral, sublingual, buccal,
rectal, transdermal, insufflated), an onset or come-up under one minute is
refused. These routes take at least a minute to produce effects, so a value
under a minute is a unit error, most often a value copied from an intravenous or
smoked route.

## Formula matches structure

When a changed identification carries both a SMILES and a molecular formula, the
formula computed from the SMILES must have the same elements and counts as the
stored formula. A truncated formula such as `C17H15C` for etizolam's
`C17H15ClN4S`, cut after the first letter of chlorine, is refused. The check
ignores a hydrate or salt segment written after a middle dot; a salt formula
written as one block while the SMILES is the free base will not match, so record
the salt in the SMILES or split the adduct. An empty formula or an unparsable
SMILES is skipped rather than refused.

Reason: a formula that disagrees with the structure is a transcription error,
and the formula is what a reader copies into a search.
