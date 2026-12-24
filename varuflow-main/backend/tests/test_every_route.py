"""Call every address of the server with plausible data. None may answer with a crash (500).

The bodies come from the server's own OpenAPI description. What a POST creates is then opened,
changed and deleted. "Refused" (4xx) and "not set up" (501-503) are fine answers.
"""
from __future__ import annotations

import asyncio
import logging
import re
import uuid
from datetime import date, datetime, timedelta, timezone

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.middleware.rate_limit import _reset_for_tests as reset_rate_limit
from tests.test_money_db import shop  # noqa: F401 — the fixture

# These end the company or the session the test runs with, or listen without end.
SKIP = re.compile(r"/gdpr|/auth/|/account|/sandbox|/stream|/events$|/ws|/scheduler|/seed|/reset")
BY_FORMAT = {
    "date": lambda: date.today().isoformat(),
    "date-time": lambda: (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
    "time": lambda: "09:00:00",
    "email": lambda: "test@example.com",
    "uri": lambda: "https://example.com/x",
    "binary": lambda: "x",
}


BY_NAME = {
    "period": "2026-01", "month": "2026-01", "country": "SE", "currency": "SEK", "email": "test@example.com",
    "time_of_day": "09:00", "locale": "sv", "language": "sv", "timezone": "Europe/Stockholm",
}


class Bodies:
    def __init__(self, spec: dict, ids: dict[str, str]):
        self.spec, self.ids = spec, ids

    def one(self, schema: dict, name: str = "", depth: int = 0):
        if "$ref" in schema:
            return self.one(self.spec["components"]["schemas"][schema["$ref"].rsplit("/", 1)[-1]], name, depth + 1)
        for many in ("anyOf", "oneOf", "allOf"):
            if many in schema:
                real = [s for s in schema[many] if s.get("type") != "null"]
                return self.one(real[0], name, depth) if real else None
        if "const" in schema:
            return schema["const"]
        if schema.get("enum"):
            return schema["enum"][0]
        kind = schema.get("type")
        if kind == "object" or "properties" in schema:
            if depth > 6:
                return {}
            return {k: self.one(v, k, depth + 1) for k, v in schema.get("properties", {}).items()}
        if kind == "array":
            return [self.one(schema.get("items", {}), name.rstrip("s"), depth + 1)] if depth < 6 else []
        if kind in ("integer", "number"):
            low = schema.get("minimum", schema.get("exclusiveMinimum", 0) + 1 if "exclusiveMinimum" in schema else 1)
            return max(low, 1) if schema.get("maximum", 1) >= 1 else schema["maximum"]
        if kind == "boolean":
            return True
        if schema.get("format") == "uuid" or name.endswith("_id"):
            return self.ids.get(name.removesuffix("_id")) or str(uuid.uuid4())
        if schema.get("format") in BY_FORMAT:
            return BY_FORMAT[schema["format"]]()
        if kind == "string" and name in BY_NAME:
            return BY_NAME[name]
        if schema.get("pattern"):
            return self.fitting(schema["pattern"], name)
        if "date" in name or name.endswith("_at"):
            return date.today().isoformat()
        return ("x" * schema.get("minLength", 1))[: schema.get("maxLength", 200)] if kind == "string" else {}

    def fitting(self, pattern: str, name: str) -> str:
        choice = re.match(r"^\^?\(?([\w|]+)\)?\$?$", pattern)
        tries = [choice[1].split("|")[0]] if choice else []
        tries += ["SEK", "SE", "sv", "2026-01", "09:00", "#112233", "abc", "1", "5560000001", "+46701234567"]
        return next((t for t in tries if re.search(pattern, t)), "x")


async def test_no_address_crashes(shop, caplog):  # noqa: F811
    spec = app.openapi()
    ids = {"customer": str(shop.customer.id), "product": str(shop.product.id), "org": str(shop.org.id),
           "user": str(shop.member.user_id), "member": str(shop.member.id)}
    ids["invoice"] = str((await shop.invoice("1000")).id)
    bodies = Bodies(spec, ids)
    made: dict[str, str] = {}      # address of a list → id of what was created there
    crashed: dict[str, str] = {}
    calls = 0

    def order(op):
        method, path = op
        return ({"post": 1 if "{" not in path else 3, "get": 2, "put": 4, "patch": 4, "delete": 5}[method], path)

    def simple_post(op):
        return op[0] == "post" and "{" not in op[1]

    operations = sorted(
        ((m, p) for p, methods in spec["paths"].items() for m in methods
         if m in ("get", "post", "put", "patch", "delete") and not SKIP.search(p)),
        key=order,
    )
    # Create twice: the second time there are products, staff and suppliers to refer to.
    operations = [o for o in operations if simple_post(o)] + operations + [o for o in operations if o[0] == "get"]
    async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test") as client:
        for method, path in operations:
            info = spec["paths"][path][method]

            def fill(match: re.Match) -> str:
                before = path[: match.start()].rstrip("/")
                return BY_NAME.get(match[1]) or made.get(before) or ids.get(match[1].removesuffix("_id")) or str(uuid.uuid4())

            url = re.sub(r"\{(\w+)(?::\w+)?\}", fill, path)
            if method == "delete" and url.rsplit("/", 1)[-1] in ids.values():
                continue
            query = {
                p["name"]: bodies.one(p["schema"], p["name"])
                for p in info.get("parameters", []) if p["in"] == "query" and p.get("required")
            }
            content = info.get("requestBody", {}).get("content", {})
            extra: dict = {}
            if "application/json" in content:
                extra["json"] = bodies.one(content["application/json"]["schema"])
            elif "multipart/form-data" in content:
                extra["files"] = {"file": ("x.csv", b"Name\nA\n", "text/csv")}
            reset_rate_limit()
            caplog.clear()
            calls += 1
            try:
                res = await asyncio.wait_for(client.request(method, url, params=query, **extra), 20)
            except Exception as exc:  # noqa: BLE001 — collected and shown together
                crashed[f"{method.upper()} {path}"] = f"no answer: {exc!r}"[:300]
                continue
            if res.status_code == 500:
                errors = [r for r in caplog.records if r.levelno >= logging.ERROR]
                why = "; ".join(
                    (repr(r.exc_info[1]) if r.exc_info and r.exc_info[1] else r.getMessage()) for r in errors
                )
                crashed[f"{method.upper()} {path}"] = re.sub(r"\s+", " ", why)[:420] or res.text[:200]
            elif method == "post" and res.status_code in (200, 201):
                try:
                    new = res.json().get("id")
                except (ValueError, AttributeError):
                    new = None
                if new:
                    # Things made in the second round are complete, so they win.
                    made[path] = str(new)
                    name = path.rstrip("/").rsplit("/", 1)[-1].replace("-", "_")
                    if name not in ("customers", "products", "invoices"):
                        ids[name.removesuffix("s")] = str(new)
    print(f"\n{calls} calls, {len(made)} things created")
    if crashed:
        pytest.fail(f"{len(crashed)} of {calls} calls crashed:\n" + "\n".join(f"{k} :: {v}" for k, v in sorted(crashed.items())))
