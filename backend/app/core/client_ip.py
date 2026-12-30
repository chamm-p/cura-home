"""Herkunft eines Requests: lokales Netz oder von außen über den Reverse-Proxy.

Der eigene nginx (frontend/nginx.conf) hängt immer seinen direkten Peer an
X-Forwarded-For an. Am Backend kommt deshalb an:

- Direktzugriff im LAN (Port 9611):  "<peer>"  bzw. gar kein Header (Port 9615)
- über den Reverse-Proxy:            "[…, ]<client>, <proxy>"

Der vorletzte Eintrag stammt also vom Reverse-Proxy. Alles weiter links kann der
Client frei erfinden und wird nicht beachtet.
"""

import ipaddress
import logging
from functools import lru_cache

from fastapi import Request

from app.config import get_settings

logger = logging.getLogger(__name__)


@lru_cache
def _parse_networks(raw: str) -> tuple:
    networks = []
    for entry in (e.strip() for e in raw.split(",")):
        if not entry:
            continue
        try:
            networks.append(ipaddress.ip_network(entry, strict=False))
        except ValueError:
            logger.warning("LOCAL_LOGIN_NETWORKS: ungültiger Eintrag ignoriert: %r", entry)
    return tuple(networks)


def is_local_request(request: Request) -> bool:
    """True bei Direktzugriff oder wenn die Client-IP in LOCAL_LOGIN_NETWORKS liegt."""
    hops = [
        h.strip()
        for h in ",".join(request.headers.getlist("x-forwarded-for")).split(",")
    ]
    if len(hops) < 2:
        return True
    try:
        client = ipaddress.ip_address(hops[-2])
    except ValueError:
        return False
    client = getattr(client, "ipv4_mapped", None) or client
    return any(client in net for net in _parse_networks(get_settings().local_login_networks))
