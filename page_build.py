"""Страница магазина: собирается из частей папки page/ в один файл site/index.html.

    python page_build.py            # собрать site/index.html из page/*
    python page_build.py --check    # только проверить, что site/index.html совпадает с частями (код 1 — нет)

Правим ТОЛЬКО файлы в page/ — site/index.html получается простым склеиванием по порядку имён, без преобразований:
строка «10-…» идёт раньше «20-…». Все скрипты 40–69 — одна общая функция (одна область видимости), поэтому имена
функций не должны повторяться и между файлами (проверяет tests/test_index_page.py).

compact() — лёгкая версия для публикации (deploy.py): без комментариев и лишних пробелов, на треть меньше, и посетитель
не видит наших рабочих пометок. Имена и код не меняются. Нужны rjsmin и rcssmin; нет их — страница публикуется как есть.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PARTS = ROOT / "page"
OUT = ROOT / "site" / "index.html"

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


def assemble() -> str:
    parts = sorted(p for p in PARTS.iterdir() if p.suffix in (".html", ".css", ".js"))
    if not parts:
        raise SystemExit("В папке page/ нет частей страницы")
    return "".join(p.read_text(encoding="utf-8") for p in parts)


_BLOCK = re.compile(r"(<script>|<style>)(.*?)(</script>|</style>)", re.S)


def compact(page: str) -> str:
    try:
        import rcssmin
        import rjsmin
    except ImportError:
        print("  (нет rjsmin/rcssmin — страница публикуется несжатой: pip install rjsmin rcssmin)")
        return page
    out, at = [], 0

    def html(s: str) -> str:
        return re.sub(r"\n\s*\n+", "\n", re.sub(r"<!--.*?-->", "", s, flags=re.S))

    for m in _BLOCK.finditer(page):
        fn = rjsmin.jsmin if m[1] == "<script>" else rcssmin.cssmin
        out += [html(page[at:m.start()]), m[1], fn(m[2]), m[3]]
        at = m.end()
    return "".join(out) + html(page[at:])


def main(argv: list[str]) -> int:
    text = assemble()
    same = OUT.is_file() and OUT.read_text(encoding="utf-8") == text
    if "--check" in argv:
        print("site/index.html совпадает с page/" if same else "site/index.html отличается от page/: python page_build.py")
        return 0 if same else 1
    if not same:
        OUT.write_text(text, encoding="utf-8", newline="\n")
    print(f"site/index.html: {'без изменений' if same else 'собран'}, {len(text.encode('utf-8')) // 1024} КБ")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
