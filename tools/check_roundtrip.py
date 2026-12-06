"""Checks the files the editor saved (out/saved-*.xlsx|docx) against the samples.
Usage: .venv/bin/python -I tools/check_roundtrip.py <saved.xlsx|saved.docx> [expected edit text/value]"""
import sys

path = sys.argv[1]
expect = sys.argv[2] if len(sys.argv) > 2 else None

if path.endswith(".xlsx"):
    import openpyxl
    wb = openpyxl.load_workbook(path)
    ws = wb["Noviembre"]
    print("sheets:", wb.sheetnames)
    print("B2 value:", ws["B2"].value, "| F2 formula:", ws["F2"].value, "| B9:", ws["B9"].value, "| H2:", ws["H2"].value)
    print("B2 number format:", ws["B2"].number_format, "| H2 format:", ws["H2"].number_format)
    print("F3 font colour:", ws["F3"].font.color.rgb if ws["F3"].font.color else None,
          "| F2 fill:", ws["F2"].fill.fgColor.rgb, "| A1 bold:", ws["A1"].font.b, "| A1 fill:", ws["A1"].fill.fgColor.rgb)
    r = wb["Resumen"]
    print("Resumen B2:", r["B2"].value, r["B2"].number_format, "| B4:", r["B4"].value, r["B4"].number_format,
          "| C2:", r["C2"].value, r["C2"].number_format, "| header fill:", r["A1"].fill.fgColor.rgb)
    vals = openpyxl.load_workbook(path, data_only=True)["Noviembre"]
    print("cached values F2:", vals["F2"].value, "| F9:", vals["F9"].value)
    if expect is not None:
        ok = str(ws["B2"].value) == expect
        print("EDIT KEPT:", ok)
else:
    import docx
    d = docx.Document(path)
    for p in d.paragraphs:
        runs = "".join(("**" if r.bold else "") + r.text + ("**" if r.bold else "") for r in p.runs)
        print(f"[{p.style.name}] {runs}")
    for t in d.tables:
        print("table:", t.style.name if t.style else None, [[c.text for c in row.cells] for row in t.rows])
    if expect is not None:
        print("EDIT KEPT:", any(expect in p.text for p in d.paragraphs))
