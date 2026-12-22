# -*- coding: utf-8 -*-
"""Замер скорости витрины в настоящем браузере (Playwright, Chromium). Ничего не меняет, только читает.

    python tools/perf_probe.py --base https://example.com/shop --profile mobile4g --runs 2 --out data/perf/live.json
    python tools/perf_probe.py --base http://127.0.0.1:8812 --profile desktop --scenes home,catalog,actions

Профили: desktop (без ограничений), mobile4g (телефон: процессор x4 медленнее, сеть 9 Мбит/с +60 мс),
mobile3g (процессор x4, сеть 1.6 Мбит/с +150 мс). Сцены:
  home     — холодный вход на главную: первая отрисовка, LCP, готовность витрины, весь каталог, байты по типам;
  catalog  — холодный вход сразу в каталог (#/catalog);
  product  — холодный вход по прямой ссылке на товар (--code, иначе берётся первый товар каталога);
  actions  — на загруженной странице: переход в каталог, фильтры, сортировка, поиск, окно товара, прокрутка.
Сайт должен поддерживать ?perf=1 (window.__YL.report). Числа — миллисекунды от начала навигации, если не сказано иное.
"""
import argparse, io, json, statistics, sys, time
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

if hasattr(sys.stdout, "buffer"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")

MOBILE_UA = ("Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) "
             "Chrome/126.0.0.0 Mobile Safari/537.36")
PROFILES = {
    "desktop": dict(viewport={"width": 1366, "height": 768}, dpr=1, mobile=False, cpu=1, net=None),
    "mobile4g": dict(viewport={"width": 390, "height": 844}, dpr=3, mobile=True, cpu=4,
                     net=dict(down=9e6 / 8, up=1.5e6 / 8, latency=60)),
    "mobile3g": dict(viewport={"width": 390, "height": 844}, dpr=3, mobile=True, cpu=4,
                     net=dict(down=1.6e6 / 8, up=750e3 / 8, latency=150)),
    "mobilecpu": dict(viewport={"width": 390, "height": 844}, dpr=3, mobile=True, cpu=4, net=None),
}

INIT = r"""
(() => {
  const P = window.__pp = { lt: [], lcp: 0, lcpEl: '', cls: 0, m: {}, frames: [] };
  try { new PerformanceObserver(l => l.getEntries().forEach(e => P.lt.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  try { new PerformanceObserver(l => l.getEntries().forEach(e => { P.lcp = Math.round(e.startTime); P.lcpEl = (e.element && (e.element.tagName + '.' + String(e.element.className).slice(0, 40))) || ''; P.lcpUrl = (e.url || '').slice(0, 120); P.lcpSize = e.size; })).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
  try { new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) P.cls += e.value; })).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
  const stamp = (k) => { if (P.m[k] == null) P.m[k] = Math.round(performance.now()); };
  const okImg = (i) => i && i.complete && i.naturalWidth > 0;
  const iv = setInterval(() => {
    const d = document;
    if (!d.body) return;
    if (!d.body.classList.contains('loading')) stamp('ready');
    if (d.documentElement.classList.contains('revealed')) stamp('revealed');
    const pl = d.getElementById('pl');
    if (pl && (pl.hidden || getComputedStyle(pl).display === 'none')) stamp('introGone');
    if (d.querySelector('#grid .card')) stamp('gridCard');
    if (d.querySelector('.mcard, .rail .card')) stamp('railCard');
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; };
    const imgs = Array.from(d.querySelectorAll('.media img.ph, .fr img, .gt-media img, .mcard img')).filter(vis);
    if (imgs.some(okImg)) stamp('firstPhoto');
    if (imgs.length >= 2 && imgs.filter(okImg).length >= Math.min(imgs.length, 4)) stamp('fourPhotos');
    const pv = d.getElementById('pv');
    if (pv && !pv.hidden) { stamp('pvOpen'); if (okImg(pv.querySelector('.pv-track img, .pv-gallery img'))) stamp('pvPhoto'); }
    if (window.__YL && window.__YL.report) { stamp('report'); }
  }, 40);
  window.__ppMeasure = (act, cond, limit) => new Promise((res) => {
    const lt0 = P.lt.length, t = performance.now();
    let frames = 0, worst = 0, last = t;
    try { act(); } catch (e) { res({ err: String(e) }); return; }
    const tick = () => {
      const n = performance.now(); frames++; worst = Math.max(worst, n - last); last = n;
      let ok = false; try { ok = cond(); } catch (e) {}
      if (ok) requestAnimationFrame(() => requestAnimationFrame(() => res({ ms: Math.round(performance.now() - t), frames, worstFrame: Math.round(worst), lt: P.lt.slice(lt0).map(x => x[1]) })));
      else if (n - t > (limit || 15000)) res({ ms: Math.round(n - t), timeout: true, lt: P.lt.slice(lt0).map(x => x[1]) });
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  window.__ppSig = () => { const g = document.getElementById('grid'); const c = g ? Array.from(g.querySelectorAll('.card')).slice(0, 6).map(x => x.dataset.i || '').join(',') : '';
    const t = (id) => { const e = document.getElementById(id); return e ? e.textContent : ''; };
    return t('metaLine') + '|' + t('resultCount') + '|' + c + '|' + (g ? g.getAttribute('aria-busy') : ''); };
})();
"""


def kind_of(url, rtype):
    path = urlsplit(url).path
    if "/data/i/" in path: return "catalog-index"
    if "/data/d/" in path: return "catalog-detail"
    if path.endswith("manifest.json"): return "manifest"
    if rtype == "document": return "html"
    if rtype == "image": return "image"
    if rtype == "font" or "fonts.g" in url: return "font"
    if rtype in ("script", "stylesheet"): return rtype
    return rtype or "other"


class Net:
    def __init__(self, page, t0):
        self.rows, self.t0 = [], t0
        page.on("requestfinished", self._fin)
        page.on("requestfailed", lambda r: self.rows.append(dict(url=r.url, kind="FAILED", bytes=0, t=round((time.time() - self.t0) * 1000))))

    def _fin(self, r):
        size = 0
        try:
            s = r.sizes(); size = int(s.get("responseBodySize") or 0) + int(s.get("responseHeadersSize") or 0)
        except Exception:
            pass
        self.rows.append(dict(url=r.url, kind=kind_of(r.url, r.resource_type), bytes=size, t=round((time.time() - self.t0) * 1000)))

    def summary(self, until_ms=None):
        by_kind, by_host, n = {}, {}, 0
        for x in self.rows:
            if until_ms is not None and x["t"] > until_ms: continue
            n += 1
            k = by_kind.setdefault(x["kind"], [0, 0]); k[0] += 1; k[1] += x["bytes"]
            h = by_host.setdefault(urlsplit(x["url"]).netloc, [0, 0]); h[0] += 1; h[1] += x["bytes"]
        return dict(requests=n, bytes=sum(v[1] for v in by_kind.values()),
                    by_kind={k: dict(n=v[0], kb=round(v[1] / 1024, 1)) for k, v in sorted(by_kind.items(), key=lambda kv: -kv[1][1])},
                    by_host={k: dict(n=v[0], kb=round(v[1] / 1024, 1)) for k, v in sorted(by_host.items(), key=lambda kv: -kv[1][1])})


def open_page(play, prof, mask_hosts=False):
    browser = play.chromium.launch()
    ctx = browser.new_context(viewport=prof["viewport"], device_scale_factor=prof["dpr"], is_mobile=prof["mobile"],
                              has_touch=prof["mobile"], user_agent=MOBILE_UA if prof["mobile"] else None, locale="ru-RU")
    page = ctx.new_page()
    cdp = ctx.new_cdp_session(page)
    if prof["cpu"] > 1:
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": prof["cpu"]})
    if prof["net"]:
        cdp.send("Network.enable")
        cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": prof["net"]["latency"],
                                                      "downloadThroughput": prof["net"]["down"], "uploadThroughput": prof["net"]["up"]})
    page.add_init_script(INIT)
    return browser, ctx, page


def wait_report(page, limit_s):
    t = time.time()
    while time.time() - t < limit_s:
        try:
            if page.evaluate("() => !!(window.__YL && window.__YL.report)"): return True
        except Exception:
            pass
        time.sleep(0.25)
    return False


def collect(page, net):
    js = """() => { const n = performance.getEntriesByType('navigation')[0] || {}; const pt = (k) => { const e = performance.getEntriesByName(k)[0]; return e ? Math.round(e.startTime) : null; };
      const P = window.__pp || {}; const R = (window.__YL && window.__YL.report) || null;
      const lt = P.lt || []; const tbt = lt.reduce((a, x) => a + Math.max(0, x[1] - 50), 0);
      return { ttfb: Math.round(n.responseStart || 0), htmlDone: Math.round(n.responseEnd || 0), dcl: Math.round(n.domContentLoadedEventEnd || 0), load: Math.round(n.loadEventEnd || 0),
        htmlTransferKB: Math.round((n.transferSize || 0) / 102.4) / 10, htmlDecodedKB: Math.round((n.decodedBodySize || 0) / 102.4) / 10,
        fp: pt('first-paint'), fcp: pt('first-contentful-paint'), lcp: P.lcp, lcpEl: P.lcpEl, lcpUrl: P.lcpUrl, cls: Math.round((P.cls || 0) * 1000) / 1000,
        marks: P.m, longTasks: lt.length, maxLongTask: lt.reduce((a, x) => Math.max(a, x[1]), 0), tbt: tbt,
        longTaskList: lt.filter(x => x[1] >= 80).slice(0, 40),
        heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e5) / 10 : null,
        dom: document.getElementsByTagName('*').length,
        report: R && { mode: R.mode, via: R.via, readyMs: R.readyMs, allMs: R.allMs, products: R.products, heapMB: R.heapMB, headDlMs: R.headDlMs && Math.round(R.headDlMs), headParseMs: R.headParseMs && Math.round(R.headParseMs),
          workerParseMaxMs: R.workerParseMaxMs && Math.round(R.workerParseMaxMs), indexBytes: R.indexBytes, shards: R.shards, steps: R.steps, maxGap: R.maxGap, maxLongTask: R.maxLongTask, idle: R.idle } }; }"""
    out = page.evaluate(js)
    ready = (out.get("marks") or {}).get("ready")
    out["net_all"] = net.summary()
    out["net_until_ready"] = net.summary(ready + 50) if ready else None
    return out


def cold(play, base, prof, route, limit_s, shot=None):
    browser, ctx, page = open_page(play, prof)
    t0 = time.time()
    net = Net(page, t0)
    errors = []
    page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)[:200]))
    page.goto(base.rstrip("/") + "/?perf=1" + route, wait_until="commit", timeout=120000)
    ok = wait_report(page, limit_s)
    out = collect(page, net)
    out["reportOk"], out["errors"] = ok, errors[:10]
    if shot:
        try: page.screenshot(path=shot)
        except Exception: pass
    return browser, page, out


ACTIONS = [
    ("to_catalog", "() => { location.hash = '#/catalog'; }", "() => !document.getElementById('viewCatalog').hidden && !!document.querySelector('#grid .card')"),
    ("filter_type", "() => { location.hash = '#/catalog?type=' + encodeURIComponent('обувь'); }", None),
    ("filter_gender", "() => { location.hash = '#/catalog?type=' + encodeURIComponent('обувь') + '&for=men'; }", None),
    ("sort_price", "() => { location.hash = '#/catalog?type=' + encodeURIComponent('обувь') + '&for=men&sort=asc'; }", None),
    ("clear_all", "() => { location.hash = '#/catalog'; }", None),
    ("search_word", "() => { location.hash = '#/catalog?q=' + encodeURIComponent('кроссовки'); }", None),
    ("search_brand_typo", "() => { location.hash = '#/catalog?q=' + encodeURIComponent('пьер карден рубашка'); }", None),
    ("sort_new", "() => { location.hash = '#/catalog?sort=new'; }", None),
    ("disc50", "() => { location.hash = '#/catalog?disc=50'; }", None),
    ("origin_tr", "() => { location.hash = '#/catalog?origin=tr'; }", None),
    ("to_home", "() => { location.hash = '#/'; }", "() => !document.getElementById('viewHome').hidden"),
    ("to_coll_tr", "() => { location.hash = '#/tr?for=men'; }", "() => !!document.querySelector('#viewColl .rub, #viewPage .rub, .coll-hero')"),
    ("back_catalog", "() => { location.hash = '#/catalog'; }", "() => !document.getElementById('viewCatalog').hidden && !!document.querySelector('#grid .card')"),
]


def actions(page):
    res = {}
    for name, act, cond in ACTIONS:
        if cond is None:
            js = "async () => { const s0 = window.__ppSig(); return await window.__ppMeasure(%s, () => { const s = window.__ppSig(); return s !== s0 && !/\\|true$/.test(s); }, 15000); }" % act
        else:
            js = "async () => await window.__ppMeasure(%s, %s, 15000)" % (act, cond)
        try:
            r = page.evaluate(js)
        except Exception as e:
            r = {"err": str(e)[:200]}
        r["meta"] = (page.evaluate("() => ((document.getElementById('resultCount') || {}).textContent || '') + ' / ' + ((document.getElementById('metaLine') || {}).textContent || '')") or "")[:80]
        res[name] = r
        page.wait_for_timeout(350)
    # окно товара: тап по первой карточке, затем фото
    try:
        r = page.evaluate("""async () => await window.__ppMeasure(() => { const c = document.querySelector('#grid .card .card-link'); c.click(); },
            () => { const pv = document.getElementById('pv'); return pv && !pv.hidden; }, 15000)""")
        t = time.time(); photo = None
        while time.time() - t < 15:
            if page.evaluate("() => { const i = document.querySelector('#pv .pv-track img, #pv .pv-gallery img'); return !!(i && i.complete && i.naturalWidth > 0); }"):
                photo = round((time.time() - t) * 1000); break
            time.sleep(0.05)
        r["photoAfterOpenMs"] = photo
        r["detailReady"] = page.evaluate("() => { const b = document.querySelector('#pv .pv-body, #pv'); return b ? b.textContent.length : 0; }")
        res["open_product"] = r
        page.wait_for_timeout(600)
        res["close_product"] = page.evaluate("async () => await window.__ppMeasure(() => history.back(), () => document.getElementById('pv').hidden, 8000)")
    except Exception as e:
        res["open_product"] = {"err": str(e)[:200]}
    # прокрутка каталога: 12 экранов, худший кадр и длинные задачи
    try:
        res["scroll"] = page.evaluate("""async () => { const P = window.__pp, lt0 = P.lt.length; let worst = 0, n = 0, slow = 0, last = performance.now(); const t = last; const h = innerHeight;
          for (let i = 0; i < 48; i++) { window.scrollBy(0, h / 4); await new Promise(r => requestAnimationFrame(r)); const now = performance.now(), d = now - last; last = now; n++; worst = Math.max(worst, d); if (d > 34) slow++; await new Promise(r => setTimeout(r, 30)); }
          return { ms: Math.round(performance.now() - t), frames: n, slowFrames: slow, worstFrame: Math.round(worst), lt: P.lt.slice(lt0).map(x => x[1]), cards: document.querySelectorAll('#grid .card').length, dom: document.getElementsByTagName('*').length }; }""")
    except Exception as e:
        res["scroll"] = {"err": str(e)[:200]}
    return res


def med(xs):
    xs = [x for x in xs if isinstance(x, (int, float))]
    return round(statistics.median(xs), 1) if xs else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--profile", default="desktop", choices=sorted(PROFILES))
    ap.add_argument("--scenes", default="home,catalog,actions")
    ap.add_argument("--runs", type=int, default=1)
    ap.add_argument("--code", default="")
    ap.add_argument("--limit", type=int, default=120, help="сколько секунд ждать полной загрузки каталога")
    ap.add_argument("--out", default="")
    ap.add_argument("--shots", default="", help="папка для скриншотов после загрузки")
    A = ap.parse_args()
    prof, scenes, out = PROFILES[A.profile], A.scenes.split(","), {"base": A.base, "profile": A.profile, "at": time.strftime("%Y-%m-%d %H:%M:%S"), "runs": []}
    with sync_playwright() as play:
        for i in range(A.runs):
            run = {}
            for sc in scenes:
                route = {"home": "", "catalog": "#/catalog", "product": "#/?p=" + A.code, "actions": ""}[sc]
                if sc == "product" and not A.code:
                    continue
                shot = str(Path(A.shots) / ("%s_%s_%d.png" % (A.profile, sc, i))) if A.shots else None
                browser, page, r = cold(play, A.base, prof, route, A.limit, shot)
                if sc == "actions":
                    r = {"load": {"readyMs": (r.get("report") or {}).get("readyMs"), "allMs": (r.get("report") or {}).get("allMs")}, "actions": actions(page) if r["reportOk"] else {"err": "каталог не загрузился"}}
                run[sc] = r
                browser.close()
                m = r.get("marks") or {}
                print("[%s #%d %s] fcp=%s lcp=%s ready=%s firstPhoto=%s all=%s tbt=%s" % (A.profile, i, sc, r.get("fcp"), r.get("lcp"), m.get("ready"), m.get("firstPhoto"),
                                                                                         (r.get("report") or {}).get("allMs"), r.get("tbt")), flush=True)
            out["runs"].append(run)
    keys = ["ttfb", "fcp", "lcp", "tbt", "maxLongTask", "heapMB", "cls"]
    agg = {}
    for sc in scenes:
        rows = [r[sc] for r in out["runs"] if sc in r and "marks" in r[sc]]
        if not rows: continue
        a = {k: med([x.get(k) for x in rows]) for k in keys}
        for mk in ("ready", "revealed", "introGone", "railCard", "gridCard", "firstPhoto", "fourPhotos", "pvOpen", "pvPhoto"):
            a["m_" + mk] = med([(x.get("marks") or {}).get(mk) for x in rows])
        a["allMs"] = med([(x.get("report") or {}).get("allMs") for x in rows])
        a["kb_until_ready"] = med([round(x["net_until_ready"]["bytes"] / 1024) for x in rows if x.get("net_until_ready")])
        a["kb_all"] = med([round(x["net_all"]["bytes"] / 1024) for x in rows])
        a["req_all"] = med([x["net_all"]["requests"] for x in rows])
        agg[sc] = a
    acts = [r["actions"]["actions"] for r in out["runs"] if "actions" in r and isinstance(r["actions"].get("actions"), dict)]
    if acts:
        agg["actions"] = {k: {"ms": med([a.get(k, {}).get("ms") for a in acts]), "maxLT": max([max(a.get(k, {}).get("lt") or [0]) for a in acts])} for k in acts[0]}
    out["median"] = agg
    text = json.dumps(out, ensure_ascii=False, indent=1)
    if A.out:
        Path(A.out).parent.mkdir(parents=True, exist_ok=True)
        Path(A.out).write_text(text, encoding="utf-8")
    print(json.dumps(agg, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
