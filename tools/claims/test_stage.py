import copy
import json
from pathlib import Path
import unittest
from unittest.mock import patch
from check_scope import validate
from stage import SERIES, build, check_head


class ClaimsTest(unittest.TestCase):
    def setUp(self):
        self.b = json.loads(Path("tools/claims/release-2026-12-23.json").read_text())
        self.old = next(r for r in json.loads(Path("labor.json").read_text()) if "Claims" in r["title"])
        self.feeds = {}
        for code, row in zip(SERIES, self.old["series"]):
            values = dict(row["values"])
            dates = ["2026-12-19", "2026-12-12"] if code.startswith("IC") else ["2026-12-12", "2026-12-05"]
            values.update(zip(dates, self.b["observations"][code]))
            self.feeds[code] = values

    def test_exact_and_isolated(self):
        original = copy.deepcopy(self.old)
        result = build(self.old, self.b, self.feeds)
        self.assertEqual(self.old, original)
        for row, code in zip(result["series"], SERIES):
            self.assertEqual(row["values"][row["period"]], self.b["observations"][code][0])
        self.assertEqual(result["previouslyPublished"]["CCSA"], 1683000)

    def test_partial_same_number_wrong_week(self):
        del self.feeds["ICSA"]["2026-12-19"]
        with self.assertRaises(ValueError):
            build(self.old, self.b, self.feeds)

    def test_unrevised_average(self):
        self.feeds["CC4WSA"]["2026-12-05"] = 1683500
        with self.assertRaises(ValueError):
            build(self.old, self.b, self.feeds)

    def test_off_target_bytes(self):
        bulletin = "tools/claims/release-2026-12-23.json"
        allowed = ["claims.json", bulletin]
        validate("base", "base", allowed, bulletin)
        for other in ["labor.json", "prices.json", "output.json", "funding-monitor/funding-data.json"]:
            with self.assertRaises(ValueError):
                validate("base", "base", allowed + [other], bulletin)

    @patch("stage.subprocess.check_output", side_effect=["base", "new refs/heads/gh-pages"])
    def test_stale_base(self, command):
        with self.assertRaises(ValueError):
            check_head("base")


if __name__ == "__main__":
    unittest.main()
