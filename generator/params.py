"""Generator parameters (generator side; see SPEC.md). The model side does not see them."""
import math

DT_MIN = 6                     # integration grid step, min
PRE_SIM_H = 7 * 24             # grid margin before admission / first episode, h
MAX_LOS_H = 28 * 24

CLASS_COUNTS = {"S1": 100, "S2": 60, "S3": 60, "S4": 40, "S5": 60,
                "S6": 40, "S7": 30, "S8": 30, "S9": 40, "S10": 40}
SPLIT_SIZES = {"train": 200, "tune": 100, "test": 200}   # ratio 2:1:2

P_FEMALE = 0.5
P_BLACK = 0.12
AGE_MU, AGE_SD, AGE_MIN, AGE_MAX = 62, 16, 18, 90
WEIGHT = {"M": (82, 15), "F": (70, 14)}
WEIGHT_MIN, WEIGHT_MAX = 40, 160
SBASE_MEDIAN = {"M": 0.95, "F": 0.75}
SBASE_SIGMA = 0.15
G0_NORMAL = (0.90, 1.05)
G0_CKD = (0.25, 0.60)
P_CKD_IN_AKI = 0.10            # for S2, S3, S6, S8

BIO_TAU_H = 48.0

P_ICU = {"S1": .25, "S2": .35, "S3": .60, "S4": .40, "S5": .20,
         "S6": .50, "S7": 1.0, "S8": .50, "S9": .35, "S10": 1.0}

FIRST_SAMPLE_H = (0, 2)

LAG_MEDIAN_H, LAG_SIGMA, LAG_MIN_H = 1.5, 0.45, 0.25
P_LONG_LAG, LONG_LAG_H = 0.03, (6, 24)
S8_LATE_H = (8, 24)
OUTPT_LAG_H = (2, 48)
HIST_DAYS = (7, 365)
P_NO_HISTORY = 0.4
CKD_DRIFT_PER_YEAR = 0.05

U0_MEDIAN, U0_SIGMA = 1.1, 0.2       # mL/kg/h at g = g0
UO_NOISE_SIGMA = 0.25
P_UO_CARRY, UO_CARRY = 0.05, (0.3, 0.7)
P_UO_MISS_SINGLE, P_UO_MISS_BLOCK, UO_BLOCK = 0.07, 0.01, (2, 4)

P_WEIGHT_KNOWN, P_WEIGHT_KNOWN_S10 = 0.85, 0.50
P_WEIGHT_SECOND = 0.30

DRUGS = ["vancomycin", "gentamicin", "amikacin", "ibuprofen", "ketorolac",
         "iodinated contrast", "amphotericin B", "acyclovir", "tacrolimus"]

RRT_CLEARANCE = (0.20, 0.30)
CF_PATIENTS = 30
CF_PREFERRED = ["S2", "S3", "S4", "S5", "S6", "S8", "S9"]

# ---- revision 2 (expert comments on 10 trajectories) ----
# Kinetics: patient k = normal GFR for age / volume of distribution (TBW)
GFR_NORM_YOUNG, GFR_DECLINE_PER_YEAR, GFR_DECLINE_FROM = 110.0, 1.0, 35   # mL/min at 75 kg
GFR_WEIGHT_EXP = 0.5
GEN_SEVERITY = 0.20   # generation decrease proportional to injury depth
TBW_FRACTION = {"M": 0.6, "F": 0.5}
# creatinine generation and volume of distribution in acute illness
GEN_WARD = (0.85, 0.97)
GEN_ICU = (0.70, 0.85)
VOL_ICU = (1.05, 1.25)
GEN_TAU_IN_H, GEN_TAU_OUT_H = 12.0, 120.0
# creatinine noise
CV_RANGE = (0.02, 0.03)
CV_RANGE_S9 = (0.025, 0.03)
EPS_CLIP = 2.5
P_SCR_OUTLIER, SCR_OUTLIER = 0.005, (0.12, 0.25)
BIO_SD = 0.025
# sampling rhythm
MORNING_DRAW_H = (4.0, 7.0)
MORNING_AVAIL_H = (7.0, 9.0)
ICU_EXTRA_DRAWS = (1, 3)
ICU_EXTRA_WINDOW_H = (10.0, 23.5)
MIN_DRAW_GAP_H = 2.0
# discharge
DISCHARGE_CLOCK_H = (10.0, 18.0)
# ICU: transfer on deterioration
P_ICU_TRANSFER = 0.5
# urine output at low volume
UO_LOWVOL_SIGMA, UO_LOWVOL_SCALE = 0.6, 20.0
UO_ZERO_P, UO_ZERO_SCALE = 0.7, 8.0
UO_FINE_BELOW = 20
# RRT: sessions with breaks
RRT_SESSION_H = (18, 72)
RRT_BREAK_H, P_RRT_LONG_BREAK, RRT_LONG_BREAK_H = (1, 6), 0.1, (6, 16)
# nephrotoxic drugs: onset delay (h) — drug start to injury start
DRUG_LEAD_H = {"gentamicin": (96, 168), "amikacin": (96, 168), "vancomycin": (72, 168),
               "amphotericin B": (72, 168), "tacrolimus": (48, 168), "iodinated contrast": (24, 72),
               "ibuprofen": (24, 72), "ketorolac": (24, 72), "acyclovir": (24, 72)}
SINGLE_DOSE = {"iodinated contrast"}
P_NEPHRO = {"S1": .15, "S2": .55, "S3": .55, "S4": .25, "S5": .15,
            "S6": .55, "S7": .55, "S8": .55, "S9": .15, "S10": .20}
TRIGGER_CLASSES = ("S2", "S3", "S6", "S7", "S8")
