"""Give a useful answer where a request failed for a reason that the user can do something about.

Most endpoints turn any error into "500 Internal server error". A deleted customer, a text that is too
long or a shop address with a typing error is not a crash. The error is still logged.
"""
from __future__ import annotations

_KNOWN: tuple[tuple[tuple[str, ...], int, str], ...] = (
    (("is still referenced from table",), 409, "This is still in use somewhere else, so it cannot be deleted."),
    (("ForeignKeyViolationError",), 422, "Something you chose no longer exists. Reload the page and choose again."),
    (("UniqueViolationError",), 409, "This already exists."),
    (("StringDataRightTruncationError",), 422, "One of the texts is too long."),
    (("NumericValueOutOfRangeError",), 422, "One of the numbers is too large."),
    (("CheckViolationError",), 422, "One of the values is not allowed."),
    (
        ("Invalid isoformat string", "badly formed hexadecimal UUID", "does not match format", "invalid literal for int()"),
        422, "One of the dates, numbers or choices is not valid.",
    ),
    (
        ("UnsupportedProtocol", "ConnectError", "ConnectTimeout", "ReadTimeout", "InvalidURL"),
        502, "The other service could not be reached. Check the address and try again.",
    ),
)


def known_answer(exc: BaseException | None) -> tuple[int, str] | None:
    """``(status, message)`` for *exc* or anything that caused it, ``None`` for a real fault."""
    seen = 0
    while exc is not None and seen < 8:
        text = f"{type(exc).__name__} {exc}"
        for signs, status, message in _KNOWN:
            if any(sign in text for sign in signs):
                return status, message
        exc, seen = exc.__cause__ or exc.__context__, seen + 1
    return None
