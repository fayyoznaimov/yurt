"""Страховка публикации (guard.py): старение YOOX не морозит сайт, обвал магазина — морозит, но не навсегда."""
from __future__ import annotations

import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import guard  # noqa: E402

T0 = datetime(2026, 12, 22, 9, tzinfo=timezone.utc)


def counts(**src) -> dict:
    """a=5000 или yoox=(показано, собрано)."""
    s = {k: {"shown": v[0], "raw": v[1]} if isinstance(v, tuple) else {"shown": v, "raw": v} for k, v in src.items()}
    return {"total": sum(r["shown"] for r in s.values()), "sources": s}


class GuardTest(unittest.TestCase):
    def setUp(self):
        self.was = {"published": counts(pcardin_tr=7000, trendyol=8000, yoox=(30000, 42000))}

    def test_yoox_ageing_is_not_a_failure(self):
        """Тот самый случай 18.11.2026: YOOX устарел целиком, остальные магазины живы — публикуем."""
        ok, why, st = guard.decide(counts(pcardin_tr=6900, trendyol=7900, yoox=(0, 42000)), self.was, at=T0)
        self.assertTrue(ok, why)
        self.assertEqual(st["published"]["sources"]["yoox"]["shown"], 0)

    def test_lost_yoox_rows_hold(self):
        ok, why, _ = guard.decide(counts(pcardin_tr=7000, trendyol=8000, yoox=(9000, 10000)), self.was, at=T0)
        self.assertFalse(ok)
        self.assertIn("yoox", why)

    def test_shop_collapse_holds_then_heals(self):
        now, st = counts(pcardin_tr=7000, trendyol=200, yoox=(30000, 42000)), self.was
        seen = []
        for h in (0, 3, 6, 21, 25):
            ok, why, st = guard.decide(now, st, at=T0 + timedelta(hours=h))
            seen.append(ok)
        self.assertEqual(seen, [False, False, False, False, True])
        self.assertNotIn("hold", st)
        self.assertTrue(guard.decide(now, st, at=T0 + timedelta(hours=28))[0])

    def test_hold_needs_several_runs(self):
        now = counts(pcardin_tr=7000, trendyol=200, yoox=(30000, 42000))
        _, _, st = guard.decide(now, self.was, at=T0)
        self.assertFalse(guard.decide(now, st, at=T0 + timedelta(hours=30))[0])

    def test_recovery_clears_hold(self):
        bad = counts(pcardin_tr=7000, trendyol=200, yoox=(30000, 42000))
        _, _, st = guard.decide(bad, self.was, at=T0)
        ok, _, st = guard.decide(counts(pcardin_tr=7000, trendyol=8100, yoox=(30000, 42000)), st, at=T0)
        self.assertTrue(ok)
        self.assertNotIn("hold", st)

    def test_missing_source_and_tiny_catalog(self):
        self.assertFalse(guard.decide(counts(pcardin_tr=7000, yoox=(30000, 42000)), self.was, at=T0)[0])
        self.assertFalse(guard.decide(counts(pcardin_tr=900), {}, at=T0)[0])
        self.assertFalse(guard.decide({}, self.was, at=T0)[0])

    def test_first_run_and_accept(self):
        self.assertTrue(guard.decide(counts(pcardin_tr=7000), {}, at=T0)[0])
        self.assertTrue(guard.decide(counts(pcardin_tr=900), self.was, accept=True, at=T0)[0])


if __name__ == "__main__":
    unittest.main()
