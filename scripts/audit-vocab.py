#!/usr/bin/env python3
"""Non-destructive structural audit for LaoRus vocab-base.json.

This tool flags records for human review; it does not rewrite vocabulary or
claim to validate Russian–Lao meaning. Usage:
  python3 scripts/audit-vocab.py vocab-base.json --csv vocab-audit.csv
"""
import argparse
import csv
import json
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

CYRILLIC = re.compile(r"[\u0400-\u04ff]")
LAO = re.compile(r"[\u0e80-\u0eff]")
LATIN = re.compile(r"[A-Za-z]")


def normalized(value):
    value = unicodedata.normalize("NFKC", str(value or "")).casefold()
    return " ".join(value.split())


def contains_control(value):
    return any(unicodedata.category(ch) in {"Cc", "Cf", "Cs"} for ch in value)


def audit(path):
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    categories = data.get("categories") if isinstance(data, dict) else None
    if not isinstance(categories, dict):
        raise ValueError("Expected an object with a 'categories' object")

    records = []
    for category, rows in categories.items():
        if not isinstance(rows, list):
            records.append({"category": category, "index": "", "ru": "", "read": "", "lao": "", "flags": "category_not_array"})
            continue
        for index, row in enumerate(rows):
            if not isinstance(row, list):
                records.append({"category": category, "index": index, "ru": "", "read": "", "lao": "", "flags": "record_not_array"})
                continue
            ru = str(row[0] or "").strip() if len(row) > 0 else ""
            read = str(row[1] or "").strip() if len(row) > 1 else ""
            lao = str(row[2] or "").strip() if len(row) > 2 else ""
            flags = []
            if len(row) < 3:
                flags.append("missing_fields")
            if not ru:
                flags.append("empty_russian")
            elif not CYRILLIC.search(ru):
                flags.append("russian_has_no_cyrillic")
            if not read:
                flags.append("empty_pronunciation")
            if not lao:
                flags.append("empty_translation")
            elif not LAO.search(lao):
                flags.append("translation_has_no_lao_script")
            if read and contains_control(read):
                flags.append("pronunciation_has_control_character")
            if lao and contains_control(lao):
                flags.append("translation_has_control_character")
            if read and LATIN.search(read):
                flags.append("pronunciation_contains_latin_review")
            records.append({"category": str(category), "index": index, "ru": ru, "read": read, "lao": lao, "flags": ";".join(flags)})

    by_ru = defaultdict(list)
    by_pair = defaultdict(list)
    for record in records:
        if record["ru"]:
            by_ru[normalized(record["ru"])].append(record)
        if record["ru"] and record["lao"]:
            by_pair[(normalized(record["ru"]), normalized(record["lao"]))].append(record)
    for group in by_ru.values():
        if len(group) > 1:
            for record in group:
                record["flags"] = ";".join(filter(None, [record["flags"], "duplicate_russian_review_senses_or_duplicate"]))
    for group in by_pair.values():
        if len(group) > 1:
            for record in group:
                record["flags"] = ";".join(filter(None, [record["flags"], "duplicate_russian_translation"]))
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path, help="Path to vocab-base.json")
    parser.add_argument("--csv", type=Path, help="Write the review report to this CSV file")
    args = parser.parse_args()
    try:
        rows = audit(args.dataset)
    except (OSError, json.JSONDecodeError, ValueError) as error:
        print(f"Audit failed: {error}", file=sys.stderr)
        return 2

    flagged = [row for row in rows if row["flags"]]
    print(f"Records scanned: {len(rows)}")
    print(f"Records flagged for review: {len(flagged)}")
    print("This is a structural/script check only. It cannot verify pronunciation accuracy or translation meaning.")
    if args.csv:
        args.csv.parent.mkdir(parents=True, exist_ok=True)
        with args.csv.open("w", encoding="utf-8-sig", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=["category", "index", "ru", "read", "lao", "flags"])
            writer.writeheader()
            writer.writerows(flagged)
        print(f"Review report written: {args.csv}")
    else:
        for row in flagged:
            print("\t".join(str(row[key]) for key in ("category", "index", "ru", "read", "lao", "flags")))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
