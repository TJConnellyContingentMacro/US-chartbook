"""Build a public, compact standing-repo history backup; JSON to stdout only.

Usage: python3 refresh-repo-history.py [existing-repo-history.json] > candidate.json
Review candidate before a SHA-guarded publication. No credentials required.
"""
import collections
import datetime as dt
import json
import re
import sys
import urllib.request
from zoneinfo import ZoneInfo

SOURCE = "https://markets.newyorkfed.org/api/rp/repo/all/results/last/800.json"
START = "2025-06-26"
FULL = "2025-12-11"
TYPES = ("Treasury", "Agency", "Mortgage-Backed")
SLOTS = {"08:15": 0, "13:30": 1}

def valid_day(x):
    try:
        return isinstance(x, str) and dt.date.fromisoformat(x).isoformat() == x
    except ValueError:
        return False

def award(x):
    return type(x) is int and 0 <= x <= 10**15

def slot(o):
    total = o.get("totalAmtAccepted")
    if not award(total):
        return None
    details = o.get("details", [])
    values = []
    for k in TYPES:
        a = [x.get("amtAccepted") for x in details if x.get("securityType") == k]
        values.append(a[0] if len(a) == 1 and award(a[0]) else None)
    if any(v is not None and v > total for v in values) or (
        all(v is not None for v in values) and sum(values) != total
    ):
        values = [None, None, None]
    return [total, *values]

def parse(raw):
    today = dt.datetime.now(ZoneInfo('America/New_York')).date().isoformat()
    rows = raw["repo"]["operations"]
    byid = {}
    for o in rows:
        d = o.get("operationDate")
        if (not valid_day(d) or not START <= d <= today or
            o.get("auctionStatus") != "Results" or o.get("operationType") != "Repo" or
            o.get("term") != "Overnight" or o.get("settlementType") != "Same Day" or
            o.get("operationMethod") != ("Full Allotment" if d >= FULL else "Multiple Price") or
            o.get("releaseTime") not in SLOTS or not isinstance(o.get("operationId"),str) or
            re.search("exercise|test|contingenc", o.get("note") or "", re.I) or
            not award(o.get("totalAmtAccepted"))):
            continue
        key = o["operationId"]
        if key not in byid or (o.get("lastUpdated") or "") >= (byid[key].get("lastUpdated") or ""):
            byid[key] = o
    days = collections.defaultdict(lambda: [[], []])
    for o in byid.values():
        days[o["operationDate"]][SLOTS[o["releaseTime"]]].append(slot(o))
    # Duplicated distinct records in a slot are ambiguous, never summed.
    return {d:[x[0] if len(x)==1 else None for x in sl] for d,sl in days.items()}

def merge(previous, current):
    if not current:
        raise ValueError("No verified NY Fed repo history")
    first = min(current)
    # The last/N endpoint can cut off the oldest day; preserve its earlier archived slots.
    for d, sl in current.items():
        if d == first and d in previous:
            sl = [new if new is not None else old for new,old in zip(sl,previous[d])]
        previous[d] = sl
    return previous

def verify_previous(raw):
    if raw.get("schema_version") != 1 or raw.get("source") != SOURCE:
        raise ValueError("Invalid prior schema/source")
    prior = {}
    last = ""
    for row in raw["rows"]:
        d, am, pm = row
        if not valid_day(d) or d < START or d <= last:
            raise ValueError("Invalid date order")
        for s in (am, pm):
            if s is None:
                continue
            if len(s) != 4 or not award(s[0]) or any(v is not None and (not award(v) or v > s[0]) for v in s[1:]):
                raise ValueError("Invalid award")
            if all(v is not None for v in s[1:]) and sum(s[1:]) != s[0]:
                raise ValueError("Categories do not reconcile")
        prior[d] = [am, pm]
        last = d
    return prior

if __name__ == "__main__":
    with urllib.request.urlopen(SOURCE, timeout=25) as response:
        raw = json.load(response)
    prior = {}
    if len(sys.argv) > 1:
        with open(sys.argv[1], encoding="utf-8") as f:
            prior = verify_previous(json.load(f))
    current = parse(raw)
    if len(current) < 100 or (prior and max(current) < max(prior)):
        raise ValueError("Source history incomplete or older than backup; retain prior")
    merged = merge(prior, current)
    out = {"schema_version":1, "source":SOURCE,
           "verified_at":dt.datetime.now(dt.timezone.utc).isoformat(),
           "rows":[[d,*merged[d]] for d in sorted(merged)]}
    print(json.dumps(out, separators=(",",":")))
