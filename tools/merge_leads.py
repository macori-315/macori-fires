#!/usr/bin/env python3
"""Merge the per-device lead Excel files of the Macori app into one workbook.

Each iPad/iPhone uploads its own file to OneDrive:
    Macori-leads-European-Rotors-2026-<device>.xlsx
This script reads all of them (sheet "All leads"), removes duplicates, adds a
"Device" column and writes ONE merged file with sheets All leads / Hot /
Interested / Curious. Source files are never modified, and the merged file is
rewritten on every run, so it is safe to run it as often as you like.

Usage (needs Python 3 and `pip install openpyxl`):
    python merge_leads.py                      # auto-finds OneDrive/European Rotors 2026
    python merge_leads.py "C:/Users/me/OneDrive - Macori/European Rotors 2026"
    python merge_leads.py FOLDER --day 2026-12-02   # also adds a sheet with that day's leads
"""
import argparse, glob, os, re, sys
from datetime import datetime
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

PREFIX = "Macori-leads-European-Rotors-2026-"
OUT_NAME = "Macori-leads-European-Rotors-2026-MERGED.xlsx"
LEVEL_SHEETS = ["Hot", "Interested", "Curious"]


def find_folder(arg):
    if arg:
        return arg
    home = os.path.expanduser("~")
    pats = [os.path.join(home, "OneDrive*", "European Rotors 2026"),
            os.path.join(home, "Library", "CloudStorage", "OneDrive*", "European Rotors 2026")]
    for p in pats:
        hits = glob.glob(p)
        if hits:
            return hits[0]
    sys.exit("OneDrive folder 'European Rotors 2026' not found. Pass the folder path as argument.")


def parse_date(s):
    if isinstance(s, datetime):
        return s
    for fmt in ("%d/%m/%Y, %H:%M:%S", "%d/%m/%Y %H:%M:%S", "%d/%m/%Y, %H:%M", "%Y-%m-%d %H:%M:%S"):
        try:
            return datetime.strptime(str(s).strip(), fmt)
        except ValueError:
            pass
    return datetime.min


def read_file(path):
    device = re.sub(r"\.xlsx$", "", os.path.basename(path))[len(PREFIX):]
    wb = load_workbook(path, read_only=True, data_only=True)
    if "All leads" not in wb.sheetnames:
        print(f"  skipped (no 'All leads' sheet): {path}")
        return [], []
    rows = list(wb["All leads"].iter_rows(values_only=True))
    if not rows:
        return [], []
    header = [str(h) for h in rows[0]]
    out = []
    for r in rows[1:]:
        if not any(v not in (None, "") for v in r):
            continue
        d = dict(zip(header, r))
        d["Device"] = device
        out.append(d)
    return header, out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folder", nargs="?")
    ap.add_argument("--day", help="YYYY-MM-DD: add a sheet with the leads of that day")
    ap.add_argument("--out", help="output file (default: MERGED file inside the folder)")
    a = ap.parse_args()

    folder = find_folder(a.folder)
    out_path = a.out or os.path.join(folder, OUT_NAME)
    files = sorted(f for f in glob.glob(os.path.join(folder, PREFIX + "*.xlsx"))
                   if os.path.basename(f) != OUT_NAME and not os.path.basename(f).startswith("~$"))
    if not files:
        sys.exit(f"No device files ({PREFIX}*.xlsx) found in {folder}")

    header, leads = None, []
    for f in files:
        h, rows = read_file(f)
        print(f"{os.path.basename(f)}: {len(rows)} leads")
        if h and not header:
            header = h
        elif h:  # keep any extra columns (e.g. new products) from other files
            header += [c for c in h if c not in header]
        leads += rows
    if not header:
        sys.exit("No leads found.")
    header = [c for c in header if c != "Device"]
    columns = ["Device"] + header

    # de-duplicate (same lead saved on two devices): date + email + name
    seen, unique = set(), []
    for l in leads:
        key = (str(l.get("Date", "")), str(l.get("Email", "")).lower(), str(l.get("Name", "")).lower())
        if key in seen:
            continue
        seen.add(key)
        unique.append(l)
    unique.sort(key=lambda l: parse_date(l.get("Date")))
    print(f"Total: {len(leads)} rows, {len(unique)} unique leads")

    wb = Workbook()
    wb.remove(wb.active)

    def add(name, rows):
        ws = wb.create_sheet(name[:31])
        ws.append(columns)
        for r in rows:
            ws.append([r.get(c, "") if r.get(c) is not None else "" for c in columns])
        for c in ws[1]:
            c.font = Font(bold=True, color="FFFFFF")
            c.fill = PatternFill("solid", fgColor="323E46")
        for i, c in enumerate(columns, 1):
            width = max([len(str(c))] + [len(str(r.get(c, ""))) for r in rows[:200]])
            ws.column_dimensions[get_column_letter(i)].width = min(max(width + 2, 10), 45)
        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions

    add("All leads", unique)
    for lv in LEVEL_SHEETS:
        add(lv, [l for l in unique if str(l.get("Lead level", "")).strip().lower() == lv.lower()])
    if a.day:
        day = datetime.strptime(a.day, "%Y-%m-%d").date()
        add(f"Day {a.day}", [l for l in unique if parse_date(l.get("Date")).date() == day])

    wb.save(out_path)
    print("Written:", out_path)


if __name__ == "__main__":
    main()
