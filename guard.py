"""Страховка перед публикацией: не сломался ли каталог (по каждому магазину отдельно).

    python guard.py                    # решение: код 0 — публиковать, 3 — подождать
    python guard.py --accept-drop      # принять любое падение (распродажа правда закончилась)

Зачем не «каталог уменьшился на 20% — стоп»: 18.11.2026 разом истёк срок у данных YOOX, такая проверка приняла это
за сбой и 34 дня не публиковала ничего, хотя турецкие магазины обновлялись исправно. Поэтому:
  * смотрим на каждый источник отдельно: подозрительно, если стало меньше DROP от прошлой публикации;
  * YOOX собирается вручную и просто стареет — для него сравниваем не показанное, а собранное: старение — не сбой,
    а потерянные строки (как 12.10.2026: 42 тыс. → 10 тыс.) — сбой;
  * держим публикацию не вечно: если падение не проходит HOLD_HOURS часов и HOLD_RUNS запусков подряд, это не сбой,
    а новая реальность — публикуем и сообщаем;
  * меньше MIN_TOTAL товаров всего — не публикуем никогда (только с --accept-drop).

Читает data/build_counts.json (пишет run.py), помнит прошлое в data/publish_guard.json (уходит в ветку data).
В GitHub Actions пишет в $GITHUB_OUTPUT строку publish=true|false.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
COUNTS, STATE = "build_counts.json", "publish_guard.json"
DROP = 0.65            # осталось меньше 65% от прошлой публикации
MIN_WAS = 100          # маленькие источники скачут — не смотрим
MIN_TOTAL = 3000
HOLD_HOURS, HOLD_RUNS = 24, 3
BY_RAW = ("yoox",)     # собирается вручную: сравниваем собранное, а не показанное

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")


def _load(p: Path) -> dict:
    try:
        d = json.loads(p.read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def _num(src: str, rec: dict | None) -> int:
    return int((rec or {}).get("raw" if src in BY_RAW else "shown") or 0)


def drops(was: dict, now: dict) -> dict[str, tuple[int, int]]:
    """{источник: (было, стало)} — где товаров стало подозрительно мало."""
    out = {}
    for src, rec in (was.get("sources") or {}).items():
        a, b = _num(src, rec), _num(src, (now.get("sources") or {}).get(src))
        if a >= MIN_WAS and b < a * DROP:
            out[src] = (a, b)
    return out


def decide(now: dict, state: dict, accept: bool = False, at: datetime | None = None) -> tuple[bool, str, dict]:
    """(публиковать?, почему, новое состояние)."""
    at = at or datetime.now(timezone.utc)
    stamp = at.strftime("%Y-%m-%dT%H:%M:%SZ")
    total = int(now.get("total") or 0)
    ok_state = {"published": {"at": stamp, "total": total, "sources": now.get("sources") or {}}}
    if accept:
        return True, f"падение принято вручную, товаров {total}", ok_state
    if total < MIN_TOTAL:
        return False, f"в каталоге всего {total} товаров (меньше {MIN_TOTAL}) — похоже на поломку сборки", state
    bad = drops(state.get("published") or {}, now)
    if not bad:
        return True, f"каталог в порядке, товаров {total}", ok_state
    text = ", ".join(f"{s}: {a} → {b}" for s, (a, b) in sorted(bad.items()))
    hold = state.get("hold") or {}
    if set(hold.get("sources") or []) != set(bad):       # другая беда — отсчёт заново
        hold = {"since": stamp, "runs": 0}
    runs = int(hold.get("runs") or 0) + 1
    since = datetime.fromisoformat(hold["since"].replace("Z", "+00:00"))
    hours = (at - since).total_seconds() / 3600
    if runs >= HOLD_RUNS and hours >= HOLD_HOURS:
        return True, f"падение держится {hours:.0f} ч ({text}) — это не сбой, публикую как есть", ok_state
    return (False, f"резкое падение ({text}) — жду до {HOLD_HOURS} ч, вдруг сбой источника; сайт пока прежний",
            {**state, "hold": {"since": hold["since"], "runs": runs, "sources": sorted(bad)}})


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Можно ли публиковать собранный каталог")
    ap.add_argument("--accept-drop", action="store_true", help="принять падение числа товаров")
    a = ap.parse_args(argv)
    now, state = _load(DATA / COUNTS), _load(DATA / STATE)
    ok, why, new = decide(now, state, a.accept_drop)
    (DATA / STATE).write_text(json.dumps(new, ensure_ascii=False, indent=1), encoding="utf-8")
    print(("Публикую: " if ok else "Не публикую: ") + why)
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"publish={'true' if ok else 'false'}\n")
        if not ok:
            print(f"::error title=Каталог не опубликован::{why}")
        elif state.get("hold"):
            print(f"::warning title=Каталог опубликован::{why}")
    if state.get("hold") and ok or not ok and not state.get("hold"):      # только о переменах, без повторов
        import notify
        notify.send(("Каталог снова публикуется. " if ok else "Каталог не опубликован. ") + why)
    return 0 if ok else 3


if __name__ == "__main__":
    sys.exit(main())
