"""site/index.html: то, что ломает витрину молча. Две функции с одним именем в одной области — вторая затирает первую
(так с 06.10 по 22.12.2026 не работал поиск). Полную проверку в браузере делает tools/site_check.py."""
from __future__ import annotations

import re
import sys
import unittest
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
PAGE = Path(__file__).resolve().parent.parent / "site" / "index.html"


def tags(page: str) -> list:
    """Все теги страницы с атрибутами по порядку (содержимое script/style парсер не разбирает)."""
    found = []

    class P(HTMLParser):
        def handle_starttag(self, tag, attrs):
            found.append((tag, attrs))

    P(convert_charrefs=True).feed(page)
    return found


class IndexPageTest(unittest.TestCase):
    def test_no_duplicate_functions(self):
        for script in re.findall(r"<script>(.*?)</script>", PAGE.read_text(encoding="utf-8"), re.S):
            names = Counter(re.findall(r"^  function (\w+)\(", script, re.M))
            self.assertEqual({n: c for n, c in names.items() if c > 1}, {})

    def test_page_is_built_from_parts(self):
        import page_build
        self.assertEqual(page_build.assemble(), PAGE.read_text(encoding="utf-8"),
                         "site/index.html не совпадает с page/ — запустите python page_build.py")

    def test_compact_page(self):
        import page_build
        page = PAGE.read_text(encoding="utf-8")
        small = page_build.compact(page)
        if small == page:
            self.skipTest("нет rjsmin/rcssmin")
        self.assertLess(len(small), len(page) * 0.75)
        self.assertNotRegex(small, r"<!--|/\*(?!!)")                    # рабочие пометки покупателю не видны
        self.assertEqual(tags(small), tags(page))                        # разметка та же, тег в тег

    def test_no_source_names_for_customers(self):
        text = PAGE.read_text(encoding="utf-8").lower()
        self.assertEqual([w for w in ("yoox", "trendyol", "akinon", "dsmcdn", "eobuwie", "escarpe", "возврат", "cost_uzs") if w in text], [])

    def test_deploy_puts_announcement_into_page(self):
        import deploy
        page = PAGE.read_text(encoding="utf-8")
        self.assertEqual(page.count(deploy.ANNOUNCE), 1)
        done = deploy.inject_announce(page, PAGE.parent)
        self.assertNotIn(deploy.ANNOUNCE, done)

    def test_fonts_are_own_and_published(self):
        import deploy
        page = PAGE.read_text(encoding="utf-8")
        files = set(re.findall(r"fonts/[\w-]+\.woff2", page))
        self.assertEqual({f for f in files if not (PAGE.parent / f).is_file()}, set())
        self.assertGreaterEqual(len(files), 8)
        self.assertIn("fonts", deploy.PUBLIC_DIRS)
        self.assertNotIn("fonts.googleapis.com", page)


if __name__ == "__main__":
    unittest.main()
