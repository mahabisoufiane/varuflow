"""Every hand-written SQL statement must name tables and columns that exist.

SQL in ``text("…")`` is only checked when it runs. Two report pages asked for ``issued_date`` and
``total_amount``, which never existed, and always failed. PostgreSQL's PREPARE checks a statement
without running it.
"""
from __future__ import annotations

import ast
import re
import sys
from pathlib import Path

import pytest

from app.database import engine

APP = Path(__file__).resolve().parents[1] / "app"
STATEMENT = re.compile(r"^\s*(SELECT|INSERT|UPDATE|DELETE|WITH)\b", re.I)
# Colon-names are parameters; "::" is a cast.
PARAM = re.compile(r"(?<![:\w]):([a-zA-Z_]\w*)")


def statements() -> list[tuple[str, str]]:
    found = []
    for path in sorted(APP.rglob("*.py")):
        if ".".join(("app", *path.relative_to(APP).with_suffix("").parts)) not in sys.modules:
            continue  # an old copy that the server does not load
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if (
                isinstance(node, ast.Call)
                and getattr(node.func, "id", getattr(node.func, "attr", "")) in ("text", "_text", "sa_text", "sql_text")
                and node.args
                and isinstance(node.args[0], ast.Constant)
                and isinstance(node.args[0].value, str)
                and STATEMENT.match(node.args[0].value)
            ):
                found.append((f"{path.relative_to(APP)}:{node.lineno}", node.args[0].value))
    return found


def numbered(sql: str) -> str:
    names: list[str] = []

    def place(match: re.Match) -> str:
        if match[1] not in names:
            names.append(match[1])
        return f"${names.index(match[1]) + 1}"

    return PARAM.sub(place, sql)


async def test_statements_fit_the_database(db_session):
    wrong = []
    async with engine.connect() as conn:
        raw = (await conn.get_raw_connection()).driver_connection
        for where, sql in statements():
            try:
                await raw.prepare(numbered(sql))
            except Exception as exc:  # noqa: BLE001 — collected and shown together
                # A parameter used with two types is a question of the driver, not of the tables.
                if type(exc).__name__ not in ("IndeterminateDatatypeError", "AmbiguousParameterError"):
                    wrong.append(f"{where}: {exc}")
    assert not wrong, f"{len(wrong)} statements do not fit:\n" + "\n".join(wrong)
