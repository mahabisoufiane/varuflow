"""Phone app cloud backup: /api/mobile-backup.

Requests carry real HS256 tokens through the real get_current_member; nothing
in the auth chain is overridden.
"""
import asyncio
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from jose import jwt
from sqlalchemy import delete, event, func, select, text

from app.config import settings
from app.database import engine
from app.features.auth.organization import Organization, OrganizationMember, OrgRole
from app.features.compliance.audit_models import AuditLogEntry
from app.features.mobile.mobile_backup import MobileBackup
from app.main import app

URL = "/api/mobile-backup"
SECRET = "test-secret-at-least-32-characters-long-for-hs256"


@pytest_asyncio.fixture(autouse=True)
async def _real_auth(monkeypatch):
    # Pooled connections belong to the previous test's event loop.
    await engine.dispose()
    monkeypatch.setattr(settings, "ENV", "production")
    monkeypatch.setattr(settings, "ALLOW_DEV_BYPASS", False)
    monkeypatch.setattr(settings, "ENFORCE_JWT_SIGNATURE", True)
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", SECRET)
    yield
    await engine.dispose()


def _headers(user_id, secret=SECRET, **claims) -> dict:
    exp = datetime.now(timezone.utc) + timedelta(minutes=5)
    token = jwt.encode({"sub": str(user_id), "exp": exp, **claims}, secret, algorithm="HS256")
    return {"Authorization": f"Bearer {token}"}


@pytest_asyncio.fixture
async def http():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


@pytest_asyncio.fixture
async def orgs(db_session):
    """Two businesses with one owner each. Deleted with SQL, so that the
    database's own ON DELETE CASCADE cleans up members and backups."""
    made = {}
    for key in "ab":
        org = Organization(id=uuid.uuid4(), name=f"Backup {key}")
        user_id = uuid.uuid4()
        db_session.add_all([
            org, OrganizationMember(org_id=org.id, user_id=user_id, role=OrgRole.OWNER)
        ])
        made[key] = {"org_id": org.id, "user_id": user_id}
    await db_session.commit()
    yield made
    await db_session.rollback()
    ids = [o["org_id"] for o in made.values()]
    await db_session.execute(delete(Organization).where(Organization.id.in_(ids)))
    await db_session.commit()
    assert not await db_session.scalar(
        select(func.count()).select_from(MobileBackup).where(MobileBackup.org_id.in_(ids))
    )


def _put(http, user_id, base, data):
    return http.put(URL, json={"base_revision": base, "data": data}, headers=_headers(user_id))


async def test_401_without_valid_token(http, orgs):
    user = orgs["a"]["user_id"]
    bad = [
        {},
        _headers(user, secret="wrong-secret-wrong-secret-wrong-secret!!"),
        _headers(user, type="portal"),
        _headers(user, exp=datetime.now(timezone.utc) - timedelta(minutes=5)),
    ]
    for headers in bad:
        assert (await http.get(URL, headers=headers)).status_code == 401
        body = {"base_revision": 0, "data": {}}
        assert (await http.put(URL, json=body, headers=headers)).status_code == 401


async def test_round_trip_and_stale_revision(http, orgs):
    user = orgs["a"]["user_id"]
    r = await http.get(URL, headers=_headers(user))
    assert (r.status_code, r.json()["code"]) == (404, "NO_BACKUP")

    data = {"customers": [{"name": "Åsa \u0000 العربية"}], "nextNo": 1001}
    r = await _put(http, user, 0, data)
    assert r.status_code == 200
    first = r.json()
    assert first["revision"] == 1 and first["updated_at"]

    r = await http.get(URL, headers=_headers(user))
    assert r.json() == {**first, "data": data}

    for stale in (0, 2):
        r = await _put(http, user, stale, {"x": 1})
        assert r.status_code == 409
        assert r.json()["revision"] == 1 and r.json()["detail"]
    assert (await http.get(URL, headers=_headers(user))).json()["data"] == data


async def test_tenant_isolation(http, orgs):
    a, b = orgs["a"]["user_id"], orgs["b"]["user_id"]
    assert (await _put(http, a, 0, {"owner": "a"})).status_code == 200
    assert (await http.get(URL, headers=_headers(b))).status_code == 404

    # B cannot aim at A's organization through the workspace header.
    aimed = {**_headers(b), "X-Branch-Org-Id": str(orgs["a"]["org_id"])}
    assert (await http.get(URL, headers=aimed)).status_code == 404

    assert (await _put(http, b, 0, {"owner": "b"})).json()["revision"] == 1
    assert (await http.get(URL, headers=_headers(a))).json()["data"] == {"owner": "a"}
    assert (await http.get(URL, headers=_headers(b))).json()["data"] == {"owner": "b"}


async def test_roles(http, orgs, db_session):
    org_id = orgs["a"]["org_id"]
    staff, admin = uuid.uuid4(), uuid.uuid4()
    db_session.add_all([
        OrganizationMember(org_id=org_id, user_id=staff, role=OrgRole.MEMBER),
        OrganizationMember(org_id=org_id, user_id=admin, role=OrgRole.ADMIN),
    ])
    await db_session.commit()
    assert (await _put(http, staff, 0, {})).status_code == 403
    assert (await http.get(URL, headers=_headers(staff))).status_code == 403
    assert (await _put(http, admin, 0, {})).status_code == 200


@pytest.mark.parametrize("base", [0, 3])
async def test_concurrent_puts_have_one_winner(http, orgs, base):
    user = orgs["a"]["user_id"]
    for n in range(base):
        assert (await _put(http, user, n, {"n": n})).status_code == 200
    results = await asyncio.gather(*[_put(http, user, base, {"writer": i}) for i in range(8)])
    winners = [i for i, r in enumerate(results) if r.status_code == 200]
    assert len(winners) == 1
    assert sorted(r.status_code for r in results) == [200] + [409] * 7
    assert {r.json()["revision"] for r in results} == {base + 1}
    stored = (await http.get(URL, headers=_headers(user))).json()
    assert stored["data"] == {"writer": winners[0]}


async def test_insert_race_is_settled_by_the_database(http, orgs, db_session):
    """Hold an uncommitted revision 1 open while a PUT that saw revision 0 runs."""
    org_id, user = orgs["a"]["org_id"], orgs["a"]["user_id"]
    db_session.add(MobileBackup(org_id=org_id, revision=1, payload='{"by":"first"}'))
    await db_session.flush()
    second = asyncio.create_task(_put(http, user, 0, {"by": "second"}))
    await asyncio.sleep(1)
    assert not second.done()
    await db_session.commit()
    r = await second
    assert (r.status_code, r.json()["revision"]) == (409, 1)
    assert (await http.get(URL, headers=_headers(user))).json()["data"] == {"by": "first"}


async def test_known_revision_gets_no_data(http, orgs):
    user = orgs["a"]["user_id"]

    async def poll(known):
        statements = []

        def record(conn, cursor, statement, *_):
            statements.append(statement)

        event.listen(engine.sync_engine, "before_cursor_execute", record)
        try:
            r = await http.get(URL, params={"known": known}, headers=_headers(user))
        finally:
            event.remove(engine.sync_engine, "before_cursor_execute", record)
        return r, any("payload" in s for s in statements)

    assert (await poll(0))[0].json()["code"] == "NO_BACKUP"
    for n in range(2):
        assert (await _put(http, user, n, {"n": n})).status_code == 200

    r, read_payload = await poll(2)
    assert (r.status_code, r.json()) == (200, {"revision": 2, "unchanged": True})
    assert not read_payload
    # Behind, or ahead because the server was restored: the full copy.
    for known in (0, 1, 7):
        r, read_payload = await poll(known)
        assert (r.json()["revision"], r.json()["data"]) == (2, {"n": 1})
        assert read_payload
    assert (await poll(-1))[0].status_code == 422
    # Another business that asks about the same number learns nothing.
    other = _headers(orgs["b"]["user_id"])
    r = await http.get(URL, params={"known": 2}, headers=other)
    assert (r.status_code, r.json()["code"]) == (404, "NO_BACKUP")


async def test_polling_has_its_own_rate_limit(http, orgs):
    phones = {**_headers(orgs["a"]["user_id"]), "X-Forwarded-For": "203.0.113.7"}
    for _ in range(120):
        r = await http.get(URL, params={"known": 1}, headers=phones)
        assert r.status_code == 404
    assert (await http.get(URL, headers=phones)).status_code == 429
    # The website on the same address still has all of its own 100 a minute.
    r = await http.get("/api/auth/me", headers=phones)
    assert r.status_code != 429
    assert (r.headers["X-RateLimit-Limit"], r.headers["X-RateLimit-Remaining"]) == ("100", "99")


async def test_push_limit_is_per_business(http, orgs):
    a, b = orgs["a"]["user_id"], orgs["b"]["user_id"]
    # Stale pushes count too; sending from many addresses does not help.
    for n in range(60):
        headers = {**_headers(a), "X-Forwarded-For": f"203.0.113.{n}"}
        r = await http.put(URL, json={"base_revision": 9, "data": {}}, headers=headers)
        assert r.status_code == 409
    assert (await _put(http, a, 0, {})).status_code == 429
    assert (await http.get(URL, headers=_headers(a))).status_code == 404
    assert (await _put(http, b, 0, {})).status_code == 200


async def test_no_audit_rows_for_polls_and_pushes(http, orgs, db_session):
    user = orgs["a"]["user_id"]
    assert (await _put(http, user, 0, {})).status_code == 200
    assert (await http.get(URL, params={"known": 1}, headers=_headers(user))).status_code == 200
    assert await db_session.scalar(
        select(func.count()).select_from(AuditLogEntry)
        .where(AuditLogEntry.org_id == orgs["a"]["org_id"])
    ) == 0


async def test_keeps_last_revision_of_previous_30_days(http, orgs, db_session):
    """Three revisions a day for 40 days, then one push today."""
    a, b = orgs["a"], orgs["b"]
    today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    for org in (a, b):
        db_session.add_all([
            MobileBackup(
                org_id=org["org_id"], revision=3 * (40 - ago) + i + 1, payload="{}",
                created_at=today - timedelta(days=ago) + timedelta(hours=h, minutes=1),
            )
            for ago in range(40, 0, -1) for i, h in enumerate((0, 12, 23))
        ])
    await db_session.commit()
    assert (await _put(http, a["user_id"], 120, {})).json()["revision"] == 121

    async def kept(org):
        return set((await db_session.scalars(
            select(MobileBackup.revision).where(MobileBackup.org_id == org["org_id"])
        )).all())

    daily = {3 * (41 - ago) for ago in range(30, 0, -1)}
    assert await kept(a) == daily | set(range(112, 122))
    assert await kept(b) == set(range(1, 121))


async def test_keeps_last_ten_revisions(http, orgs, db_session):
    a, b = orgs["a"]["user_id"], orgs["b"]["user_id"]
    assert (await _put(http, b, 0, {"n": 0})).status_code == 200
    for n in range(13):
        assert (await _put(http, a, n, {"n": n})).status_code == 200
    kept = (await db_session.scalars(
        select(MobileBackup.revision)
        .where(MobileBackup.org_id == orgs["a"]["org_id"])
        .order_by(MobileBackup.revision)
    )).all()
    assert kept == list(range(4, 14))
    assert (await http.get(URL, headers=_headers(b))).json()["revision"] == 1


async def test_size_limit(http, orgs):
    user = orgs["a"]["user_id"]
    limit = 8 * 1024 * 1024
    frame = len(b'{"base_revision":0,"data":{"x":""}}')

    def body(size):
        return b'{"base_revision":0,"data":{"x":"' + b"a" * (size - frame) + b'"}}'

    async def chunks():  # no Content-Length header
        for _ in range(9):
            yield b"a" * 1024 * 1024

    headers = _headers(user)
    assert (await http.put(URL, content=body(limit + 1), headers=headers)).status_code == 413
    assert (await http.put(URL, content=chunks(), headers=headers)).status_code == 413
    assert (await http.get(URL, headers=headers)).status_code == 404
    assert (await http.put(URL, content=body(limit), headers=headers)).status_code == 200


@pytest.mark.parametrize("raw", [
    b"", b"[]", b"not json", b'{"data":{}}', b'{"base_revision":0}',
    b'{"base_revision":0,"data":[]}', b'{"base_revision":-1,"data":{}}',
    b'{"base_revision":true,"data":{}}', b'{"base_revision":"0","data":{}}',
    b'{"base_revision":0,"data":{"x":NaN}}', b"\xff\xfe\xff",
    b'{"base_revision":0,"data":{"x":' + b"[" * 200_000 + b"]" * 200_000 + b"}}",
])
async def test_malformed_body_is_422(http, orgs, raw):
    r = await http.put(URL, content=raw, headers=_headers(orgs["a"]["user_id"]))
    assert r.status_code == 422


async def test_payload_is_encrypted_at_rest(http, orgs, db_session, monkeypatch):
    from cryptography.fernet import Fernet

    from app.services import encryption

    monkeypatch.setattr(settings, "PII_ENCRYPTION_KEY", Fernet.generate_key().decode())
    encryption._reset_cache_for_tests()
    try:
        user = orgs["a"]["user_id"]
        assert (await _put(http, user, 0, {"name": "Findable"})).status_code == 200
        raw = await db_session.scalar(
            text("SELECT payload FROM mobile_backups WHERE org_id = :id"),
            {"id": orgs["a"]["org_id"]},
        )
        assert raw.startswith("penc:v1:") and "Findable" not in raw
        r = await http.get(URL, headers=_headers(user))
        assert r.json()["data"] == {"name": "Findable"}
    finally:
        encryption._reset_cache_for_tests()


async def test_gdpr_erasure_removes_backups(http, orgs, db_session):
    a, b = orgs["a"]["user_id"], orgs["b"]["user_id"]
    for user in (a, b):
        assert (await _put(http, user, 0, {"pii": True})).status_code == 200
    # The erasure route also needs a paid module; this org is on the free plan.
    await db_session.execute(
        text("UPDATE organizations SET plan = 'ENTERPRISE' WHERE id = :id"),
        {"id": orgs["a"]["org_id"]},
    )
    await db_session.commit()
    r = await http.delete(
        "/api/gdpr/organization", headers={**_headers(a), "X-Confirm-Delete": "DELETE"}
    )
    assert r.status_code == 204, r.text
    ids = [o["org_id"] for o in orgs.values()]
    left = (await db_session.scalars(
        select(MobileBackup.org_id).where(MobileBackup.org_id.in_(ids))
    )).all()
    assert left == [orgs["b"]["org_id"]]


async def test_table_is_closed_to_supabase_rest_roles(db_session):
    enabled = await db_session.scalar(
        text("SELECT relrowsecurity FROM pg_class WHERE relname = 'mobile_backups'")
    )
    assert enabled is True
