"""Trendyol: формат листинга с 16.12.2026 (title / media / price.sanitizedPrice / pagination) и прежний — одинаковый итог;
пустой обход не затирает сохранённую выдачу. Сети нет, товары выдуманы."""
from __future__ import annotations

import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from sources import trendyol as ty  # noqa: E402
from sources.base import Query  # noqa: E402

IMG = "https://cdn.dsmcdn.com/mnresize/400/-/ty1/prod/x/1_org_zoom.jpg"
NEW_CARD = {"id": 11, "contentId": 11, "merchantId": 7, "brandId": 102, "category": {"id": 2949, "name": "Polo Yaka T-shirt"},
            "url": "/ramsey/lacivert-polo-p-11?merchantId=7", "title": {"name": "Lacivert Polo T-Shirt", "brand": "Ramsey", "officialSeller": True},
            "media": {"image": IMG, "images": [IMG]},
            "price": {"sanitizedPrice": {"finalPrice": {"value": 639.2}, "strikeThroughPrice": {"value": 799}},
                      "tyPlusPrice": {"finalPrice": {"value": 607.24}}}}
OLD_CARD = {"id": 11, "contentId": 11, "merchantId": 7, "brandId": 102, "category": {"id": 2949, "name": "Polo Yaka T-shirt"},
            "url": "/ramsey/lacivert-polo-p-11?merchantId=7", "name": "Lacivert Polo T-Shirt", "brand": "Ramsey", "hasOfficialSellerBadge": True,
            "images": [IMG], "singlePrice": {"salePriceNumeric": 639.2, "strikethroughPriceNumeric": 799}}
NEW = {"search": {"appliedSearchStrategy": "DEFAULT", "resolvedQuery": {"filters": [
           {"filterKey": "WebBrand", "values": ["185"]}, {"filterKey": "WebCategory", "values": ["75"]}, {"filterKey": "WebGender", "values": ["2"]}]}},
       "pagination": {"total": 1, "offsetParameters": "Product_1"}, "products": [NEW_CARD]}
OLD = {"total": 1, "offsetParameters": "Product_1", "appliedSearchStrategy": "DEFAULT", "products": [OLD_CARD],
       "canonicalFilters": {"brands": [{"key": "185"}], "categories": [{"key": "75"}], "genders": [{"key": "2"}]}}


class Resp:
    status_code, is_redirect, headers = 200, False, {}

    def __init__(self, data):
        self.text = "<html>" + ty.LISTING_KEY + json.dumps({"data": data}) + ";</html>"

    def raise_for_status(self):
        pass


def crawl(data, **so):
    """(товары, выдача в файле) после обхода одного бренда."""
    with tempfile.TemporaryDirectory() as tmp:
        lf = Path(tmp) / "l.json"
        lf.write_text(json.dumps(so.pop("prev", {})), encoding="utf-8")
        q = Query(brands=["Ramsey"], max_pages=138, source_opts={"brand_slugs": {"Ramsey": "ramsey-x-b185"}, "official_only": True, "_mode": "listing",
                                                                 "listing_file": str(lf), "pdp_cache_file": str(Path(tmp) / "c.json")})
        err = None
        with mock.patch.object(ty._Client, "get", lambda self, url: Resp(data)), contextlib.redirect_stdout(io.StringIO()):
            try:
                ty.fetch(q)
            except RuntimeError as e:
                err = str(e)
        return json.loads(lf.read_text(encoding="utf-8")).get("items") or {}, err


class TrendyolFormatTest(unittest.TestCase):
    def test_both_formats_same_result(self):
        new, e1 = crawl(NEW)
        old, e2 = crawl(OLD)
        self.assertEqual((e1, e2), (None, None))
        drop = lambda d: {k: v for k, v in d["11"].items() if k not in ("fetched_at", "_seen_at")}
        self.assertEqual(drop(new), drop(old))
        self.assertEqual((new["11"]["price_now"], new["11"]["price_old"], new["11"]["_official"]), (639.2, 799.0, True))
        self.assertIn("/mnresize/1200/1800/", new["11"]["images"][0])

    def test_filters_are_checked(self):
        d = ty._old_listing(NEW)
        self.assertTrue(ty._Crawl._matches(d, {"brand": "185", "cat": 75, "gender": 2}))
        self.assertFalse(ty._Crawl._matches(d, {"brand": "122"}))

    def test_unknown_format_keeps_previous_listing(self):
        prev = {"crawled_at": "2026-12-01T00:00:00Z", "complete": True, "brands": ["Ramsey"], "items": {"5": {"brand": "Ramsey"}}}
        for broken in ({"products": [], "pagination": {}}, {**NEW, "products": []}):
            items, err = crawl(broken, prev=dict(prev))
            self.assertEqual(list(items), ["5"])
            self.assertTrue(err)


if __name__ == "__main__":
    unittest.main()
