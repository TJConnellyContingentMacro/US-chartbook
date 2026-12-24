"""Stage only claims.json from a reviewed DOL transcription and direct FRED CSVs."""
import argparse
import copy
import csv
from datetime import date, timedelta
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.request import urlopen

SERIES = {
    "ICSA": ("Initial claims", 0),
    "CCSA": ("Continuing claims", 1),
    "IC4WSA": ("Initial claims, four-week average", 0),
    "CC4WSA": ("Continuing claims, four-week average", 1),
}


def build(previous, bulletin, feeds):
    report = copy.deepcopy(previous)
    initial = date.fromisoformat(bulletin["initialWeek"])
    release = date.fromisoformat(bulletin["released"])
    if initial.weekday() != 5 or not 1 <= (release - initial).days <= 6:
        raise ValueError("Release date and initial week disagree")
    if release.isoformat() <= previous["released"]:
        raise ValueError("Duplicate or older release")
    if not re.fullmatch(r"https://www\.dol\.gov/sites/dolgov/files/OPA/newsreleases/ui-claims/\d+\.pdf", bulletin["source"]):
        raise ValueError("Require a dated DOL bulletin")
    if set(bulletin["observations"]) != SERIES.keys() or set(bulletin["previouslyPublished"]) != SERIES.keys():
        raise ValueError("Incomplete bulletin")
    if [row["label"] for row in report["series"]] != [item[0] for item in SERIES.values()]:
        raise ValueError("Unexpected claims schema")
    for row, (code, (_, lag)) in zip(report["series"], SERIES.items()):
        week = initial - timedelta(weeks=lag)
        prior = week - timedelta(weeks=1)
        values = feeds[code]
        expected = bulletin["observations"][code]
        if len(expected) != 2 or any(type(v) is not int or v < 0 for v in expected):
            raise ValueError("Invalid DOL observations for " + code)
        if [values.get(d.isoformat()) for d in (week, prior)] != expected:
            raise ValueError("Wrong date, incomplete or revised FRED vintage for " + code)
        # Refresh overlap and every intervening week if a prior release was missed.
        start = date.fromisoformat(row["period"])
        if start >= week:
            raise ValueError("Unexpected series cutoff")
        while start <= week:
            key = start.isoformat()
            row["values"][key] = values[key]
            start += timedelta(weeks=1)
        row["period"] = week.isoformat()
    report.update(period=initial.isoformat(), released=release.isoformat(), source=bulletin["source"],
                  previouslyPublished=bulletin["previouslyPublished"])
    report.pop("snapshotId", None)
    report["snapshotId"] = hashlib.sha256(json.dumps(report, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    return report


def check_head(expected):
    local = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    remote = subprocess.check_output(["git", "ls-remote", "origin", "refs/heads/gh-pages"], text=True).split()[0]
    if local != expected or remote != expected:
        raise ValueError("Stale base: rebuild from current gh-pages")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bulletin", type=Path)
    parser.add_argument("--base", required=True)
    args = parser.parse_args()
    check_head(args.base)
    path = Path("claims.json")
    previous = json.loads(path.read_text()) if path.exists() else next(
        r for r in json.loads(Path("labor.json").read_text()) if r["title"] == "Weekly Unemployment Insurance Claims")
    bulletin = json.loads(args.bulletin.read_text())
    start = min(s["period"] for s in previous["series"])
    feeds = {}
    for code in SERIES:
        url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={code}&cosd={start}&coed={bulletin['released']}"
        with urlopen(url, timeout=40) as response:
            feeds[code] = {r["observation_date"]: int(r[code]) for r in csv.DictReader(io.TextIOWrapper(response))
                           if r[code] not in ("", ".")}
    candidate = build(previous, bulletin, feeds)
    check_head(args.base)
    with tempfile.NamedTemporaryFile("w", dir=".", delete=False) as out:
        json.dump(candidate, out, separators=(",", ":"), allow_nan=False)
        out.write("\n")
    Path(out.name).replace(path)
    print(candidate["snapshotId"])


if __name__ == "__main__":
    main()
