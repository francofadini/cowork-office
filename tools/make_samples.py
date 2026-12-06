"""Builds the two sample files used by the trial: <out>/ventas.xlsx and <out>/propuesta.docx."""
import datetime
import sys
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt, RGBColor
from openpyxl import Workbook
from openpyxl.styles import Border, Font, PatternFill, Side

out = Path(sys.argv[1] if len(sys.argv) > 1 else "samples")
out.mkdir(exist_ok=True)

wb = Workbook()
thin = Side(style="thin", color="DDDDDD")
head_fill = PatternFill("solid", fgColor="E8F5EE")
total_fill = PatternFill("solid", fgColor="D1F0E1")


def sheet(ws, rows):
    ws.append(["Vendedor", "Semana 1", "Semana 2", "Semana 3", "Semana 4", "Total", "Meta"])
    for c in ws[1]:
        c.font = Font(bold=True)
        c.fill = head_fill
    for i, (name, w, meta) in enumerate(rows, start=2):
        ws.append([name, *w, f"=SUM(B{i}:E{i})", meta])
        ws[f"F{i}"].fill = total_fill
    last = len(rows) + 1
    t = last + 2
    ws[f"A{t}"] = "Total equipo"
    ws[f"A{t}"].font = Font(bold=True)
    for col in "BCDEFG":
        ws[f"{col}{t}"] = f"=SUM({col}2:{col}{last})"
        ws[f"{col}{t}"].font = Font(bold=True)
    for row in ws.iter_rows(min_row=2, max_row=t, min_col=2, max_col=7):
        for c in row:
            c.number_format = "#,##0"
            c.border = Border(bottom=thin)
    ws["H1"] = "Cumplimiento"
    ws["H1"].font = Font(bold=True)
    ws["H1"].fill = head_fill
    for i in range(2, last + 1):
        ws[f"H{i}"] = f"=F{i}/G{i}"
        ws[f"H{i}"].number_format = "0.0%"
    ws.column_dimensions["A"].width = 18
    for col in "BCDEFGH":
        ws.column_dimensions[col].width = 12


ws = wb.active
ws.title = "Noviembre"
sheet(ws, [("Ana Pérez", (4200, 3900, 5100, 4800), 16000), ("Martín Gómez", (2800, 3100, 2600, 3300), 14000),
           ("Sofía Ruiz", (5000, 4700, 4900, 5200), 18000), ("Diego López", (3600, 3800, 4100, 3900), 15000),
           ("Lucía Fernández", (2900, 2500, 3000, 2700), 13000), ("Pablo Díaz", (4400, 4600, 4300, 4900), 17000)])
ws["F3"].font = Font(color="C00000")
ws["F6"].font = Font(color="C00000")
ws2 = wb.create_sheet("Octubre")
sheet(ws2, [("Ana Pérez", (4000, 4100, 4300, 4500), 16000), ("Martín Gómez", (3000, 3200, 3100, 3000), 14000),
            ("Sofía Ruiz", (4800, 4600, 4700, 5000), 18000)])
ws3 = wb.create_sheet("Resumen")
ws3["A1"], ws3["B1"], ws3["C1"] = "Mes", "Total", "Fecha de cierre"
for c in ws3[1]:
    c.font = Font(bold=True, color="FFFFFF")
    c.fill = PatternFill("solid", fgColor="2F5597")
ws3["A2"], ws3["B2"] = "Noviembre", "=Noviembre!F9"
ws3["A3"], ws3["B3"] = "Octubre", "=Octubre!F6"
ws3["A4"], ws3["B4"] = "Variación", "=B2/B3-1"
ws3["B4"].number_format = "0.00%"
ws3["C2"] = datetime.date(2026, 11, 30)
ws3["C3"] = datetime.date(2026, 10, 31)
ws3["C2"].number_format = ws3["C3"].number_format = "dd/mm/yyyy"
ws3["B2"].number_format = ws3["B3"].number_format = '"$" #,##0.00'
for col, w in (("A", 14), ("B", 16), ("C", 16)):
    ws3.column_dimensions[col].width = w
wb.save(out / "ventas.xlsx")

d = Document()
d.add_heading("Propuesta de servicios", level=0)
p = d.add_paragraph("Para Acme S.A. · 6 de diciembre de 2026")
p.runs[0].font.color.rgb = RGBColor(0x66, 0x66, 0x66)
d.add_heading("Objetivo", level=1)
p = d.add_paragraph("Ordenar las compras de Acme en un solo lugar para que el equipo sepa ")
r = p.add_run("qué se pidió, a quién y cuándo llega")
r.bold = True
p.add_run(", sin buscar en el mail.")
d.add_heading("Qué incluye", level=1)
for t in ["Un tablero de pedidos con su estado.", "Un resumen cada lunes con lo que llega en la semana.",
          "Avisos cuando un pedido se atrasa."]:
    d.add_paragraph(t, style="List Bullet")
d.add_heading("Pasos", level=2)
for t in ["Relevamiento de proveedores.", "Carga inicial.", "Puesta en marcha."]:
    d.add_paragraph(t, style="List Number")
d.add_heading("Precio", level=1)
tbl = d.add_table(rows=1, cols=2)
tbl.style = "Light Grid Accent 1"
tbl.rows[0].cells[0].text = "Concepto"
tbl.rows[0].cells[1].text = "Precio"
for a, b in [("Puesta en marcha", "US$ 1.200"), ("Mensual", "US$ 300")]:
    row = tbl.add_row().cells
    row[0].text = a
    row[1].text = b
    row[1].paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.RIGHT
p = d.add_paragraph()
r = p.add_run("Validez de la oferta: 30 días.")
r.italic = True
r.font.size = Pt(9)
d.save(out / "propuesta.docx")
print("ok")
