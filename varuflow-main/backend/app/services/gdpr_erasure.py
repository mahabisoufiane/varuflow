"""GDPR Art. 17: erase personal data held in an organisation's records.

``DELETE /api/gdpr/organization`` anonymises the organisation and its customers
and removes memberships itself; this module handles every other table.

Three lists say what happens to personal data, and
``tests/test_gdpr_erasure_coverage.py`` fails when a new text column that looks
personal is in none of them:

* ``DELETE_TABLES`` - rows with no accounting or legal value are removed.
* ``SCRUB`` - the row stays (history, totals, foreign keys) and the listed
  columns are emptied.
* ``RETAINED`` - kept on purpose, with the reason.

Accounting records (bokforingslagen 7 kap. 2 §) are never deleted here.
"""
from __future__ import annotations

import logging
import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

log = logging.getLogger(__name__)


# Children come before their parents.
DELETE_TABLES: tuple[str, ...] = tuple("""
    customer_contacts customer_notes customer_addresses customer_staff_notes
    customer_preferences customer_important_dates customer_history_events
    customer_notification_prefs customer_org_members customer_portal_tokens
    portal_otp_tokens portal_sessions customer_app_push_tokens customer_api_keys
    customer_webhook_deliveries customer_webhooks calendar_sync_tokens merchant_calendar_syncs
    saved_payment_methods wallet_passes family_members
    customer_voice_notes customer_chat_messages customer_chat_threads
    portal_chat_messages portal_ticket_replies portal_tickets
    live_chat_messages chatbot_conversations live_chat_sessions
    ai_email_drafts smart_reply_logs conversation_sentiment_logs
    message_translations unified_messages unified_inbox_threads
    sms_messages sms_opt_outs campaign_sends email_sequence_enrollments
    email_template_sends friendly_reminders invoice_view_events invoice_notes
    cart_sessions product_waitlist_entries lead_score_events leads
    lead_form_submissions live_tracking_sessions order_timeline_events
    service_timeline_events service_timelines service_photo_updates
    service_status_alerts employee_emergency_contacts staff_background_checks
    staff_credentials staff_portfolio_photos staff_messages supplier_contacts
    supplier_notes supplier_portal_tokens accountant_forwarding
    investor_update_recipients statement_requests job_card_photos
    digital_signatures voice_notes voice_report_queries voice_shortcuts
    search_history lock_screen_alerts watch_sessions device_tokens
    push_notification_tokens data_room_shares custom_field_values
    api_key_usages api_keys webhook_deliveries webhook_endpoints
    zapier_event_logs zapier_hooks notification_channels integration_configs
    local_payment_configs scheduled_reports scheduled_dashboards
    report_builder_schedules org_ip_allowlist import_jobs fortnox_oauth_states
""".split())


SCRUB: dict[str, tuple[str, ...]] = {table: tuple(cols.split()) for table, cols in {
    # sales and service
    "quotes": "title cover_text decline_reason acceptance_name acceptance_ip change_request_comment public_token",
    "appointments": "notes",
    "appointment_reminders": "error_message",
    "booking_subscriptions": "notes",
    "booking_waitlist": "notes",
    "group_bookings": "title notes",
    "group_booking_participants": "name email",
    "deals": "title notes win_reason loss_reason",
    "deal_activities": "note actor_name old_value new_value",
    "tickets": "title description resolution_notes",
    "meeting_notes": "title content attendees action_items",
    "tasks": "title description",
    "task_comments": "body",
    "wm_tasks": "title description",
    "ops_work_orders": "title description location",
    "job_cards": "title description site_address customer_signature_url notes",
    "job_card_labour": "staff_name notes",
    "work_order_labour_lines": "operator_name notes",
    "projects": "name description",
    "project_tasks": "description assignee_name",
    "project_time_entries": "operator_name",
    "delivery_routes": "driver_name notes",
    "route_stops": "label address lat lng exception_reason pod_photo_url pod_signature_data notes",
    "return_pickup_requests": "pickup_address_line1 pickup_address_city pickup_postal_code",
    "return_requests": "reason description photo_url resolution_notes",
    "warranty_records": "serial_number notes",
    "buyer_purchase_orders": "buyer_org_name notes",
    "buyer_order_approvals": "notes",
    "identity_verifications": "document_ref notes",
    "video_consultations": "room_name room_url staff_join_token customer_join_token recording_url notes",
    "disputes": "description resolution_notes",
    "dispute_messages": "sender_name body attachments",
    "reviews": "comment",
    "merchant_customer_reviews": "body",
    "service_reviews": "reviewer_name body reply_text",
    "satisfaction_surveys": "comment token",
    "nps_surveys": "comment",
    "upsell_suggestions": "message",
    "ai_customer_personas": "name description",
    "ai_recommendations": "title reason",
    "activity_events": "summary metadata",
    "anomaly_findings": "title detail context resolution_note",
    "anomaly_notifications": "title body",
    "family_groups": "name",
    "quote_comparisons": "title notes",
    # contracts and consent
    "customer_contracts": "title body termination_reason signer_name signer_email signature_hash",
    "nda_agreements": "title body signer_name signer_email signature_hash",
    "esign_requests": "title message signed_pdf_url audit_certificate_url",
    "esign_signatories": "name email token decline_reason signature_data ip_address user_agent",
    "esign_audit_entries": "actor_email actor_name ip_address metadata",
    "consent_records": "ip_address notes",
    "portal_terms_acceptances": "ip_address",
    "dsar_requests": "requester_name requester_email description response_notes response_package_url",
    "whistleblower_reports": "reporter_contact",
    # payments (the payment and order records themselves stay)
    "online_orders": "customer_email tracking_url",
    "local_payment_sessions": "customer_email customer_name redirect_url callback_url provider_response",
    "gcc_payment_sessions": "webhook_payload",
    "stripe_terminal_sessions": "stripe_response",
    # staff
    "staff": "name gender specialties",
    "employee_profiles": "full_legal_name date_of_birth national_id bank_account bank_name address",
    "employee_contracts": "file_url notes",
    "employee_training_records": "certificate_url notes",
    "training_requests": "justification manager_notes",
    "leave_requests": "reason rejection_reason reviewer_note requester_email",
    "staff_availability_overrides": "reason",
    "timesheets": "manager_comment",
    "timesheet_lines": "adjustment_reason",
    "shift_swap_requests": "requester_note manager_notes",
    "shifts": "notes",
    "performance_reviews": "goals self_assessment manager_review check_in_notes development_plan",
    "approval_delegates": "delegated_to_email note",
    "approval_requests": "requested_by_email resource_label reviewer_note",
    "approval_rules": "notify_email",
    "decision_log": "decided_by_name",
    "pentest_reports": "tester_name",
    "qc_inspections": "inspector_name notes",
    # third parties
    "suppliers": "email phone",
    "partners": "contact_name contact_email notes",
    "partner_deals": "deal_name notes",
    "franchise_agreements": "franchisee_email notes metadata",
    "conflict_declarations": "counterparty_name relationship_description review_notes",
    "shareholders": "email notes",
    "shareholdings": "notes",
    "lead_forms": "notify_email",
    "chatbot_configs": "handoff_email",
    "organizations": "legal_name orders_notification_email auto_reorder_notify_email",
}.items()}


# "table" or "table.column" -> why it is kept.
RETAINED: dict[str, str] = {}


def _retain(reason: str, names: str) -> None:
    RETAINED.update({name: reason for name in names.split()})


_retain("accounting record (BFL 7 kap.)", """
    invoices invoice_line_items invoice_installments credit_notes credit_note_lines
    payments journal_entries journal_lines bank_accounts bank_transactions
    payroll_entries expenses expense_notes mileage_logs payable_invoices
    supplier_credit_notes supplier_credit_note_lines purchase_orders
    purchase_order_items stock_movements pos_sales pos_sale_items
    online_order_items online_orders.customer_name online_orders.shipping_address
    online_orders.order_number online_orders.tracking_number
    online_orders.stripe_checkout_session_id online_orders.stripe_payment_intent_id
    zatca_invoices loyalty_transactions
""")
_retain("counterparty or statutory register entry", """
    suppliers.name suppliers.address partners.company_name
    franchise_agreements.franchisee_name shareholders.name
""")
_retain("tamper-evident audit trail / proof of consent", "audit_log consent_audit_log")
_retain("handled by the erasure endpoint itself", "organizations customers documents organization_members")
_retain("whistleblowing law requires the report to be kept", "whistleblower_reports")
_retain("platform account or platform table, not organisation data", """
    auth_users auth_refresh_tokens auth_login_attempts accounting_firm_partners
    accounting_partner_referrals trial_email_sends trial_enrollments
    trial_sequences trial_sequence_steps waitlist status_incidents health_checks
    modules exchange_rates stripe_processed_events operator_referrals
""")

# Free text and labels the organisation wrote about its own business (products,
# templates, procedures, plans), and system references. They are not records
# about a person, though someone could type a name into one.
_retain("business content or system reference, not a record about a person", """
    ab_test_variants.subject_line ab_test_variants.body_html ab_tests.name
    achievements.description ai_photo_tags.photo_url ai_product_descriptions.generated_text
    announcements.body appointment_checkin_tokens.token_hash approval_rules.description
    attribution_sources.name auto_reorder_runs.error_message board_packs.pdf_url
    board_packs.notes bom_headers.name bom_lines.notes budget_lines.account_code budgets.name
    budgets.review_notes buyer_po_line_items.description
    buyer_purchase_orders.buyer_po_number campaigns.name campaigns.subject
    campaigns.body_html carbon_entries.description carbon_entries.data_source
    cash_flow_adjustments.note cashflow_scenarios.name cashflow_scenarios.description
    chart_of_accounts.name chart_of_accounts.account_type chart_of_accounts.account_subtype
    chatbot_configs.welcome_message chatbot_configs.fallback_message
    checklist_run_items.notes checklist_template_items.description
    checklist_templates.description custom_field_definitions.name custom_reports.name
    custom_reports.description customer_app_config.app_name customer_app_config.logo_url
    customer_app_config.welcome_message customer_tags.name dashboard_configs.name
    dashboard_layouts.name data_room_documents.name data_room_documents.file_url
    data_room_folders.name data_room_folders.description deal_stages.name
    delivery_routes.name dilution_scenarios.notes elimination_entries.description
    email_sequence_steps.step_number email_sequence_steps.subject
    email_sequence_steps.body_html email_sequences.name email_templates.name
    email_templates.subject email_templates.body_html employee_onboarding_tasks.description
    employee_training_records.training_name esg_reports.notes expense_budgets.note
    expense_categories.name expense_categories.sie_account expense_reports.note
    expense_reports.review_note expense_tags.name fixed_assets.name fixed_assets.account_code
    fixed_assets.notes insurance_claims.description insurance_policies.policy_name
    insurance_policies.policy_number insurance_policies.notes
    intercompany_transfers.description investor_updates.generated_pdf_url invoice_tags.name
    invoice_templates.name invoice_templates.logo_url invoice_templates.footer_text
    invoice_templates.header_text job_card_parts.description job_cards.job_number
    kb_articles.body kb_categories.name kit_assemblies.notes kit_definitions.name
    kit_definitions.description kpi_goals.name landed_cost_charges.notes
    landing_pages.cta_text landing_pages.cta_url landing_pages.body_html
    lead_forms.description lead_forms.redirect_url loyalty_programs.name
    mandatory_training_requirements.training_name mandatory_training_requirements.description
    market_expansion_checklists.country_name marketing_broadcasts.name
    marketing_broadcasts.body_text meeting_links.description membership_tiers.name
    membership_tiers.card_text_color merchant_subscription_plans.name
    merchant_subscription_plans.description notification_bundle_configs.bundle_name
    nps_surveys.response_time_seconds okr_objectives.description org_branding.app_name
    org_branding.logo_url org_branding.favicon_url org_location_timezones.location_name
    partner_programs.name partner_programs.description
    payment_plan_instalments.instalment_number pentest_reports.file_url
    performance_cycles.name petty_cash_transactions.description
    petty_cash_transactions.receipt_url policy_documents.content pos_sessions.notes
    pricing_experiments.name pricing_experiments.description product_batches.batch_number
    product_notes.body product_tags.name products.name products.image_url
    products.description project_expenses.description project_expenses.receipt_url
    project_retainers.name project_time_entries.description public_holidays.name
    purchase_order_notes.body purchase_order_tags.name purchase_request_items.description
    purchase_requests.review_note purchase_requests.template_name qc_checklists.name
    quote_line_items.description quotes.quote_number recurring_expense_templates.description
    recurring_reminders.description regulatory_events.notes reminder_occurrences.notes
    return_pickup_requests.courier_tracking_number review_requests.token_hash
    risk_items.description saved_filters.name saved_reports.name scenarios.name
    scenarios.description segments.name segments.description service_bundles.name
    service_insurance_addons.name service_insurance_addons.description
    service_insurance_addons.coverage_description services.name services.description
    share_classes.name sop_documents.content_markdown sop_versions.content_markdown
    sop_versions.change_notes staff_message_reads.message_id stock_count_items.note
    stock_counts.note stock_transfers.notes storefronts.name storefronts.logo_url
    subscription_grace_periods.failure_reason subscription_pauses.reason
    subscription_pauses.resume_reason supplier_sustainability_ratings.audit_notes
    supplier_tags.name tags.name time_entries.description training_requests.training_name
    vendor_manual_ratings.comment warehouse_notes.body warehouse_tags.name warehouses.name
    warranty_records.product_name_snapshot wm_announcements.body work_orders.order_number
    work_orders.notes workflow_rules.name workflow_rules.description
""")

# Scoping for tables without an org_id column.
_ORG_COLUMN = {
    "franchise_agreements": "franchisor_org_id",
    "organizations": "id",
}
_VIA = {  # table: (foreign key column, parent table)
    "api_key_usages": ("key_id", "api_keys"),
    "appointment_reminders": ("appointment_id", "appointments"),
    "campaign_sends": ("campaign_id", "campaigns"),
    "dispute_messages": ("dispute_id", "disputes"),
    "esign_audit_entries": ("request_id", "esign_requests"),
    "esign_signatories": ("request_id", "esign_requests"),
    "family_members": ("family_group_id", "family_groups"),
    "group_booking_participants": ("group_booking_id", "group_bookings"),
    "investor_update_recipients": ("update_id", "investor_updates"),
    "job_card_labour": ("job_card_id", "job_cards"),
    "job_card_photos": ("job_card_id", "job_cards"),
    "lead_score_events": ("lead_id", "leads"),
    "live_chat_messages": ("session_id", "live_chat_sessions"),
    "message_translations": ("message_id", "unified_messages"),
    "portal_ticket_replies": ("ticket_id", "portal_tickets"),
    "service_timeline_events": ("timeline_id", "service_timelines"),
    "task_comments": ("task_id", "tasks"),
    "timesheet_lines": ("timesheet_id", "timesheets"),
    "webhook_deliveries": ("endpoint_id", "webhook_endpoints"),
    "work_order_labour_lines": ("work_order_id", "work_orders"),
}

# NOT NULL JSON columns that hold a list rather than an object.
_JSON_LISTS = {"attendees", "action_items", "attachments"}


async def _columns(db: AsyncSession) -> dict[str, dict[str, tuple[str, bool, int | None]]]:
    rows = await db.execute(text(
        "SELECT table_name, column_name, data_type, is_nullable, character_maximum_length "
        "FROM information_schema.columns WHERE table_schema = current_schema()"
    ))
    schema: dict[str, dict] = {}
    for table, column, data_type, nullable, length in rows:
        schema.setdefault(table, {})[column] = (data_type, nullable == "YES", length)
    return schema


def _scope(table: str, schema: dict) -> str | None:
    """SQL condition selecting *table*'s rows that belong to ``:org``."""
    column = _ORG_COLUMN.get(table, "org_id")
    if column in schema.get(table, {}):
        return f'"{column}" = :org'
    if table in _VIA:
        fk, parent = _VIA[table]
        parent_scope = _scope(parent, schema)
        if parent_scope and fk in schema.get(table, {}):
            return f'"{fk}" IN (SELECT id FROM "{parent}" WHERE {parent_scope})'
    return None


def _empty_value(column: str, data_type: str, nullable: bool, length: int | None) -> str:
    """SQL expression that replaces a personal value."""
    if nullable:
        return "NULL"
    if data_type in ("json", "jsonb"):
        return f"'{'[]' if column in _JSON_LISTS else '{}'}'"
    if data_type == "ARRAY":
        return "'{}'"
    # Random, so unique columns (tokens, e-mails) stay unique.
    value = "'erased-' || md5(random()::text || clock_timestamp()::text)"
    return f"left({value}, {int(length)})" if length else value


async def erase_personal_data(db: AsyncSession, org_id: uuid.UUID) -> list[str]:
    """Scrub and delete personal data for *org_id*. The caller commits.

    Returns the tables or columns that could not be processed because this
    database does not have them (schema drift), so the erasure can record it.
    """
    await db.flush()
    schema = await _columns(db)
    skipped: list[str] = []
    params = {"org": org_id}

    for table, columns in SCRUB.items():
        where = _scope(table, schema)
        if where is None:
            skipped.append(table)
            continue
        assignments = []
        for column in columns:
            if column in schema[table]:
                assignments.append(f'"{column}" = {_empty_value(column, *schema[table][column])}')
            else:
                skipped.append(f"{table}.{column}")
        if assignments:
            await db.execute(text(f'UPDATE "{table}" SET {", ".join(assignments)} WHERE {where}'), params)

    for table in DELETE_TABLES:
        where = _scope(table, schema)
        if where is None:
            skipped.append(table)
            continue
        await db.execute(text(f'DELETE FROM "{table}" WHERE {where}'), params)

    if skipped:
        log.error("gdpr erasure incomplete, not in database | org_id=%s | %s", org_id, skipped)
    return skipped
