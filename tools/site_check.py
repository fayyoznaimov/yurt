# -*- coding: utf-8 -*-
"""Проверка витрины в настоящем браузере перед публикацией: python tools/site_check.py

Открывает собранный site/ через tools/serve_test.py (фото — заглушки, к магазинам запросов нет) и проходит путь
покупателя на компьютере и телефоне: вход → каталог → поиск → фильтры → сортировка → окно товара → размер →
корзина. Любая ошибка JavaScript или пустая выдача — код 1, сайт не публикуется.
Коды: 0 — всё работает; 1 — сайт сломан; 2 — браузер не запустился (проверить нечем, публикацию это не держит).

Зачем: с 06.10 по 22.12.2026 на сайте не работал текстовый поиск (две функции с одним именем) — питоновские тесты
такого не видят. Нужен Playwright: pip install playwright && python -m playwright install chromium
"""
from __future__ import annotations

import argparse
import json
import re
import socket
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
PHONE_UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36"
VIEWS = {"компьютер": dict(viewport={"width": 1366, "height": 768}),
         "телефон": dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                         user_agent=PHONE_UA)}
SIG = """() => document.getElementById('resultCount').textContent + '|' +
  Array.from(document.querySelectorAll('#grid .card')).slice(0, 6).map(c => c.dataset.i).join()"""
# другие покупательские экраны: адрес → что должно появиться
PAGES = [("#/", "#viewHome .mcard"), ("#/it", ".mcard"), ("#/tr?for=women", ".mcard"), ("#/brands", "#viewPage a"), ("#/cart", "#viewPage")]


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def top_brand() -> tuple[str, int]:
    f = json.loads((ROOT / "site/data/manifest.json").read_text(encoding="utf-8"))["facets"]["brands"]
    b = max(f, key=lambda k: f[k][1])
    return b, f[b][1]


def walk(base: str, name: str) -> list[str]:
    from playwright.sync_api import sync_playwright
    bad: list[str] = []
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        page = br.new_page(**VIEWS[name])
        page.set_default_timeout(15000)
        page.on("pageerror", lambda e: bad.append(f"ошибка JavaScript: {str(e)[:200]}"))
        num = lambda: int(re.sub(r"\D", "", page.evaluate("() => document.getElementById('resultCount').textContent")) or 0)

        def go(route: str, what: str) -> int:
            was = page.evaluate(SIG)
            page.evaluate("r => { location.hash = r; }", route)
            try:
                page.wait_for_function("([s, w]) => { const f = " + SIG + "; return f() !== w; }", arg=["", was], timeout=6000)
            except Exception:
                bad.append(f"{what}: выдача не изменилась ({route})")
            return num()

        try:
            page.goto(base + "/?perf=1&reducedmotion=1#/catalog", wait_until="commit")
            page.wait_for_function("() => window.__YL && window.__YL.report", timeout=40000)
            total = num()
            if total < 1000:
                bad.append(f"в каталоге всего {total} товаров")
            brand, brand_n = top_brand()
            n = go("#/catalog?q=" + brand, f"поиск «{brand}»")
            if not brand_n * 0.8 <= n < total:
                bad.append(f"поиск «{brand}»: найдено {n}, а товаров бренда {brand_n}")
            for q in ("кроссовки", "рубашка белая", "кросовки 43"):
                n = go("#/catalog?q=" + q, f"поиск «{q}»")
                if not 0 < n < total:
                    bad.append(f"поиск «{q}»: найдено {n} из {total}")
            shoes = go("#/catalog?type=обувь", "фильтр «обувь»")
            men = go("#/catalog?type=обувь&for=men", "фильтр «мужское»")
            if not 0 < men < shoes < total:
                bad.append(f"фильтры: обувь {shoes}, мужская {men}, всего {total}")
            go("#/catalog?type=обувь&for=men&sort=asc", "сортировка «сначала дешевле»")
            prices = page.evaluate("() => Array.from(document.querySelectorAll('#grid .card .price')).slice(0, 12).map(e => +e.textContent.replace(/\\D/g, ''))")
            if not prices or prices != sorted(prices):
                bad.append(f"сортировка по цене не по порядку: {prices[:6]}")
            # поиск руками, как покупатель
            if name == "телефон":
                page.click("#searchToggle")
            box = "#mq" if name == "телефон" else "#hq"
            page.fill(box, "рубашка")
            page.press(box, "Enter")
            page.wait_for_function("() => /q=/.test(location.hash)")
            page.wait_for_timeout(700)
            if not 0 < num() < total:
                bad.append(f"поиск из строки: найдено {num()} из {total}")
            # товар → размер → корзина
            page.click("#grid .card .card-link")
            page.wait_for_selector("#pv:not([hidden]) [data-add]")
            page.wait_for_selector("#pv .pv-track img", state="attached")
            sz = page.query_selector("#pv .sz:not([disabled])")
            if sz:
                sz.click()
            page.click("#pv [data-add]")
            page.wait_for_function("() => (+document.getElementById('cartN').textContent || 0) >= 1")
            for route, sel in PAGES:
                page.goto(base + "/?reducedmotion=1&v=" + str(abs(hash(route)) % 999) + route, wait_until="commit")
                try:
                    page.wait_for_selector(sel, state="attached")
                except Exception:
                    bad.append(f"страница {route}: нет содержимого ({sel})")
            if "сум" not in page.inner_text("#viewPage"):
                bad.append("корзина: добавленный товар не виден")
        except Exception as e:
            bad.append(f"{type(e).__name__}: {str(e).splitlines()[0][:200]}")
        br.close()
    return [f"{name}: {b}" for b in dict.fromkeys(bad)]


def main() -> int:
    ap = argparse.ArgumentParser(description="Проверка витрины в браузере")
    ap.add_argument("--base", default="", help="готовый адрес вместо своего тестового сервера")
    ap.add_argument("--raw", action="store_true", help="проверять site/index.html как есть, а не сжатую версию для публикации")
    a = ap.parse_args()
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            pw.chromium.launch().close()
    except Exception as e:
        print(f"Браузер не запустился — сайт не проверен: {str(e).splitlines()[0][:200]}")
        return 2
    t0, srv, base = time.time(), None, a.base.rstrip("/")
    if not base:
        port, extra = free_port(), []
        if not a.raw:                      # проверяем ровно то, что увидит покупатель, — страницу после сжатия
            sys.path.insert(0, str(ROOT))
            import page_build
            tmp = Path(tempfile.gettempdir()) / f"site_check_{port}.html"
            tmp.write_text(page_build.compact((ROOT / "site/index.html").read_text(encoding="utf-8")), encoding="utf-8")
            extra = ["--page", str(tmp)]
        base = f"http://127.0.0.1:{port}"
        srv = subprocess.Popen([sys.executable, str(ROOT / "tools/serve_test.py"), "--port", str(port), "--placeholder", *extra],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(150):
            try:
                socket.create_connection(("127.0.0.1", port), timeout=0.3).close()
                break
            except OSError:
                time.sleep(0.1)
    try:
        with ThreadPoolExecutor(len(VIEWS)) as ex:
            bad = [b for r in ex.map(lambda n: walk(base, n), VIEWS) for b in r]
    finally:
        if srv:
            srv.terminate()
            Path(extra[1]).unlink(missing_ok=True) if extra else None
    for b in bad:
        print("  ✗ " + b)
    print(f"{'САЙТ СЛОМАН, проблем: %d' % len(bad) if bad else 'Сайт работает: поиск, фильтры, товар, корзина'} · {time.time() - t0:.0f} с")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
