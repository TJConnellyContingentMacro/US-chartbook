#!/usr/bin/env python3
"""Fetch public official releases via FRED; no API key or external packages."""
import argparse
import concurrent.futures
import csv
from datetime import datetime, timedelta
import io
import json
import math
from pathlib import Path
import sys
import subprocess
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

SERIES = {
    'SOFR': ('SOFR', '%', 1, 'Business daily, next morning'),
    'EFFR': ('EFFR', '%', 1, 'Business daily, next morning'),
    'TGCRRATE': ('TGCR', '%', 1, 'Business daily, next morning'),
    'IORB': ('IORB', '%', 1, 'Daily policy rate'),
    'RPONTTLD': ('Standing repo awards', '$bn', 1, 'Business daily, operation date'),
    'RPONMBSD': ('Standing repo: MBS category', '$bn', 1, 'Business daily, operation date'),
    'RRPONTSYD': ('Overnight reverse repo', '$bn', 1, 'Business daily, operation date'),
    'WRESBAL': ('Reserve balances', '$tn', 1e6, 'H.4.1 weekly average'),
    'WTREGEN': ('Treasury General Account', '$tn', 1e6, 'H.4.1 weekly average'),
    'TLAACBW027SBOG': ('Commercial bank assets', '$tn', 1000, 'H.8 weekly, seasonally adjusted'),
    'GDP': ('Nominal GDP', '$tn SAAR', 1000, 'Quarterly, annualized'),
}
TZ = ZoneInfo('America/New_York')
ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'funding-data.json'

def parse_csv(raw, sid, scale, today):
    fields = csv.DictReader(io.StringIO(raw))
    if not fields.fieldnames or sid not in fields.fieldnames:
        raise ValueError('unexpected CSV header')
    date_header = fields.fieldnames[0]
    out = {}
    for row in fields:
        date = row[date_header]
        dt = datetime.strptime(date, '%Y-%m-%d').date()
        if dt > today or dt < today-timedelta(days=400):
            continue
        val = row[sid]
        if val not in ('', '.', None):
            num = float(val) / scale
            if not math.isfinite(num):
                raise ValueError('non-finite observation')
            out[date] = round(num, 9)
    if not out:
        raise ValueError('no numeric observations')
    return out

def fetch(sid, scale, today):
    # Quarterly GDP: 400 days also guarantees a usable latest quarterly value.
    qs = urlencode({'id':sid})
    raw = subprocess.check_output(['curl', '--fail', '--silent', '--show-error', '--location', '--max-time', '20', f'https://fred.stlouisfed.org/graph/fredgraph.csv?{qs}'], timeout=25).decode('utf-8-sig')
    return parse_csv(raw, sid, scale, today)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--as-of', help='Upper observation-date bound (YYYY-MM-DD); defaults to East Coast today')
    args=parser.parse_args()
    now = datetime.now(TZ)
    today = datetime.strptime(args.as_of,'%Y-%m-%d').date() if args.as_of else now.date()
    old = json.loads(OUT.read_text()) if OUT.exists() else {}
    output = {'generated_at':now.isoformat(timespec='seconds'), 'series':{}}
    failures = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        jobs = {sid:pool.submit(fetch, sid, scale, today) for sid, (_, _, scale, _) in SERIES.items()}
        for sid, (name, unit, scale, cadence) in SERIES.items():
            previous = old.get('series', {}).get(sid, {})
            data = {d:v for d,v in previous.get('observations',[]) if d <= today.isoformat() and d >= (today-timedelta(days=400)).isoformat()}
            status = 'ok'
            try:
                fresh = jobs[sid].result()
                if data and max(fresh) < max(data):
                    raise ValueError('source returned older data')
                data.update(fresh)
            except Exception as exc:
                status = 'retained' if data else 'unavailable'
                failures.append(sid)
                print(f'{sid}: {exc}', file=sys.stderr)
            output['series'][sid] = {'name':name,'unit':unit,'cadence':cadence,'status':status,
                'source':f'https://fred.stlouisfed.org/series/{sid}','observations':sorted(data.items())}
    # Don't overwrite an earlier working snapshot when every endpoint failed.
    if len(failures)==len(SERIES):
        print('All endpoints failed; existing snapshot left intact.', file=sys.stderr)
        return 1
    tmp = OUT.with_suffix('.tmp')
    tmp.write_text(json.dumps(output, separators=(',',':'))+'\n')
    tmp.replace(OUT)
    print(f'{len(SERIES)-len(failures)}/{len(SERIES)} series refreshed: {OUT}')
    return 0

if __name__=='__main__':
    sys.exit(main())
