"""Scenario, hidden trajectory and observations of one admission.

Internal time is minutes relative to admission A (integers), hours are float.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

import numpy as np

from . import params as P

EPOCH_START = datetime(2150, 1, 1, tzinfo=timezone.utc)
EPOCH_DAYS = (datetime(2190, 1, 1, tzinfo=timezone.utc) - EPOCH_START).days


def U(rng, lo_hi):
    return float(rng.uniform(lo_hi[0], lo_hi[1]))


@dataclass
class Episode:
    kind: str            # gfr | urine
    onset: float         # h from A
    t_drop: float
    t_plat: float
    tau: float
    m_min: float
    m_rec: float

    @property
    def nadir(self):
        return self.onset + self.t_drop

    @property
    def plateau_end(self):
        return self.nadir + self.t_plat

    @property
    def recovered(self):
        return self.plateau_end + self.tau * math.log(10)

    def profile(self, t_h: np.ndarray) -> np.ndarray:
        m = np.ones_like(t_h)
        a, b, c = self.onset, self.nadir, self.plateau_end
        d = (t_h >= a) & (t_h < b)
        m[d] = 1 - (1 - self.m_min) * (t_h[d] - a) / self.t_drop
        m[(t_h >= b) & (t_h < c)] = self.m_min
        r = t_h >= c
        m[r] = self.m_rec - (self.m_rec - self.m_min) * np.exp(-(t_h[r] - c) / self.tau)
        return m


@dataclass
class Hosp:
    cls: str
    rng_seed: int
    pid: str = ""
    split: str = ""
    admit: datetime = None
    sex: str = ""
    age: float = 0
    black: bool = False
    weight: float = 0
    s_base: float = 0
    g0: float = 1
    ckd: bool = False
    k: float = 0.17
    gen_ward: float = 1.0
    gen_icu: float = 1.0
    vol_icu: float = 1.0
    episodes: list = field(default_factory=list)
    gfr_dip_s10: Episode | None = None
    icu: tuple | None = None        # (start_h, end_h)
    icu_mode: str = ""
    discharge_h: float = 0
    rrt: tuple | None = None        # (start_h, end_h, clearance)
    rrt_sessions: list = field(default_factory=list)   # [(start_h, end_h)]
    trigger: dict | None = None     # triggering drug: drug, start_h, end_h
    cv: float = 0.03
    u0: float = 1.1
    weight_known: bool = True
    # latent grid
    grid_min: np.ndarray = None
    g: np.ndarray = None
    h: np.ndarray = None
    S: np.ndarray = None
    c: np.ndarray = None
    gen: np.ndarray = None
    vol: np.ndarray = None
    # observations (internal representation)
    scr: list = field(default_factory=list)   # dict(n, t, lag, value, eps, setting)
    uo: list = field(default_factory=list)    # dict(n, t, value)
    wt: list = field(default_factory=list)
    ntx: list = field(default_factory=list)   # dict(n, drug, start, end)
    rrt_obs: list = field(default_factory=list)  # dict(n, start, start_av, end, end_av)
    late_n: int | None = None

    def iso(self, minutes: float) -> str:
        t = self.admit + timedelta(minutes=int(round(minutes)))
        return t.strftime("%Y-%m-%dT%H:%M:%S.") + "000Z"

    @property
    def a0(self):
        """Minute of the day of admission."""
        return self.admit.hour * 60 + self.admit.minute

    def S_at(self, minutes):
        return np.interp(minutes, self.grid_min, self.S)

    def in_icu(self, h):
        return self.icu is not None and self.icu[0] <= h < self.icu[1]


# ---------- scenario ----------

def _ep(rng, kind, onset, drop, plat, tau, mmin, mrec):
    return Episode(kind, onset, U(rng, drop), U(rng, plat), U(rng, tau), mmin, mrec)


def _pick_trigger(H: Hosp, rng):
    """Triggering nephrotoxic drug: start U(0,24) h, injury after the drug delay."""
    drug = P.DRUGS[int(rng.integers(len(P.DRUGS)))]
    start = U(rng, (0, 24))
    lead = U(rng, P.DRUG_LEAD_H[drug])
    return dict(drug=drug, start_h=start, onset_h=start + lead)


def build_scenario(H: Hosp, rng):
    c = H.cls
    H.sex = "F" if rng.random() < P.P_FEMALE else "M"
    H.age = float(np.clip(rng.normal(P.AGE_MU, P.AGE_SD), P.AGE_MIN, P.AGE_MAX))
    H.black = bool(rng.random() < P.P_BLACK)
    mu, sd = P.WEIGHT[H.sex]
    H.weight = float(np.clip(rng.normal(mu, sd), P.WEIGHT_MIN, P.WEIGHT_MAX))
    H.s_base = float(P.SBASE_MEDIAN[H.sex] * math.exp(rng.normal(0, P.SBASE_SIGMA)))
    H.ckd = c == "S5" or (c in ("S2", "S3", "S6", "S8") and rng.random() < P.P_CKD_IN_AKI)
    H.g0 = U(rng, P.G0_CKD if H.ckd else P.G0_NORMAL)
    H.cv = U(rng, P.CV_RANGE_S9 if c == "S9" else P.CV_RANGE)
    H.u0 = float(P.U0_MEDIAN * math.exp(rng.normal(0, P.U0_SIGMA)))
    gfr_n = P.GFR_NORM_YOUNG - P.GFR_DECLINE_PER_YEAR * max(0.0, H.age - P.GFR_DECLINE_FROM)
    gfr_n *= (H.weight / 75.0) ** P.GFR_WEIGHT_EXP
    H.k = gfr_n * 0.06 / (P.TBW_FRACTION[H.sex] * H.weight)
    H.gen_ward = U(rng, P.GEN_WARD)
    H.gen_icu = U(rng, P.GEN_ICU)
    H.vol_icu = U(rng, P.VOL_ICU)
    day = int(rng.integers(0, EPOCH_DAYS))
    H.admit = EPOCH_START + timedelta(days=day, minutes=int(rng.integers(0, 24 * 60)))
    icu = bool(rng.random() < P.P_ICU[c])
    gen_eff = H.gen_icu if icu else H.gen_ward

    trig = None
    if c in P.TRIGGER_CLASSES and rng.random() < P.P_NEPHRO[c]:
        trig = _pick_trigger(H, rng)

    def onset(rng_range):
        return trig["onset_h"] if trig else U(rng, rng_range)

    eps = []
    if c == "S2":
        eps.append(_ep(rng, "gfr", onset((12, 72)), (4, 12), (12, 48), (12, 36),
                       U(rng, (0.50, 0.70)), U(rng, (0.92, 1.0))))
    elif c == "S3":
        eps.append(_ep(rng, "gfr", onset((6, 72)), (6, 24), (24, 96), (24, 72),
                       U(rng, (0.15, 0.45)), U(rng, (0.7, 1.0))))
    elif c == "S4":
        eps.append(_ep(rng, "gfr", -U(rng, (8, 48)), (4, 12), (6, 36), (24, 60),
                       U(rng, (0.2, 0.5)), U(rng, (0.8, 1.0))))
    elif c == "S6":
        e1 = _ep(rng, "gfr", onset((6, 48)), (4, 12), (6, 24), (12, 30),
                 U(rng, (0.35, 0.7)), U(rng, (0.92, 1.0)))
        e2 = _ep(rng, "gfr", e1.recovered + U(rng, (48, 120)), (4, 12), (6, 24), (12, 30),
                 U(rng, (0.25, 0.6)), U(rng, (0.92, 1.0)))
        eps += [e1, e2]
    elif c == "S7":
        eps.append(_ep(rng, "gfr", onset((6, 48)), (6, 24), (72, 240), (48, 120),
                       U(rng, (0.03, 0.12)), U(rng, (0.4, 0.9))))
    elif c == "S8":
        eps.append(_ep(rng, "gfr", onset((12, 72)), (4, 12), (12, 48), (24, 48),
                       U(rng, (0.3, 0.65)), U(rng, (0.85, 1.0))))
    elif c == "S9":
        dS = U(rng, (0.20, 0.40))
        lo, hi = 0.3, 1.0      # amplitude gen·f(m)·S_base/(g0·m) − gen·S_base/g0 = dS, f(m) = 1 − c·(1 − m)
        for _ in range(50):
            mid = (lo + hi) / 2
            amp = gen_eff * H.s_base / H.g0 * ((1 - P.GEN_SEVERITY * (1 - mid)) / mid - 1)
            lo, hi = (mid, hi) if amp > dS else (lo, mid)
        mmin = (lo + hi) / 2
        eps.append(_ep(rng, "gfr", U(rng, (12, 72)), (4, 12), (12, 36), (12, 36),
                       mmin, U(rng, (0.95, 1.0))))
    elif c == "S10":
        on = U(rng, (8, 72))
        eps.append(_ep(rng, "urine", on, (1, 4), (6, 30), (4, 12), U(rng, (0.10, 0.40)), 1.0))
        H.gfr_dip_s10 = Episode("gfr", on, U(rng, (2, 6)), U(rng, (2, 12)), U(rng, (6, 18)),
                                U(rng, (0.88, 0.97)), 1.0)
    H.episodes = eps

    # RRT: CRRT sessions with breaks (circuit change, filter clotting)
    if c == "S7":
        e = eps[0]
        s, end = e.nadir + U(rng, (24, 72)), e.plateau_end + U(rng, (12, 72))
        H.rrt = (s, end, U(rng, P.RRT_CLEARANCE))
        t = s
        while t < end:
            se = min(t + U(rng, P.RRT_SESSION_H), end)
            H.rrt_sessions.append((t, se))
            br = U(rng, P.RRT_LONG_BREAK_H) if rng.random() < P.P_RRT_LONG_BREAK else U(rng, P.RRT_BREAK_H)
            t = se + br
            if end - t < 6:
                break

    # discharge — in the daytime
    if not eps:
        dis = U(rng, (72, 240))
    else:
        dis = max(max(e.recovered for e in eps) + U(rng, (24, 96)), 72)
        if H.rrt:
            dis = max(dis, H.rrt_sessions[-1][1] + U(rng, (48, 120)))
    dis = min(dis, P.MAX_LOS_H)
    clock = (H.a0 / 60 + dis) % 24
    day_start = dis - clock
    lo, hi = P.DISCHARGE_CLOCK_H
    if clock < lo:
        dis = day_start + U(rng, (lo, hi))
    elif clock > hi:
        dis = day_start + 24 + U(rng, (lo, hi))
    H.discharge_h = round(dis * 60) / 60.0

    # ICU: directly at admission or transfer on deterioration
    if icu:
        inhosp = [e for e in eps if e.onset > 0]
        s = U(rng, (0, 6))
        H.icu_mode = "direct"
        if inhosp and rng.random() < P.P_ICU_TRANSFER:
            on = inhosp[0].onset
            s = max(s, on - (U(rng, (2, 24)) if c == "S10" else U(rng, (-6, 12))))
            H.icu_mode = "transfer"
        e_ = s + U(rng, (48, 144))
        gfr = [e for e in eps if e.kind == "gfr"]
        if gfr:
            e_ = max(e_, max(e.nadir for e in gfr) + 48)
        if H.rrt:
            e_ = max(e_, H.rrt_sessions[-1][1] + 24)
        if c == "S10":
            e_ = max(e_, eps[0].recovered + 24)
        e_ = min(e_, H.discharge_h - 24)
        H.icu = (s, max(e_, s + 12))
    H.weight_known = bool(rng.random() < (P.P_WEIGHT_KNOWN_S10 if c == "S10" else P.P_WEIGHT_KNOWN))

    if trig:
        on = trig["onset_h"]
        if trig["drug"] in P.SINGLE_DOSE:
            end = trig["start_h"] + 0.5
        else:
            end = on + U(rng, (24, 72))      # stopped after recognition
        H.trigger = dict(drug=trig["drug"], start_h=trig["start_h"], end_h=min(end, H.discharge_h))


# ---------- latent trajectory ----------

def _first_order(target, tau_in, tau_out, dt):
    """First-order smoothing of a step target; different τ for decrease and rise."""
    y = np.empty_like(target)
    y[0] = target[0]
    a_in, a_out = 1 - math.exp(-dt / tau_in), 1 - math.exp(-dt / tau_out)
    for i in range(1, len(target)):
        a = a_in if target[i] < y[i - 1] else a_out
        y[i] = y[i - 1] + (target[i] - y[i - 1]) * a
    return y


def simulate_latent(H: Hosp, rng):
    first = min([0.0] + [e.onset for e in H.episodes])
    t0_h = math.floor((first - P.PRE_SIM_H) * 60 / P.DT_MIN) * P.DT_MIN / 60
    n = int(math.ceil((H.discharge_h + 2 - t0_h) * 60 / P.DT_MIN)) + 1
    grid_min = np.round(t0_h * 60) + np.arange(n) * P.DT_MIN
    t_h = grid_min / 60.0
    dt = P.DT_MIN / 60

    m = np.ones(n)
    h = np.ones(n)
    for e in H.episodes:
        if e.kind == "gfr":
            m *= e.profile(t_h)
        else:
            h *= e.profile(t_h)
    if H.gfr_dip_s10:
        m *= H.gfr_dip_s10.profile(t_h)

    # biological variability: OU on log g
    phi = math.exp(-dt / P.BIO_TAU_H)
    z = rng.normal(0, 1, n) * P.BIO_SD * math.sqrt(1 - phi ** 2)
    x = np.empty(n)
    x[0] = rng.normal(0, P.BIO_SD)
    for i in range(1, n):
        x[i] = phi * x[i - 1] + z[i]
    g = H.g0 * m * np.exp(x)

    c = np.zeros(n)
    for s, e in H.rrt_sessions:
        c[(t_h >= s) & (t_h < e)] = H.rrt[2]

    # creatinine generation and volume of distribution in acute illness
    gen_t = np.ones(n)
    vol_t = np.ones(n)
    inh = (t_h >= 0) & (t_h <= H.discharge_h)
    gen_t[inh] = H.gen_ward
    if H.icu:
        icu = (t_h >= H.icu[0]) & (t_h < H.icu[1])
        gen_t[icu] = H.gen_icu
        vol_t[icu] = H.vol_icu
    gen = _first_order(gen_t, P.GEN_TAU_IN_H, P.GEN_TAU_OUT_H, dt) * (1 - P.GEN_SEVERITY * (1 - m))
    vol = _first_order(vol_t, P.GEN_TAU_OUT_H, P.GEN_TAU_IN_H, dt)   # fast rise, slow decay

    # dS/dt = (k / vol) · (gen · S_base − (g + c) · S)
    geff = g + c
    sss = gen * H.s_base / geff
    decay = np.exp(-H.k * geff / vol * dt)
    S = np.empty(n)
    S[0] = sss[0]
    for i in range(1, n):
        S[i] = sss[i - 1] + (S[i - 1] - sss[i - 1]) * decay[i - 1]
    H.grid_min, H.g, H.h, H.S, H.c, H.gen, H.vol = grid_min, g, h, S, c, gen, vol


# ---------- observations ----------

def _lag_min(rng):
    if rng.random() < P.P_LONG_LAG:
        lag = U(rng, P.LONG_LAG_H)
    else:
        lag = max(P.LAG_MIN_H, P.LAG_MEDIAN_H * math.exp(rng.normal(0, P.LAG_SIGMA)))
    return int(round(lag * 60))


def _scr_eps(H: Hosp, rng):
    eps = float(np.clip(rng.normal(0, H.cv), -P.EPS_CLIP * H.cv, P.EPS_CLIP * H.cv))
    if rng.random() < P.P_SCR_OUTLIER:   # single artefact outlier
        eps += U(rng, P.SCR_OUTLIER) * (1 if rng.random() < 0.5 else -1)
    return eps


def outpatient_values(H: Hosp, rng, k: int):
    """k outpatient values from the steady-state latent level before admission."""
    days = np.sort(rng.uniform(P.HIST_DAYS[0], P.HIST_DAYS[1], k))[::-1]
    out = []
    for d in days:
        t = -int(round(d * 24 * 60))
        # outpatient sampling — morning to afternoon
        t = t - ((H.a0 + t) % 1440) + int(round(U(rng, (7.5, 13)) * 60))
        if t > -P.HIST_DAYS[0] * 1440:
            t -= 1440
        g_hist = H.g0 * (1 + P.CKD_DRIFT_PER_YEAR * d / 365) if H.ckd else H.g0
        g_hist *= math.exp(rng.normal(0, P.BIO_SD))
        eps = _scr_eps(H, rng)
        val = round(H.s_base / g_hist * (1 + eps), 2)
        out.append(dict(t=t, lag=int(round(U(rng, P.OUTPT_LAG_H) * 60)), value=val,
                        eps=eps, setting="outpatient"))
    return out


def draw_times(H: Hosp, rng):
    """Times of inpatient samples (min from A) and the morning-series flag."""
    dis_min = int(round(H.discharge_h * 60))
    times = [(int(round(U(rng, P.FIRST_SAMPLE_H) * 60)), False)]
    day0 = -H.a0                       # midnight of the admission day, min from A
    d = 0
    while True:
        midnight = day0 + d * 1440
        if midnight > dis_min:
            break
        tm = midnight + int(round(U(rng, P.MORNING_DRAW_H) * 60))
        if 0 <= tm <= dis_min:
            times.append((tm, True))
        noon_h = (midnight + 12 * 60) / 60
        if H.in_icu(noon_h) or H.in_icu(tm / 60):
            k = int(rng.integers(P.ICU_EXTRA_DRAWS[0], P.ICU_EXTRA_DRAWS[1] + 1))
            for _ in range(k):
                te = midnight + int(round(U(rng, P.ICU_EXTRA_WINDOW_H) * 60))
                if 0 <= te <= dis_min and H.in_icu(te / 60):
                    times.append((te, False))
        d += 1
    times.sort()
    out = []
    for t, morning in times:
        if out and t - out[-1][0] < P.MIN_DRAW_GAP_H * 60:
            continue
        out.append((t, morning))
    return out


def _uo_volume(rate, rng):
    """Hourly volume at expected rate (mL/h): at low volume — zeros and irregularity."""
    if rng.random() < P.UO_ZERO_P * math.exp(-rate / P.UO_ZERO_SCALE):
        return 0.0
    sigma = P.UO_NOISE_SIGMA + P.UO_LOWVOL_SIGMA * math.exp(-rate / P.UO_LOWVOL_SCALE)
    return rate * math.exp(rng.normal(-sigma ** 2 / 2, sigma))


def observe(H: Hosp, rng):
    dis_min = int(round(H.discharge_h * 60))
    # outpatient history
    if H.cls == "S4":
        k = 0
    elif H.cls == "S5":
        k = int(rng.integers(1, 5)) if rng.random() < 0.5 else 0
    else:
        k = 0 if rng.random() < P.P_NO_HISTORY else int(rng.integers(1, 5))
    scr = outpatient_values(H, rng, k)

    # inpatient samples: morning series + extra ones in the ICU
    inpt = []
    for tm, morning in draw_times(H, rng):
        eps = _scr_eps(H, rng)
        val = round(float(H.S_at(tm)) * (1 + eps), 2)
        if morning and rng.random() < P.P_LONG_LAG:
            lag = int(round(U(rng, P.LONG_LAG_H) * 60))
        elif morning:
            clock = (H.a0 + tm) % 1440
            target = tm - clock + int(round(U(rng, P.MORNING_AVAIL_H) * 60))
            lag = max(30, target - tm)
        else:
            lag = _lag_min(rng)
        inpt.append(dict(t=tm, lag=lag, value=val, eps=eps, setting="inpatient"))
    if H.cls == "S8":
        e = H.episodes[0]
        lo, hi = (e.onset + e.t_drop / 2) * 60, e.plateau_end * 60
        cand = [s for s in inpt if lo <= s["t"] <= hi] or [s for s in inpt if s["t"] >= lo]
        if cand:
            s0 = cand[0]
            lag = int(round(U(rng, P.S8_LATE_H) * 60))
            nxt = [s for s in inpt if s["t"] > s0["t"]]
            if nxt:   # the result arrives after the next one
                lag = max(lag, nxt[0]["t"] + nxt[0]["lag"] - s0["t"] + int(round(U(rng, (1, 4)) * 60)))
            s0["lag"] = lag
            s0["late"] = True
    scr += inpt
    for i, s in enumerate(scr, 1):
        s["n"] = i
        if s.pop("late", False):
            H.late_n = i
    H.scr = scr

    # urine output — ICU only, on whole hours
    if H.icu:
        off = (60 - H.admit.minute) % 60
        first = int(math.ceil((H.icu[0] * 60 - off) / 60)) * 60 + off + 60
        last = min(H.icu[1] * 60, dis_min)
        hours = list(range(first, int(last) + 1, 60))
        rates, vols = [], []
        for te in hours:
            ts = np.linspace(te - 60, te, 11)
            gi = np.interp(ts, H.grid_min, H.g)
            hi = np.interp(ts, H.grid_min, H.h)
            rate = float(np.mean(H.u0 * H.weight * (gi / H.g0) * hi))
            rates.append(rate)
            vols.append(_uo_volume(rate, rng))
        for i in range(len(vols) - 1):
            if vols[i] > 0 and rng.random() < P.P_UO_CARRY:
                f = U(rng, P.UO_CARRY)
                vols[i + 1] += vols[i] * f
                vols[i] *= 1 - f
        miss = np.zeros(len(hours), bool)
        i = 0
        while i < len(hours):
            if rng.random() < P.P_UO_MISS_BLOCK:
                b = int(rng.integers(P.UO_BLOCK[0], P.UO_BLOCK[1] + 1))
                miss[i:i + b] = True
                i += b
                continue
            p = P.P_UO_MISS_SINGLE * (2 if rates[i] < 10 else 1)
            if rng.random() < p:
                miss[i] = True
            i += 1
        n = 0
        for te, v, ms in zip(hours, vols, miss):
            n += 1
            if not ms:
                v = max(v, 0.0)
                val = int(round(v)) if v < P.UO_FINE_BELOW else int(5 * round(v / 5))
                H.uo.append(dict(n=n, t=te, value=val))

    # weight
    if H.weight_known:
        t1 = int(round(U(rng, (0, 6)) * 60))
        H.wt.append(dict(n=1, t=t1, value=round(H.weight + rng.normal(0, 1.5), 1)))
        if rng.random() < P.P_WEIGHT_SECOND:
            t2 = t1 + int(round(U(rng, (48, 120)) * 60))
            if t2 <= dis_min:
                H.wt.append(dict(n=2, t=t2, value=round(H.weight + rng.normal(0, 2.0), 1)))

    # nephrotoxic drugs: triggering (from the scenario) and/or unrelated to the injury
    j = 0
    if H.trigger:
        j += 1
        H.ntx.append(dict(n=j, drug=H.trigger["drug"], start=int(round(H.trigger["start_h"] * 60)),
                          end=min(int(round(H.trigger["end_h"] * 60)), dis_min)))
    if (not H.trigger and H.cls not in P.TRIGGER_CLASSES and rng.random() < P.P_NEPHRO[H.cls]) \
            or (H.trigger and rng.random() < 0.3):
        used = {d["drug"] for d in H.ntx}
        drug = P.DRUGS[int(rng.integers(len(P.DRUGS)))]
        if drug not in used:
            start = U(rng, (0, 72))
            end = start + (0.5 if drug in P.SINGLE_DOSE else U(rng, (24, 168)))
            start_m = int(round(start * 60))
            if start_m < dis_min:
                j += 1
                H.ntx.append(dict(n=j, drug=drug, start=start_m, end=min(int(round(end * 60)), dis_min)))

    # RRT: each session is its own record (start + update with end)
    for i, (s_h, e_h) in enumerate(H.rrt_sessions, 1):
        s = int(round(s_h * 60))
        e = min(int(round(e_h * 60)), dis_min)
        H.rrt_obs.append(dict(n=i, start=s, start_av=s + int(round(U(rng, (0, 1)) * 60)),
                              end=e, end_av=e + int(round(U(rng, (0, 2)) * 60))))


def make_hosp(cls: str, seed_seq: np.random.SeedSequence) -> Hosp:
    rng = np.random.Generator(np.random.PCG64(seed_seq))
    H = Hosp(cls=cls, rng_seed=int(seed_seq.generate_state(1)[0]))
    build_scenario(H, rng)
    simulate_latent(H, rng)
    observe(H, rng)
    return H
