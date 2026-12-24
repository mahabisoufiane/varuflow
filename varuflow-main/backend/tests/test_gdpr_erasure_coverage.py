"""Every table that can hold personal data is handled by the erasure.

The sweep seeds a marked row in each table for two organisations, erases one,
and checks that no marker survives for it and none is lost for the other.
"""
from __future__ import annotations

import re
import uuid

import pytest
import pytest_asyncio
from sqlalchemy import text

from app.database import async_session
from app.features.invoicing.models import Customer
from app.services import gdpr_erasure as ge

MARK = "zqpii"
MARK_DATE = "1911-11-11"
TEXT_TYPES = {"character varying", "text", "character", "json", "jsonb", "ARRAY", "inet"}
PERSONAL = re.compile(
    r"(^|_)(name|names|email|emails|phone|mobile|whatsapp|address|city|postal|zip|"
    r"personnummer|national|ssn|birth|ip|agent|note|notes|body|comment|message|reason|"
    r"contact|signature|photo|lat|lng|transcript|transcription|iban|account|content|"
    r"subject|description|token|url|extra|payload|metadata|answer|text|html|data|"
    r"response|recipients|line1|line2|gender|number)(_|$)"
)


async def _schema(db):
    return await ge._columns(db)


@pytest.mark.asyncio
async def test_every_personal_looking_column_is_classified(db_session):
    missing = []
    for table, columns in (await _schema(db_session)).items():
        if table == "alembic_version" or table in ge.RETAINED or table in ge.DELETE_TABLES:
            continue
        for column, (data_type, _, _) in columns.items():
            if data_type not in TEXT_TYPES and "birth" not in column:
                continue
            if not PERSONAL.search(column):
                continue
            if column in ge.SCRUB.get(table, ()) or f"{table}.{column}" in ge.RETAINED:
                continue
            missing.append(f"{table}.{column}")
    assert not missing, "say in app/services/gdpr_erasure.py what erasure does with: " + " ".join(sorted(missing))


@pytest.mark.asyncio
async def test_policy_matches_the_database(db_session):
    schema = await _schema(db_session)
    problems = []
    for table in [*ge.DELETE_TABLES, *ge.SCRUB]:
        if ge._scope(table, schema) is None:
            problems.append(f"{table}: missing or cannot be scoped to an organisation")
    for table, columns in ge.SCRUB.items():
        problems += [f"{table}.{c}: no such column" for c in columns if c not in schema.get(table, {})]
    assert not problems, "\n".join(problems)


# ── Sweep ─────────────────────────────────────────────────────────────────────

async def _catalog(db):
    fks = {
        (t, c): ref for t, c, ref in await db.execute(text(
            "SELECT cl.relname, a.attname, ref.relname FROM pg_constraint k "
            "JOIN pg_class cl ON cl.oid = k.conrelid JOIN pg_class ref ON ref.oid = k.confrelid "
            "JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1] "
            "WHERE k.contype = 'f' AND array_length(k.conkey, 1) = 1"
        ))
    }
    enums = dict((await db.execute(text(
        "SELECT t.typname, (array_agg(e.enumlabel ORDER BY e.enumsortorder))[1] "
        "FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid GROUP BY t.typname"
    ))).all())
    udt = {(t, c): u for t, c, u in await db.execute(text(
        "SELECT table_name, column_name, udt_name FROM information_schema.columns "
        "WHERE table_schema = current_schema()"
    ))}
    defaults = {(t, c) for t, c in await db.execute(text(
        "SELECT table_name, column_name FROM information_schema.columns "
        "WHERE table_schema = current_schema() AND (column_default IS NOT NULL OR is_identity = 'YES')"
    ))}
    checks: dict[str, list[str]] = {}
    for table, definition in await db.execute(text(
        "SELECT cl.relname, pg_get_constraintdef(k.oid) FROM pg_constraint k "
        "JOIN pg_class cl ON cl.oid = k.conrelid WHERE k.contype = 'c'"
    )):
        checks.setdefault(table, []).append(definition)
    return fks, enums, udt, defaults, checks


def _targets(schema) -> list[str]:
    wanted = {t for t in [*ge.DELETE_TABLES, *ge.SCRUB] if t != "organizations" and t in schema}
    for table in list(wanted):
        while table in ge._VIA:
            table = ge._VIA[table][1]
            wanted.add(table)
    return sorted(wanted)


def _literal(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


async def _seed(db, org_id: uuid.UUID, customer_id: uuid.UUID):
    """Insert one row per target table. Returns {table: row id or None}."""
    schema = await _schema(db)
    fks, enums, udt, defaults, checks = await _catalog(db)
    tables = _targets(schema)
    ids = {"organizations": str(org_id), "customers": str(customer_id)}
    for table in tables:
        ids.setdefault(table, str(uuid.uuid4()))

    # Skip FK triggers so parents need no seeding order.
    await db.execute(text("SET LOCAL session_replication_role = replica"))
    failures = []
    for table in tables:
        if table == "customers":
            continue
        marked = set(ge.SCRUB.get(table, ()))
        values = {}
        for column, (data_type, nullable, length) in schema[table].items():
            personal = column in marked or (
                table in ge.DELETE_TABLES and data_type in TEXT_TYPES and PERSONAL.search(column)
            )
            ref = fks.get((table, column))
            required = not nullable and (table, column) not in defaults
            kind = udt[(table, column)]
            if column == "id":
                if data_type == "uuid":
                    values[column] = _literal(ids[table])
                continue
            if column in ("org_id", "franchisor_org_id"):
                values[column] = _literal(str(org_id))
            elif column.endswith("customer_id") and data_type == "uuid":
                values[column] = _literal(str(customer_id))
            elif ref is not None:
                if ref in ids and data_type == "uuid":
                    values[column] = _literal(ids[ref])
                elif required:
                    values[column] = _literal(str(uuid.uuid4())) if data_type == "uuid" else "1"
            elif table in ge._VIA and ge._VIA[table][0] == column:
                values[column] = _literal(ids[ge._VIA[table][1]])
            elif personal or required:
                mark = f"{MARK}{uuid.uuid4().hex}"
                if data_type in ("character varying", "text", "character"):
                    allowed = next((
                        m.group(1) for d in checks.get(table, [])
                        if re.search(rf"\b{column}\b", d) and (m := re.search(r"'([^']*)'", d))
                    ), None)
                    value = allowed if allowed is not None and not personal else mark[: length or None]
                    values[column] = _literal(value)
                elif data_type in ("json", "jsonb"):
                    values[column] = _literal('{"v": "%s"}' % mark)
                elif data_type == "ARRAY":
                    values[column] = f"ARRAY[{_literal(mark)}]::{kind[1:]}[]" if personal else "'{}'"
                elif data_type == "inet":
                    values[column] = "'203.0.113.77'"
                elif data_type == "date":
                    values[column] = _literal(MARK_DATE if personal else "2026-01-01")
                elif data_type.startswith("timestamp"):
                    later = re.search(r"end|expire|until", column)
                    values[column] = "now() + interval '1 day'" if later else "now()"
                elif data_type.startswith("time"):
                    values[column] = "'10:00'"
                elif data_type == "uuid":
                    values[column] = _literal(str(uuid.uuid4()))
                elif data_type == "boolean":
                    values[column] = "false"
                elif data_type == "bytea":
                    values[column] = "'\\x00'"
                elif data_type == "USER-DEFINED":
                    values[column] = _literal(enums[kind])
                else:
                    values[column] = "1"
        columns = ", ".join(f'"{c}"' for c in values)
        statement = f'INSERT INTO "{table}" ({columns}) VALUES ({", ".join(values.values())})'
        savepoint = await db.begin_nested()
        try:
            await db.execute(text(statement.replace(":", r"\:")))
            await savepoint.commit()
        except Exception as exc:  # report every bad table at once
            await savepoint.rollback()
            failures.append(f"{table}: {str(exc).splitlines()[0][:200]}")
    assert not failures, "could not seed:\n" + "\n".join(failures)
    return {t: ids[t] for t in tables if t != "customers"}


async def _marked(db, org_id: uuid.UUID) -> dict[str, int]:
    """Count rows still carrying a marker, per table.column, for one organisation."""
    schema = await _schema(db)
    found = {}
    for table in [*ge.DELETE_TABLES, *ge.SCRUB]:
        where = ge._scope(table, schema)
        if where is None or table == "organizations":
            continue
        columns = ge.SCRUB.get(table) or [
            c for c, (kind, _, _) in schema[table].items() if kind in TEXT_TYPES and PERSONAL.search(c)
        ]
        for column in columns:
            if column not in schema[table]:
                continue
            data_type = schema[table][column][0]
            if data_type == "inet":
                test = f"host(\"{column}\") = '203.0.113.77'"
            elif data_type == "date":
                test = f"\"{column}\" = DATE '{MARK_DATE}'"
            else:
                test = f"\"{column}\"\\:\\:text LIKE '%{MARK[:4]}%'"
            count = await db.scalar(text(f'SELECT count(*) FROM "{table}" WHERE {where} AND {test}'), {"org": org_id})
            if count:
                found[f"{table}.{column}"] = count
    return found


@pytest_asyncio.fixture
async def seeded_orgs(two_orgs):
    seeded = {}
    async with async_session() as db:
        for key in ("a", "b"):
            org_id, customer_id = two_orgs[key]["org"].id, uuid.uuid4()
            db.add(Customer(id=customer_id, org_id=org_id, company_name="Kund"))
            await db.commit()
            seeded[key] = await _seed(db, org_id, customer_id)
            await db.commit()
    yield two_orgs, seeded
    # Seeded rows bypassed foreign keys, so remove them the same way.
    async with async_session() as db:
        await db.execute(text("SET LOCAL session_replication_role = replica"))
        schema = await _schema(db)
        for key in ("a", "b"):
            org_id = two_orgs[key]["org"].id
            for table in reversed(_targets(schema)):
                where = ge._scope(table, schema)
                if where:
                    await db.execute(text(f'DELETE FROM "{table}" WHERE {where}'), {"org": org_id})
        await db.commit()


@pytest.mark.asyncio
async def test_sweep_leaves_no_personal_data(seeded_orgs, client_factory):
    orgs, seeded = seeded_orgs
    org_a, org_b = orgs["a"]["org"].id, orgs["b"]["org"].id
    async with async_session() as db:
        before_a, before_b = await _marked(db, org_a), await _marked(db, org_b)
    # The seeding itself must have worked for the result to mean anything.
    assert len(before_a) > 150, len(before_a)

    async with client_factory(orgs["a"]["member"]) as client:
        res = await client.delete("/api/gdpr/organization", headers={"X-Confirm-Delete": "DELETE"})
    assert res.status_code == 204, res.text

    async with async_session() as db:
        assert await _marked(db, org_a) == {}
        assert await _marked(db, org_b) == before_b
        # Deleted tables lose the row itself, the other organisation keeps its own.
        schema = await _schema(db)
        for table in ge.DELETE_TABLES:
            if "id" not in schema[table] or schema[table]["id"][0] != "uuid":
                continue
            for key, expected in (("a", 0), ("b", 1)):
                count = await db.scalar(text(f'SELECT count(*) FROM "{table}" WHERE id = :id'), {"id": seeded[key][table]})
                assert count == expected, f"{table}: {count} row(s) for organisation {key}"
        extra = await db.scalar(text(
            "SELECT extra FROM audit_log WHERE org_id = :org AND action = 'gdpr.org_anonymise'"
        ), {"org": org_a})
    assert extra["not_erased"] == []
