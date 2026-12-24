"""Shared invoicing helpers: org/number utilities, the per-invoice outbound
email cooldown, and the PDF / Peppol UBL / Norwegian EHF document generators.

Kept apart from the route modules so it imports without a router, and is
re-exported from this package's __init__ for portal / gdpr / einvoice /
recurring_send, which depend on these generators.
"""
import logging
import uuid
from datetime import UTC, datetime
from decimal import Decimal

from fastapi import HTTPException, status

from .models import Invoice
from .pdf import render_invoice

log = logging.getLogger(__name__)

import time as _time_mod

_EMAIL_COOLDOWN_SECS = 60
_invoice_email_cooldown: dict[tuple[str, str, str], float] = {}


def _check_invoice_email_cooldown(org_id: uuid.UUID, invoice_id: uuid.UUID, kind: str) -> None:
    key = (str(org_id), str(invoice_id), kind)
    now = _time_mod.monotonic()
    prev = _invoice_email_cooldown.get(key, 0.0)
    if now - prev < _EMAIL_COOLDOWN_SECS:
        retry = int(_EMAIL_COOLDOWN_SECS - (now - prev)) + 1
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Please wait {retry}s before resending this invoice.",
        )
    _invoice_email_cooldown[key] = now
    # Bound memory: if the dict gets big, evict entries older than the
    # cooldown window. Happens at O(N) but only when we're over 10k keys,
    # which is already pathological.
    if len(_invoice_email_cooldown) > 10_000:
        cutoff = now - _EMAIL_COOLDOWN_SECS * 2
        for k in [k for k, t in _invoice_email_cooldown.items() if t < cutoff]:
            _invoice_email_cooldown.pop(k, None)


def _org(ctx: tuple) -> uuid.UUID:
    _, member = ctx
    return member.org_id


def _invoice_number(org_id: uuid.UUID, sequence: int) -> str:
    year = datetime.now(UTC).year
    return f"INV-{year}-{sequence:04d}"

def _tax_subtotals_by_rate(inv: Invoice) -> list[tuple[Decimal, Decimal, Decimal]]:
    """Group invoice lines by `tax_rate` and return one subtotal per rate.

    Returns a list of ``(rate, taxable_amount, tax_amount)`` tuples ordered
    by rate. Peppol BIS 3.0 validators enforce
    ``TaxableAmount * Percent / 100 == TaxAmount`` per ``<TaxSubtotal>`` and
    require one entry per distinct rate. Hardcoding a single 25% category
    breaks on every non-25% line item (Swedish 12% food, 6% books;
    Norwegian 15% food) and the receiver silently rejects the submission.
    """
    buckets: dict[Decimal, list[Decimal]] = {}
    for li in inv.line_items:
        rate = Decimal(li.tax_rate)
        taxable = Decimal(li.line_total)
        tax_amt = (taxable * rate / Decimal(100)).quantize(Decimal("0.01"))
        bucket = buckets.setdefault(rate, [Decimal("0.00"), Decimal("0.00")])
        bucket[0] += taxable
        bucket[1] += tax_amt
    return [(rate, vals[0], vals[1]) for rate, vals in sorted(buckets.items())]


def _generate_invoice_pdf(inv: Invoice, org) -> bytes:
    """The invoice PDF. *org* is the seller: without it the document is not a valid invoice."""
    from app.services.invoice_balance import payable

    return render_invoice(inv, org, _tax_subtotals_by_rate(inv), payable(inv))


def _seller_vat(org) -> str:
    """The seller's VAT number for an e-invoice. It must be real: a made-up one is a false document."""
    vat = ((org.vat_number if org else None) or "").strip()
    if not vat:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "SELLER_VAT_MISSING",
                "message": "Add your VAT number in Settings first. An e-invoice must carry it.",
            },
        )
    return vat


def _generate_peppol_xml(inv: Invoice, org) -> bytes:
    """Generate a Peppol BIS Billing 3.0 compliant UBL 2.1 XML invoice."""
    from app.services.invoice_balance import payable

    c = inv.customer
    org_name = org.name if org else "Varuflow"
    org_vat = _seller_vat(org)
    cur = _xml_escape(inv.currency or "SEK")
    due = payable(inv)

    lines_xml = ""
    for idx, li in enumerate(inv.line_items, start=1):
        lines_xml += f"""
    <cac:InvoiceLine>
      <cbc:ID>{idx}</cbc:ID>
      <cbc:InvoicedQuantity unitCode="C62">{li.quantity}</cbc:InvoicedQuantity>
      <cbc:LineExtensionAmount currencyID="{cur}">{li.line_total:.2f}</cbc:LineExtensionAmount>
      <cac:Item>
        <cbc:Name>{_xml_escape(li.description)}</cbc:Name>
        <cac:ClassifiedTaxCategory>
          <cbc:ID>S</cbc:ID>
          <cbc:Percent>{li.tax_rate:.2f}</cbc:Percent>
          <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
        </cac:ClassifiedTaxCategory>
      </cac:Item>
      <cac:Price>
        <cbc:PriceAmount currencyID="{cur}">{li.unit_price:.2f}</cbc:PriceAmount>
      </cac:Price>
    </cac:InvoiceLine>"""

    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<ubl:Invoice xmlns:ubl="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID>
  <cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>
  <cbc:ID>{_xml_escape(inv.invoice_number)}</cbc:ID>
  <cbc:IssueDate>{inv.issue_date}</cbc:IssueDate>
  <cbc:DueDate>{inv.due_date}</cbc:DueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>{cur}</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PartyName><cbc:Name>{_xml_escape(org_name)}</cbc:Name></cac:PartyName>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>{_xml_escape(org_vat)}</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:PartyTaxScheme>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PartyName><cbc:Name>{_xml_escape(c.company_name)}</cbc:Name></cac:PartyName>
      {f'<cac:PartyTaxScheme><cbc:CompanyID>{_xml_escape(c.vat_number)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>' if c.vat_number else ''}
    </cac:Party>
  </cac:AccountingCustomerParty>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="{cur}">{inv.vat_amount:.2f}</cbc:TaxAmount>
    {''.join(f'''<cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="{cur}">{taxable:.2f}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="{cur}">{tax_amt:.2f}</cbc:TaxAmount>
      <cac:TaxCategory>
        <cbc:ID>S</cbc:ID>
        <cbc:Percent>{rate:.2f}</cbc:Percent>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>''' for rate, taxable, tax_amt in _tax_subtotals_by_rate(inv))}
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="{cur}">{inv.subtotal:.2f}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="{cur}">{inv.subtotal:.2f}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="{cur}">{inv.total_sek:.2f}</cbc:TaxInclusiveAmount>
    {f'<cbc:PrepaidAmount currencyID="{cur}">{inv.total_sek - due:.2f}</cbc:PrepaidAmount>' if due != inv.total_sek else ''}
    <cbc:PayableAmount currencyID="{cur}">{due:.2f}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  {lines_xml}
</ubl:Invoice>"""
    return xml.encode("utf-8")


def _generate_ehf_xml(inv: Invoice, org) -> bytes:
    """Generate Norwegian EHF Billing 3.0 XML for delivery to Norwegian buyers.

    The amounts are in the invoice's own currency (``total_sek`` is an old name), and the
    file says which one that is.
    """
    c = inv.customer
    org_name = _xml_escape(org.name if org else "Varuflow")
    # vat_number is a free-form text column — any "&", "<" or ">" would
    # otherwise produce invalid XML that Peppol validators reject, silently
    # breaking B2B delivery. Strip the country/scheme prefix BEFORE escaping
    # so the replace() pattern still matches raw text.
    raw_vat = _seller_vat(org)
    org_vat = _xml_escape(raw_vat)
    endpoint_id = _xml_escape(raw_vat.replace("NO", "").replace("MVA", "").strip())
    currency = _xml_escape(inv.currency or "SEK")
    from app.services.invoice_balance import payable
    due = payable(inv)

    lines_xml = ""
    for idx, li in enumerate(inv.line_items, start=1):
        lines_xml += f"""
  <cac:InvoiceLine>
    <cbc:ID>{idx}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="C62">{li.quantity}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="{currency}">{li.line_total:.2f}</cbc:LineExtensionAmount>
    <cac:Item>
      <cbc:Name>{_xml_escape(li.description)}</cbc:Name>
      <cac:ClassifiedTaxCategory>
        <cbc:ID>S</cbc:ID>
        <cbc:Percent>{li.tax_rate:.2f}</cbc:Percent>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price>
      <cbc:PriceAmount currencyID="{currency}">{li.unit_price:.2f}</cbc:PriceAmount>
    </cac:Price>
  </cac:InvoiceLine>"""

    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID>
  <cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>
  <cbc:ID>{_xml_escape(inv.invoice_number)}</cbc:ID>
  <cbc:IssueDate>{inv.issue_date}</cbc:IssueDate>
  <cbc:DueDate>{inv.due_date}</cbc:DueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>{currency}</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cbc:EndpointID schemeID="0192">{endpoint_id}</cbc:EndpointID>
      <cac:PartyName><cbc:Name>{org_name}</cbc:Name></cac:PartyName>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>{org_vat}</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:PartyTaxScheme>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PartyName><cbc:Name>{_xml_escape(c.company_name)}</cbc:Name></cac:PartyName>
      {f'<cac:PostalAddress><cbc:StreetName>{_xml_escape(c.address)}</cbc:StreetName><cac:Country><cbc:IdentificationCode>NO</cbc:IdentificationCode></cac:Country></cac:PostalAddress>' if c.address else ''}
      {f'<cac:PartyTaxScheme><cbc:CompanyID>{_xml_escape(c.vat_number)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>' if c.vat_number else ''}
    </cac:Party>
  </cac:AccountingCustomerParty>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="{currency}">{inv.vat_amount:.2f}</cbc:TaxAmount>
    {''.join(f'''<cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="{currency}">{taxable:.2f}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="{currency}">{tax_amt:.2f}</cbc:TaxAmount>
      <cac:TaxCategory>
        <cbc:ID>S</cbc:ID>
        <cbc:Percent>{rate:.2f}</cbc:Percent>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>''' for rate, taxable, tax_amt in _tax_subtotals_by_rate(inv))}
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="{currency}">{inv.subtotal:.2f}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="{currency}">{inv.subtotal:.2f}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="{currency}">{inv.total_sek:.2f}</cbc:TaxInclusiveAmount>
    {f'<cbc:PrepaidAmount currencyID="{currency}">{inv.total_sek - due:.2f}</cbc:PrepaidAmount>' if due != inv.total_sek else ''}
    <cbc:PayableAmount currencyID="{currency}">{due:.2f}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  {lines_xml}
</Invoice>"""
    return xml.encode("utf-8")


def _xml_escape(text: str) -> str:
    return (
        str(text)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&apos;")
    )


