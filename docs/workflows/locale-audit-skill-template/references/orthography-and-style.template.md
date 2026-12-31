# <language> orthography and style

Record the review date, target region, script and source revision. Replace
each prompt with a rule, a rejected form and a preferred example.

## Voice and genre

- Article: translate “Some people report sedation.” Keep attribution and
  specify the natural local equivalent of “may”.
- UI: give the shortest approved label and an inflected prose example.
- Report: compare “I felt detached” with a clinical diagnosis. Keep the former.
- Profile or replication: record title capitalization and name order.

## Script and punctuation

Show a real minimal pair for each relevant distinction: diacritics, joined
letters, word spacing, case and quotation marks. Place a citation beside a
sentence ending. Check mixed-script codes, brackets and ranges on a phone.
Document layout isolation separately from editable text.

## Substance names

Compare with `data/i18n/substance-names/<locale>.json` where available.
Record pronunciation and inflection. Flag lookalikes and unlisted compounds.

| Slug | English | Display form | Prose form | Avoid and why | Evidence / status |
| --- | --- | --- | --- | --- | --- |
| caffeine | caffeine | … | … | … | pending |
| 2c-b | 2C-B | 2C-B | 2C-B | changed case or hyphen | protected code |

## Measurement units

Compare with `src/i18n/measurementUnits.ts`. Preserve raw values and symbols.
Record display conventions separately for prose and compact cells.

| Source | Prose singular / plural | Table | Spacing, range order and exceptions |
| --- | --- | --- | --- |
| mg | … | mg | … |
| µg | … | µg | check ug, μg and mcg separately |
| mg/kg | … | mg/kg | keep denominator |
| min | … | min | … |
| h | … | h | compare 1, 2 and 5 |

Read 0.5 mg and 2-4 h back in English. Check both endpoints, the decimal
and the unit. Flag any conversion, transposition or ambiguity.
