"""Addresses typed by a user that our server then calls: only public web addresses are allowed.

Without this the server could be made to call machines on its own network.
"""
from __future__ import annotations

import asyncio
import ipaddress
import socket
from urllib.parse import urlsplit

from fastapi import HTTPException


async def public_https_url(address: str) -> str:
    """*address* as ``https://host[/path]`` without a slash at the end, or a 422 answer."""
    address = address.strip().rstrip("/")
    if "://" not in address:
        address = f"https://{address}"
    try:
        parts = urlsplit(address)
        port = parts.port
    except ValueError:
        parts, port = None, None
    if parts is None or parts.scheme != "https" or not parts.hostname or parts.username or port not in (None, 443):
        raise HTTPException(status_code=422, detail="Enter the web address of the shop, for example https://shop.example.com")
    try:
        found = await asyncio.get_running_loop().getaddrinfo(parts.hostname, 443, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError):
        raise HTTPException(status_code=422, detail="This web address does not exist. Check the spelling.")
    if not all(ipaddress.ip_address(info[4][0].split("%")[0]).is_global for info in found):
        raise HTTPException(status_code=422, detail="This web address cannot be used.")
    return address
