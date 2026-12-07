"""Review of 10 trajectories for the expert: observed data only, no stages, classes or latent quantities."""
from __future__ import annotations

import base64
import io
import json
from datetime import datetime
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402

from .output import stream_records  # noqa: E402


def _t(s):
    return datetime.strptime(s, "%Y-%m-%dT%H:%M:%S.%fZ")


def plot(H):
    recs = stream_records(H)
    pt = recs[0]
    adm, dis = _t(pt["admittedAt"]), _t(pt["dischargedAt"])
    scr = sorted([r for r in recs if r["model"] == "Model Creatinine" and r["setting"] == "inpatient"],
                 key=lambda r: r["observedAt"])
    out = [r for r in recs if r["model"] == "Model Creatinine" and r["setting"] == "outpatient"]
    uo = [r for r in recs if r["model"] == "Model UrineOutput"]
    wt = [r for r in recs if r["model"] == "Model Weight"]
    fig, (a1, a2) = plt.subplots(2, 1, figsize=(11, 6.2), sharex=True, gridspec_kw=dict(height_ratios=[3, 2]))
    for r in scr:
        o, v = _t(r["observedAt"]), _t(r["availableAt"])
        a1.plot([o, v], [r["value"]] * 2, color="#9aa7b8", lw=1.2, zorder=1)
        a1.plot([v], [r["value"]], marker="|", color="#5b6b80", ms=9, zorder=2)
    a1.plot([_t(r["observedAt"]) for r in scr], [r["value"] for r in scr], "o-", color="#2a6fdb", ms=4.5, lw=1,
            zorder=3, label="креатинин (момент забора)")
    a1.plot([], [], color="#9aa7b8", label="забор → доступность результата")
    for r in recs:
        if r["model"] in ("Model RRT", "Model Nephrotoxic") and "startedAt" in r:
            end = next((_t(x["endedAt"]) for x in recs if x.get("id") == r["id"] and "endedAt" in x), dis)
            col = "#d9534f" if r["model"] == "Model RRT" else "#f0ad4e"
            lab = "ЗПТ" if r["model"] == "Model RRT" else f"нефротоксичный: {r['drug']}"
            for ax in (a1, a2):
                ax.axvspan(_t(r["startedAt"]), end, color=col, alpha=0.12, lw=0)
            if lab not in [t.get_label() for t in a1.lines]:
                a1.plot([], [], color=col, alpha=0.4, lw=8, label=lab)
    if H.icu:
        from datetime import timedelta
        a0 = adm.replace(tzinfo=None)
        i0, i1 = a0 + timedelta(hours=H.icu[0]), a0 + timedelta(hours=H.icu[1])
        for ax in (a1, a2):
            ax.axvspan(i0, i1, color="#5bc0de", alpha=0.10, lw=0)
            ax.axvline(i0, color="#31708f", lw=0.8, ls=":")
            ax.axvline(i1, color="#31708f", lw=0.8, ls=":")
        a1.plot([], [], color="#5bc0de", alpha=0.35, lw=8, label="ОРИТ")
    a1.axvline(adm, color="k", lw=0.8, ls="--")
    a1.axvline(dis, color="k", lw=0.8, ls="--")
    a1.set_ylabel("креатинин, мг/дл")
    a1.set_ylim(bottom=0)
    a1.grid(alpha=0.3)
    a1.legend(loc="upper right", fontsize=8)
    if uo:
        a2.bar([_t(r["observedAt"]) for r in uo], [r["value"] for r in uo], width=1 / 24 * 0.9, align="edge",
               color="#4aa564")
        a2.set_ylabel("диурез, мл/ч")
    else:
        a2.text(0.5, 0.5, "почасового диуреза нет (вне ОРИТ)", transform=a2.transAxes, ha="center", color="#777")
    a2.axvline(adm, color="k", lw=0.8, ls="--")
    a2.axvline(dis, color="k", lw=0.8, ls="--")
    a2.grid(alpha=0.3)
    span = (dis - adm).days + 1
    a2.xaxis.set_major_locator(mdates.DayLocator(interval=1 if span <= 16 else 2))
    a2.xaxis.set_major_formatter(mdates.DateFormatter("%m-%d"))
    a1.set_xlim(adm.replace(hour=0, minute=0), dis)
    wtxt = ", ".join(f"{w['value']} кг" for w in wt) or "неизвестна"
    otxt = "; ".join(f"{r['observedAt'][:10]}: {r['value']}" for r in out) or "нет"
    fig.suptitle(f"{H.pid} · поступление {pt['admittedAt'][:16]} · выписка {pt['dischargedAt'][:16]}", fontsize=11)
    a2.set_xlabel(f"масса: {wtxt} · амбулаторный креатинин: {otxt}", fontsize=8.5)
    fig.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=110)
    plt.close(fig)
    return buf.getvalue()


def write_review(hosps, review_dir: Path, truth_dir: Path):
    review_dir.mkdir(parents=True, exist_ok=True)
    train = [h for h in hosps if h.split == "train"]
    picks = []
    for cls in [f"S{i}" for i in range(1, 11)]:
        picks.append(next(h for h in train if h.cls == cls))
    picks.sort(key=lambda h: h.pid)
    parts = []
    for H in picks:
        png = plot(H)
        (review_dir / f"{H.pid}.png").write_bytes(png)
        parts.append(f'<section><img alt="{H.pid}" src="data:image/png;base64,{base64.b64encode(png).decode()}">'
                     f"</section>")
    html = ("<!doctype html><html lang=ru><meta charset=utf-8><title>Синтетические траектории</title>"
            "<style>body{font-family:system-ui,sans-serif;max-width:1240px;margin:24px auto;padding:0 16px;"
            "background:#fff;color:#222}img{width:100%;height:auto;border:1px solid #ddd;margin:12px 0}</style>"
            "<h1>10 синтетических траекторий</h1><p>Для оценки правдоподобия. Сверху — креатинин по моменту "
            "забора; серый отрезок ведёт к моменту доступности результата. Снизу — почасовой диурез (только "
            "в ОРИТ; пропущенный час — без столбца). Пунктир — поступление и выписка; голубая полоса — ОРИТ. "
            "Красные полосы — сеансы ЗПТ, оранжевые — нефротоксичные препараты. Стадии не показаны.</p>" + "".join(parts) + "</html>")
    (review_dir / "index.html").write_text(html, encoding="utf-8")
    with open(truth_dir / "review_map.json", "w") as f:
        json.dump({h.pid: h.cls for h in picks}, f, indent=1)
    return [h.pid for h in picks]
