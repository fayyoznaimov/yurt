"""site/index.html: то, что ломает витрину молча. Две функции с одним именем в одной области — вторая затирает первую
(так с 06.10 по 22.12.2026 не работал поиск). Полную проверку в браузере делает tools/site_check.py."""
from __future__ import annotations

import re
import unittest
from collections import Counter
from pathlib import Path

PAGE = Path(__file__).resolve().parent.parent / "site" / "index.html"


class IndexPageTest(unittest.TestCase):
    def test_no_duplicate_functions(self):
        for script in re.findall(r"<script>(.*?)</script>", PAGE.read_text(encoding="utf-8"), re.S):
            names = Counter(re.findall(r"^  function (\w+)\(", script, re.M))
            self.assertEqual({n: c for n, c in names.items() if c > 1}, {})

    def test_no_source_names_for_customers(self):
        text = PAGE.read_text(encoding="utf-8").lower()
        self.assertEqual([w for w in ("yoox", "trendyol", "akinon", "dsmcdn", "eobuwie", "escarpe", "возврат", "cost_uzs") if w in text], [])


if __name__ == "__main__":
    unittest.main()
