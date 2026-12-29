"""Optional offline comparison against Python 3.9+ zoneinfo with local IANA data."""

import json
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo


ZONES = (
    "America/New_York", "Europe/London", "Australia/Lord_Howe",
    "Asia/Kathmandu", "Asia/Kolkata", "Pacific/Kiritimati", "Pacific/Honolulu",
    "Pacific/Apia", "Pacific/Chatham",
)


def instants(zone, wall):
    # A nonexistent clock reading fails both UTC round trips. For an
    # ordinary reading the two folds represent the same instant.
    result = set()
    for fold in (0, 1):
        utc = wall.replace(tzinfo=zone, fold=fold).astimezone(timezone.utc)
        if utc.astimezone(zone).replace(tzinfo=None) == wall:
            result.add(int(utc.timestamp()) * 1000)
    return sorted(result)


def samples():
    for year in (2000, 2011, 2024, 2026, 2050):
        for month in range(1, 13):
            yield datetime(year, month, 15, 9, 5)
    for date in ("2024-03-10", "2024-03-31", "2024-04-07", "2024-10-06",
                 "2024-10-27", "2024-11-03", "2011-12-30"):
        midnight = datetime.fromisoformat(date)
        for minute in range(0, 241, 15):
            yield midnight + timedelta(minutes=minute)
    yield datetime(2000, 1, 1)
    yield datetime(2050, 12, 31, 23, 59)


def cases():
    for name in ZONES:
        zone = ZoneInfo(name)
        for wall in samples():
            date, time = wall.strftime("%Y-%m-%d %H:%M").split()
            expected = instants(zone, wall)
            views = []
            for stamp in expected:
                local = datetime.fromtimestamp(stamp // 1000, zone)
                views.append(dict(date=date, time=time, day=wall.isoweekday(),
                                  offset=int(local.utcoffset().total_seconds() // 60)))
            yield [name, date, time, expected, views]


NODE_CHECK = """
const assert = require('node:assert/strict');
const { resolve, local } = require('./time.js');
const inputs = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
for (const [zone, date, time, expected, views] of inputs) {
  const context = [zone, date, time].join(' ');
  const actual = resolve(zone, date, time);
  assert.deepEqual(actual, expected, context);
  assert.deepEqual(actual.map(ms => local(zone, ms)), views, context);
}
"""


if __name__ == "__main__":
    rows = list(cases())
    subprocess.run(["node", "-e", NODE_CHECK], cwd=Path(__file__).resolve().parents[1],
                   input=json.dumps(rows), text=True, check=True)
    gaps = sum(not row[3] for row in rows)
    folds = sum(len(row[3]) == 2 for row in rows)
    print(f"Matched {len(rows)} wall times across {len(ZONES)} zones "
          f"({gaps} gaps, {folds} folds).")
