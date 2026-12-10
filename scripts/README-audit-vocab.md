# Vocabulary audit (non-destructive)

Run from the repository root:

```sh
python3 scripts/audit-vocab.py vocab-base.json --csv vocab-audit.csv
```

The report flags missing fields, entries with unexpected scripts, control characters, possible duplicate headwords, and exact duplicate Russian–Lao pairs. It does **not** edit the dataset.

These checks are triage only. They cannot establish that a Lao pronunciation is phonetically correct or that a Lao translation is semantically correct. A qualified Russian–Lao reviewer must inspect those fields in context. Duplicate Russian headwords may be valid when they represent distinct senses; the report marks them for review rather than deleting them. Keep the report out of the public app unless it has been reviewed for personal or sensitive content.
