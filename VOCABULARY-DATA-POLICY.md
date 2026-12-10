# LaoRus vocabulary source and add-on policy

## Existing data is unchanged

`vocab-base.json` is the current vocabulary source. This work does not edit it, replace it, or add unreviewed translations to it. The new `/review.html` reads it without writing to it and keeps review scheduling in a separate browser `localStorage` key.

## 5,000-word target

No additional 5,000 Russian–Lao translations are included yet. A quick source search did not identify a directly downloadable, openly licensed Russian–Lao lexicon of that size with clear attribution and evidence of review. Russian–English plus English–Lao machine merges are not equivalent to verified Russian–Lao translations and can introduce wrong senses, so they should not be presented as validated entries.

Before importing an add-on, provide or approve a source that documents:

- Russian headword and Lao translation with sense/context;
- license permitting redistribution in this repository;
- source and attribution requirements;
- editorial/reviewer status and a format that can be audited.

A future supplemental pack should be a separate file (for example `vocab-extra-reviewed.json`) and be validated before release. Never overwrite the original base file as part of an import. The 5,000-word request remains pending a suitable source and review; no count is claimed until those entries actually exist and have been checked.
