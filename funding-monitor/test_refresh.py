from datetime import date
import json
import unittest
import refresh

class SnapshotTests(unittest.TestCase):
    def test_zeros_missing_future_and_scale(self):
        raw='observation_date,TEST\n2026-12-01,0\n2026-12-02,\n2026-12-03,2.5\n2026-12-07,3\n'
        self.assertEqual(refresh.parse_csv(raw,'TEST',10,date(2026,12,6)),{'2026-12-01':0.0,'2026-12-03':.25})
    def test_bad_response(self):
        with self.assertRaises(ValueError):
            refresh.parse_csv('<h1>not CSV</h1>','TEST',1,date(2026,12,6))
    def test_snapshot_integrity(self):
        s=json.loads(refresh.OUT.read_text())['series']
        self.assertEqual(set(s),set(refresh.SERIES))
        for d in s.values():
            dates=[row[0] for row in d['observations']]
            self.assertEqual(dates,sorted(set(dates)))
        for k,v in {'SOFR':4.03,'EFFR':3.89,'IORB':3.90,'RPONTTLD':41.668,'RPONMBSD':33.451}.items():
            self.assertAlmostEqual(dict(s[k]['observations'])['2026-11-30'],v)
        self.assertAlmostEqual(dict(s['WTREGEN']['observations'])['2026-12-02'],.9627)

if __name__=='__main__':
    unittest.main()
