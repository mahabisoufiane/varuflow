"""The invoice as a PDF, with what a Swedish invoice must carry: seller with organisation and VAT
number, buyer, number, dates, lines, VAT per rate, and where to pay.
"""
from __future__ import annotations

from decimal import Decimal
from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table

INK = colors.HexColor("#1a2332")
MUTED = colors.HexColor("#5b6472")
RULE = colors.HexColor("#d5d9e0")
MARGIN = 20 * mm  # ReportLab adds 6 points of padding inside its own margins

TEXTS = {
    "en": {
        "invoice": "Invoice", "deposit": "Deposit invoice", "final": "Final invoice", "draft": "Draft",
        "number": "Invoice number", "issued": "Invoice date", "due": "Due date", "to": "Bill to",
        "org": "Company no.", "vat_no": "VAT no.", "what": "Description", "qty": "Quantity",
        "price": "Unit price", "vat": "VAT", "amount": "Amount", "net": "Total excluding VAT",
        "vat_of": "VAT {rate} % on {base}", "total": "Total", "less": "Deposit already invoiced, with VAT",
        "to_pay": "To pay", "pay_to": "Payment", "reference": "Please give {number} as the reference.",
        "contact": "Questions", "notes": "Notes", "page": "Page",
    },
    "sv": {
        "invoice": "Faktura", "deposit": "Förskottsfaktura", "final": "Slutfaktura", "draft": "Utkast",
        "number": "Fakturanummer", "issued": "Fakturadatum", "due": "Förfallodatum", "to": "Kund",
        "org": "Org.nr", "vat_no": "Momsreg.nr", "what": "Beskrivning", "qty": "Antal",
        "price": "À-pris", "vat": "Moms", "amount": "Belopp", "net": "Summa exklusive moms",
        "vat_of": "Moms {rate} % på {base}", "total": "Totalt", "less": "Tidigare fakturerat förskott, inkl. moms",
        "to_pay": "Att betala", "pay_to": "Betalning", "reference": "Ange {number} som referens.",
        "contact": "Frågor", "notes": "Noteringar", "page": "Sida",
    },
}


def invoice_language(inv, org) -> str:
    """Swedish between two Swedish companies, otherwise English."""
    foreign = lambda vat: bool(vat) and vat.strip()[:2].isalpha() and not vat.strip().upper().startswith("SE")
    abroad = foreign(getattr(org, "vat_number", None)) or foreign(inv.customer.vat_number)
    country = (getattr(org, "country_code", None) or "SE").upper()
    return "en" if abroad or country != "SE" or (inv.currency or "SEK") != "SEK" else "sv"


def _money(value, lang: str) -> str:
    text = f"{Decimal(value):,.2f}"
    return text if lang == "en" else text.replace(",", "\u00a0").replace(".", ",")


def _plain(value, lang: str) -> str:
    """12.000 -> 12, 1.50 -> 1.5 (1,5 in Swedish)."""
    text = f"{Decimal(value):f}"
    text = text.rstrip("0").rstrip(".") if "." in text else text
    return text if lang == "en" else text.replace(".", ",")


def _style(name: str, **kw) -> ParagraphStyle:
    base = {"fontName": "Helvetica", "fontSize": 9.5, "leading": 13, "textColor": INK}
    return ParagraphStyle(name, **{**base, **kw})


BODY = _style("body")
RIGHT = _style("right", alignment=TA_RIGHT)
LABEL = _style("label", textColor=MUTED, fontSize=8.5, leading=12)
STRONG = _style("strong", fontName="Helvetica-Bold")
STRONG_RIGHT = _style("strong-right", fontName="Helvetica-Bold", alignment=TA_RIGHT)
HEAD = _style("head", fontName="Helvetica-Bold", fontSize=20, leading=25)
SELLER = _style("seller", fontName="Helvetica-Bold", fontSize=12, leading=16)
DUE = _style("due", fontName="Helvetica-Bold", fontSize=12.5, leading=17, alignment=TA_RIGHT)


def _p(text, style=BODY) -> Paragraph:
    """User text is escaped: ReportLab reads its input as markup."""
    return Paragraph(escape("" if text is None else str(text)).replace("\n", "<br/>"), style)


def _party(x, t) -> list:
    out = []
    if getattr(x, "address", None):
        out.append(_p(x.address))
    if x.org_number:
        out.append(_p(f"{t['org']} {x.org_number}"))
    if x.vat_number:
        out.append(_p(f"{t['vat_no']} {x.vat_number}"))
    return out


def render_invoice(inv, org, vat_rows, due_total) -> bytes:
    """*vat_rows* is ``[(rate, net, vat)]`` and *due_total* what is left after a deposit."""
    lang = invoice_language(inv, org)
    t = TEXTS[lang]
    cur = inv.currency or "SEK"
    money = lambda v: _money(v, lang)
    width = A4[0] - 2 * MARGIN
    kind = inv.invoice_type if inv.invoice_type in ("deposit", "final") else "invoice"
    status = getattr(inv.status, "value", inv.status)
    title = t[kind] + (f" ({t['draft']})" if status == "DRAFT" else "")

    facts = Table(
        [[_p(t[k], LABEL), _p(v, STRONG_RIGHT)] for k, v in (
            ("number", inv.invoice_number), ("issued", inv.issue_date), ("due", inv.due_date))],
        colWidths=[32 * mm, 43 * mm],
        style=[("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
               ("TOPPADDING", (0, 0), (-1, -1), 1), ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
               ("VALIGN", (0, 0), (-1, -1), "TOP")],
    )
    flush = [("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
             ("VALIGN", (0, 0), (-1, -1), "TOP")]
    c = inv.customer
    story = [
        Table([[[_p(org.name if org else "", SELLER), *(_party(org, t) if org else [])],
                [_p(title, HEAD), Spacer(1, 2 * mm), facts]]],
              colWidths=[width - 75 * mm, 75 * mm], style=flush),
        Spacer(1, 10 * mm),
        _p(t["to"], LABEL), _p(c.company_name, STRONG), *_party(c, t),
        Spacer(1, 9 * mm),
    ]

    rows = [[_p(t["what"], LABEL)] + [
        _p(x, _style("lr", textColor=MUTED, fontSize=8.5, leading=12, alignment=TA_RIGHT))
        for x in (t["qty"], t["price"], t["vat"], f"{t['amount']} {cur}")]]
    for li in inv.line_items:
        rows.append([_p(li.description), _p(_plain(li.quantity, lang), RIGHT), _p(money(li.unit_price), RIGHT),
                     _p(f"{_plain(li.tax_rate, lang)} %", RIGHT), _p(money(li.line_total), RIGHT)])
    story.append(Table(rows, colWidths=[width - 95 * mm, 20 * mm, 27 * mm, 18 * mm, 30 * mm], repeatRows=1, style=[
        ("LEFTPADDING", (0, 0), (0, -1), 0), ("RIGHTPADDING", (-1, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 0), (-1, 0), 0.9, INK), ("LINEBELOW", (0, 1), (-1, -1), 0.4, RULE)]))
    story.append(Spacer(1, 4 * mm))

    sums = [(t["net"], money(inv.subtotal), BODY, RIGHT)]
    sums += [(t["vat_of"].format(rate=_plain(r, lang), base=money(net)), money(vat), BODY, RIGHT)
             for r, net, vat in vat_rows]
    if due_total != inv.total_sek:
        sums += [(t["total"], money(inv.total_sek), STRONG, STRONG_RIGHT),
                 (t["less"], f"-{money(inv.total_sek - due_total)}", BODY, RIGHT)]
    sums.append((t["to_pay"], f"{money(due_total)} {cur}", STRONG, DUE))
    story.append(Table([[_p(a, sa), _p(b, sb)] for a, b, sa, sb in sums], colWidths=[62 * mm, 48 * mm], hAlign="RIGHT",
                       style=[*flush, ("TOPPADDING", (0, 0), (-1, -1), 2), ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
                              ("VALIGN", (0, -1), (-1, -1), "MIDDLE"),
                              ("LINEABOVE", (0, -1), (-1, -1), 0.9, INK), ("TOPPADDING", (0, -1), (-1, -1), 5)]))

    pay, mail = getattr(org, "payment_details", None), getattr(org, "invoice_email", None)
    if pay:
        story += [Spacer(1, 9 * mm), _p(t["pay_to"], LABEL), _p(pay, STRONG),
                  _p(t["reference"].format(number=inv.invoice_number))]
    if mail:
        story += [Spacer(1, 4 * mm), _p(t["contact"], LABEL), _p(mail)]
    if inv.notes:
        story += [Spacer(1, 6 * mm), _p(t["notes"], LABEL), _p(inv.notes)]

    def foot(canvas, doc):
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(MUTED)
        canvas.drawString(MARGIN, 11 * mm, str(inv.invoice_number))
        canvas.drawRightString(A4[0] - MARGIN, 11 * mm, f"{t['page']} {doc.page}")

    buffer = BytesIO()
    SimpleDocTemplate(buffer, pagesize=A4, leftMargin=MARGIN - 6, rightMargin=MARGIN - 6, topMargin=18 * mm,
                      bottomMargin=20 * mm, title=f"{title} {inv.invoice_number}",
                      author=org.name if org else "").build(story, onFirstPage=foot, onLaterPages=foot)
    return buffer.getvalue()
