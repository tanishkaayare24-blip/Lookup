#!/usr/bin/env python3
"""
LookUp build-time data preparation script.

1. Reads all IPL matches from data_raw/ipl_json.zip (downloads from Cricsheet if missing).
2. Trains a regularized Logistic Regression win-probability model for 2nd-innings chases
   on 5 features: [runs_needed, balls_left, wickets_lost, required_run_rate, current_run_rate].
3. Replays every valid 20-over chase, scores drama via high-swing balls & lead changes,
   and exports the #1 most dramatic match + 2 backup matches into public/data/.
4. Pre-generates English, Hinglish, and Hindi alert lines for alert-worthy balls into
   public/data/ai-cache.json (uses GEMINI_API_KEY if present, else deterministic
   fact-grounded templates).
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import sys
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
RAW_ZIP = ROOT / "data_raw" / "ipl_json.zip"
OUT_DIR = ROOT / "public" / "data"
CRICSHEET_URL = "https://cricsheet.org/downloads/ipl_json.zip"

FEATURE_NAMES = [
    "runs_needed",
    "balls_left",
    "wickets_lost",
    "required_run_rate",
    "current_run_rate",
]

TEAM_META: dict[str, dict[str, str]] = {
    "Chennai Super Kings": {"short": "CSK", "color": "#F9CD05", "accent": "#1D4ED8"},
    "Mumbai Indians": {"short": "MI", "color": "#004BA0", "accent": "#D1AB3E"},
    "Royal Challengers Bangalore": {"short": "RCB", "color": "#D4AF37", "accent": "#1F2937"},
    "Royal Challengers Bengaluru": {"short": "RCB", "color": "#D4AF37", "accent": "#1F2937"},
    "Kolkata Knight Riders": {"short": "KKR", "color": "#7C3AED", "accent": "#F59E0B"},
    "Rajasthan Royals": {"short": "RR", "color": "#EC4899", "accent": "#2563EB"},
    "Sunrisers Hyderabad": {"short": "SRH", "color": "#F97316", "accent": "#111827"},
    "Delhi Capitals": {"short": "DC", "color": "#2563EB", "accent": "#EF4444"},
    "Delhi Daredevils": {"short": "DD", "color": "#2563EB", "accent": "#EF4444"},
    "Punjab Kings": {"short": "PBKS", "color": "#F43F5E", "accent": "#CBD5E1"},
    "Kings XI Punjab": {"short": "KXIP", "color": "#F43F5E", "accent": "#CBD5E1"},
    "Gujarat Titans": {"short": "GT", "color": "#38BDF8", "accent": "#EAB308"},
    "Lucknow Super Giants": {"short": "LSG", "color": "#06B6D4", "accent": "#F97316"},
    "Rising Pune Supergiant": {"short": "RPS", "color": "#A855F7", "accent": "#FACC15"},
    "Rising Pune Supergiants": {"short": "RPS", "color": "#A855F7", "accent": "#FACC15"},
    "Gujarat Lions": {"short": "GL", "color": "#FB923C", "accent": "#0284C7"},
    "Deccan Chargers": {"short": "DCH", "color": "#60A5FA", "accent": "#CBD5E1"},
    "Pune Warriors": {"short": "PW", "color": "#38BDF8", "accent": "#1E293B"},
    "Kochi Tuskers Kerala": {"short": "KTK", "color": "#FB923C", "accent": "#9333EA"},
}


def get_team_meta(name: str) -> dict[str, str]:
    if name in TEAM_META:
        return {"name": name, **TEAM_META[name]}
    words = [w[0] for w in name.split() if w]
    short = "".join(words[:3]).upper() or name[:3].upper()
    return {"name": name, "short": short, "color": "#38BDF8", "accent": "#94A3B8"}


def ensure_zip() -> None:
    if RAW_ZIP.exists() and RAW_ZIP.stat().st_size > 1_000_000:
        return
    RAW_ZIP.parent.mkdir(parents=True, exist_ok=True)
    print(f"Downloading {CRICSHEET_URL} -> {RAW_ZIP} ...")
    urllib.request.urlretrieve(CRICSHEET_URL, RAW_ZIP)


def is_legal_delivery(d: dict[str, Any]) -> bool:
    extras = d.get("extras", {})
    return "wides" not in extras and "noballs" not in extras


def summarize_first_innings(innings_data: dict[str, Any]) -> dict[str, Any]:
    team = innings_data.get("team", "Unknown")
    runs = 0
    wickets = 0
    legal_balls = 0
    powerplay_runs = 0
    powerplay_wickets = 0
    death_runs = 0
    death_wickets = 0
    fours = 0
    sixes = 0

    batter_stats: dict[str, dict[str, int]] = defaultdict(lambda: {"runs": 0, "balls": 0, "fours": 0, "sixes": 0})
    bowler_stats: dict[str, dict[str, int]] = defaultdict(lambda: {"runs": 0, "balls": 0, "wickets": 0})

    for over_obj in innings_data.get("overs", []):
        over_num = int(over_obj.get("over", 0))
        for d in over_obj.get("deliveries", []):
            r_tot = int(d["runs"]["total"])
            r_bat = int(d["runs"]["batter"])
            extras = d.get("extras", {})
            legal = is_legal_delivery(d)

            runs += r_tot
            if legal:
                legal_balls += 1
            if over_num < 6:
                powerplay_runs += r_tot
            elif over_num >= 15:
                death_runs += r_tot

            b_name = d["batter"]
            batter_stats[b_name]["runs"] += r_bat
            if "wides" not in extras:
                batter_stats[b_name]["balls"] += 1
            if r_bat == 4 and not d["runs"].get("non_boundary"):
                batter_stats[b_name]["fours"] += 1
                fours += 1
            if r_bat == 6 and not d["runs"].get("non_boundary"):
                batter_stats[b_name]["sixes"] += 1
                sixes += 1

            bw_name = d["bowler"]
            bowler_conceded = r_tot - int(extras.get("byes", 0)) - int(extras.get("legbyes", 0))
            bowler_stats[bw_name]["runs"] += bowler_conceded
            if legal:
                bowler_stats[bw_name]["balls"] += 1

            for w in d.get("wickets", []):
                wickets += 1
                if over_num < 6:
                    powerplay_wickets += 1
                elif over_num >= 15:
                    death_wickets += 1
                if w.get("kind") not in ("run out", "retired hurt", "retired out", "obstructing the field"):
                    bowler_stats[bw_name]["wickets"] += 1

    overs_str = f"{legal_balls // 6}.{legal_balls % 6}"
    top_batters = sorted(
        [{"name": k, **v} for k, v in batter_stats.items()],
        key=lambda x: (-x["runs"], x["balls"]),
    )[:3]
    top_bowlers = sorted(
        [
            {
                "name": k,
                "wickets": v["wickets"],
                "runs": v["runs"],
                "overs": f"{v['balls'] // 6}.{v['balls'] % 6}",
            }
            for k, v in bowler_stats.items()
        ],
        key=lambda x: (-x["wickets"], x["runs"]),
    )[:3]

    return {
        "team": team,
        "teamShort": get_team_meta(team)["short"],
        "runs": runs,
        "wickets": wickets,
        "overs": overs_str,
        "fours": fours,
        "sixes": sixes,
        "powerplay": f"{powerplay_runs}/{powerplay_wickets}",
        "death": f"{death_runs}/{death_wickets}",
        "topBatters": top_batters,
        "topBowlers": top_bowlers,
    }


def extract_chase_deliveries(match: dict[str, Any]) -> tuple[int, list[dict[str, Any]], int] | None:
    info = match.get("info", {})
    innings = match.get("innings", [])
    if len(innings) < 2:
        return None
    if info.get("overs", 20) != 20 or info.get("balls_per_over", 6) != 6:
        return None
    outcome = info.get("outcome", {})
    if outcome.get("method") == "D/L":
        return None
    winner = outcome.get("winner")
    if not winner:
        return None

    inn1 = innings[0]
    inn2 = innings[1]
    chasing_team = inn2.get("team")
    if not chasing_team:
        return None

    target_obj = inn2.get("target")
    if target_obj and "runs" in target_obj:
        if target_obj.get("overs", 20) != 20:
            return None
        target = int(target_obj["runs"])
    else:
        first_runs = sum(
            int(d["runs"]["total"])
            for o in inn1.get("overs", [])
            for d in o.get("deliveries", [])
        )
        target = first_runs + 1

    chase_won = 1 if winner == chasing_team else 0
    total_balls = 120

    deliveries_out: list[dict[str, Any]] = []
    running_score = 0
    wickets_lost = 0
    balls_bowled = 0

    batter_runs: dict[str, int] = defaultdict(int)
    batter_balls: dict[str, int] = defaultdict(int)
    bowler_wickets: dict[str, int] = defaultdict(int)
    bowler_streak: dict[str, int] = defaultdict(int)

    for over_obj in inn2.get("overs", []):
        over_num = int(over_obj.get("over", 0))
        legal_in_over = 0
        for d in over_obj.get("deliveries", []):
            batter = d["batter"]
            bowler = d["bowler"]
            non_striker = d["non_striker"]
            r_bat = int(d["runs"]["batter"])
            r_ext = int(d["runs"]["extras"])
            r_tot = int(d["runs"]["total"])
            extras_dict = d.get("extras", {})
            extras_type = next(iter(extras_dict.keys()), None)
            legal = is_legal_delivery(d)

            is_hattrick_ball = bowler_streak[bowler] >= 2

            running_score += r_tot
            if legal:
                balls_bowled += 1
                legal_in_over += 1

            batter_runs[batter] += r_bat
            if "wides" not in extras_dict:
                batter_balls[batter] += 1

            wickets_list = d.get("wickets", [])
            wicket_info = None
            bowler_got_wicket = False
            if wickets_list:
                w = wickets_list[0]
                wickets_lost += len(wickets_list)
                kind = w.get("kind", "out")
                fielders = [f.get("name", "") for f in w.get("fielders", []) if f.get("name")]
                wicket_info = {
                    "kind": kind,
                    "playerOut": w.get("player_out", batter),
                    "fielders": fielders,
                }
                if kind not in ("run out", "retired hurt", "retired out", "obstructing the field"):
                    bowler_wickets[bowler] += 1
                    bowler_got_wicket = True

            if legal:
                if bowler_got_wicket:
                    bowler_streak[bowler] += 1
                else:
                    bowler_streak[bowler] = 0

            balls_left = max(0, total_balls - balls_bowled)
            runs_needed = max(0, target - running_score)
            rrr = min(36.0, (runs_needed * 6.0 / balls_left)) if balls_left > 0 else (0.0 if runs_needed == 0 else 36.0)
            crr = (running_score * 6.0 / balls_bowled) if balls_bowled > 0 else 0.0
            crr_model = (running_score + (target / 20.0)) / ((balls_bowled + 6.0) / 6.0)

            ball_disp = legal_in_over if legal else max(1, legal_in_over)
            over_ball = f"{over_num}.{ball_disp}"

            deliveries_out.append(
                {
                    "index": len(deliveries_out),
                    "over": over_num,
                    "ball": ball_disp,
                    "overBall": over_ball,
                    "batter": batter,
                    "bowler": bowler,
                    "nonStriker": non_striker,
                    "runsBatter": r_bat,
                    "runsExtras": r_ext,
                    "runsTotal": r_tot,
                    "extrasType": extras_type,
                    "isLegal": legal,
                    "wicket": wicket_info,
                    "runningScore": running_score,
                    "wicketsLost": wickets_lost,
                    "ballsBowled": balls_bowled,
                    "ballsLeft": balls_left,
                    "runsNeeded": runs_needed,
                    "crr": round(crr, 2),
                    "crrModel": round(crr_model, 4),
                    "rrr": round(rrr, 2),
                    "batterRuns": batter_runs[batter],
                    "batterBalls": batter_balls[batter],
                    "bowlerWickets": bowler_wickets[bowler],
                    "isHattrickBall": is_hattrick_ball,
                }
            )

    if len(deliveries_out) < 30:
        return None
    return target, deliveries_out, chase_won


def train_logistic_regression(X: np.ndarray, y: np.ndarray, match_ids: np.ndarray) -> dict[str, Any]:
    # Group split 80/20 by match_id so no match leaks across train/val
    unique_matches = np.unique(match_ids)
    rng = np.random.default_rng(42)
    shuffled = unique_matches.copy()
    rng.shuffle(shuffled)
    split_idx = int(len(shuffled) * 0.8)
    train_set = set(shuffled[:split_idx])
    train_mask = np.array([m in train_set for m in match_ids])
    val_mask = ~train_mask

    X_train_raw, y_train = X[train_mask], y[train_mask]
    X_val_raw, y_val = X[val_mask], y[val_mask]

    mean = X_train_raw.mean(axis=0)
    std = X_train_raw.std(axis=0)
    std = np.where(std < 1e-6, 1.0, std)

    X_train = (X_train_raw - mean) / std
    X_val = (X_val_raw - mean) / std

    # Newton-Raphson (IRLS) with L2 regularization for exact global optimum
    n_features = X_train.shape[1]
    w = np.zeros(n_features, dtype=np.float64)
    b = 0.0
    reg = 10.0

    # Augment with bias column
    Xa = np.hstack([X_train, np.ones((X_train.shape[0], 1))])
    theta = np.zeros(n_features + 1, dtype=np.float64)
    reg_mat = np.eye(n_features + 1) * reg
    reg_mat[-1, -1] = 0.0  # don't regularize bias

    for _ in range(25):
        logits = np.clip(Xa @ theta, -30, 30)
        p = 1.0 / (1.0 + np.exp(-logits))
        grad = Xa.T @ (p - y_train) + reg_mat @ theta
        weights_diag = np.maximum(p * (1.0 - p), 1e-6)
        H = (Xa.T * weights_diag) @ Xa + reg_mat
        step = np.linalg.solve(H, grad)
        theta -= step
        if np.linalg.norm(step) < 1e-7:
            break

    w = theta[:-1]
    b = float(theta[-1])

    # Evaluate on validation set
    val_logits = np.clip(X_val @ w + b, -30, 30)
    val_probs = 1.0 / (1.0 + np.exp(-val_logits))
    val_acc = float(((val_probs >= 0.5) == (y_val >= 0.5)).mean())
    eps = 1e-9
    val_logloss = float(-np.mean(y_val * np.log(val_probs + eps) + (1 - y_val) * np.log(1 - val_probs + eps)))
    val_brier = float(np.mean((val_probs - y_val) ** 2))

    # Refit on 100% of data for production model weights
    mean_all = X.mean(axis=0)
    std_all = X.std(axis=0)
    std_all = np.where(std_all < 1e-6, 1.0, std_all)
    X_all = (X - mean_all) / std_all
    Xa_all = np.hstack([X_all, np.ones((X_all.shape[0], 1))])
    theta_all = np.zeros(n_features + 1, dtype=np.float64)
    for _ in range(25):
        logits = np.clip(Xa_all @ theta_all, -30, 30)
        p = 1.0 / (1.0 + np.exp(-logits))
        grad = Xa_all.T @ (p - y) + reg_mat @ theta_all
        weights_diag = np.maximum(p * (1.0 - p), 1e-6)
        H = (Xa_all.T * weights_diag) @ Xa_all + reg_mat
        step = np.linalg.solve(H, grad)
        theta_all -= step
        if np.linalg.norm(step) < 1e-7:
            break

    return {
        "modelType": "logistic_regression_l2",
        "features": FEATURE_NAMES,
        "mean": [round(float(v), 6) for v in mean_all],
        "std": [round(float(v), 6) for v in std_all],
        "weights": [round(float(v), 6) for v in theta_all[:-1]],
        "bias": round(float(theta_all[-1]), 6),
        "metrics": {
            "matchesTrained": int(len(unique_matches)),
            "deliveriesTrained": int(len(y)),
            "valAccuracy": round(val_acc, 4),
            "valLogLoss": round(val_logloss, 4),
            "valBrierScore": round(val_brier, 4),
        },
    }


def predict_win_prob(
    model: dict[str, Any],
    runs_needed: int,
    balls_left: int,
    wickets_lost: int,
    rrr: float,
    crr: float,
) -> float:
    if runs_needed <= 0:
        return 1.0
    if balls_left <= 0 or wickets_lost >= 10:
        return 0.0
    feats = [float(runs_needed), float(balls_left), float(wickets_lost), float(rrr), float(crr)]
    z = model["bias"]
    for x_i, m_i, s_i, w_i in zip(feats, model["mean"], model["std"], model["weights"]):
        z += ((x_i - m_i) / s_i) * w_i
    z = max(-30.0, min(30.0, z))
    return 1.0 / (1.0 + math.exp(-z))


def build_alert_lines(
    ball: dict[str, Any],
    chasing_short: str,
    bowling_short: str,
    target: int,
    reason_code: str,
) -> dict[str, str]:
    runs_needed = ball["runsNeeded"]
    balls_left = ball["ballsLeft"]
    batter = ball["batter"].split()[-1]
    bowler = ball["bowler"].split()[-1]
    swing_pct = round(abs(ball["swing"]) * 100)
    wp_pct = round(ball["winProbAfter"] * 100)

    if ball["wicket"]:
        out_name = ball["wicket"]["playerOut"].split()[-1]
        kind = ball["wicket"]["kind"]
        en = f"OUT! {out_name} gone ({kind})! {chasing_short} need {runs_needed} off {balls_left}."
        hi_en = f"Bhai wicket gaya! {out_name} out, ab {chasing_short} ko {runs_needed} chahiye {balls_left} balls mein."
        hi = f"विकेट गिरा! {out_name} आउट। {chasing_short} को {balls_left} गेंदों में {runs_needed} रन चाहिए।"
    elif reason_code == "FINAL_OVER":
        if runs_needed == 0:
            en = f"Sealed it! {chasing_short} chase {target} in a thriller off {ball['overBall']}!"
            hi_en = f"Jeet gaye boss! {chasing_short} ne {target} chase kar liya {ball['overBall']} pe!"
            hi = f"जीत! {chasing_short} ने {ball['overBall']} ओवर में {target} का लक्ष्य हासिल किया!"
        else:
            en = f"Final over nerve-shredder: {runs_needed} off {balls_left}, {batter} vs {bowler}."
            hi_en = f"Last over ka scene tight hai! {balls_left} ball mein {runs_needed} chahiye, strike pe {batter}."
            hi = f"आखिरी ओवर का रोमांच: {balls_left} गेंदों में {runs_needed} रन, स्ट्राइक पर {batter}।"
    elif reason_code == "HATTRICK_THREAT":
        en = f"Hat-trick ball loading! {bowler} has {chasing_short} on the ropes at {wp_pct}%."
        hi_en = f"Oye hat-trick ball hai! {bowler} aag ugal raha hai, dekh jaldi."
        hi = f"हैट्रिक बॉल! {bowler} कहर बरपा रहे हैं, {chasing_short} की जीत की उम्मीद {wp_pct}%।"
    elif reason_code == "MILESTONE":
        br = ball["batterRuns"]
        milestone = 100 if br >= 90 else 50
        en = f"{batter} on {br}, closing on {milestone}! {runs_needed} needed off {balls_left}."
        hi_en = f"{batter} {br} pe pahunch gaya, {milestone} door nahi! {runs_needed} off {balls_left}."
        hi = f"{batter} {br} रन पर, {milestone} के करीब! {balls_left} गेंदों में {runs_needed} रन बाकी।"
    elif ball["runsBatter"] >= 6:
        en = f"SIX by {batter}! Win prob jumps {swing_pct}% — {runs_needed} off {balls_left}."
        hi_en = f"Kya chhakka mara {batter} ne! Win prob {swing_pct}% palat gaya, {runs_needed} off {balls_left}."
        hi = f"{batter} का शानदार छक्का! जीत की संभावना {swing_pct}% बदली, {balls_left} में {runs_needed} रन।"
    elif ball["runsBatter"] == 4:
        en = f"FOUR from {batter}! {swing_pct}% swing — {chasing_short} need {runs_needed} off {balls_left}."
        hi_en = f"Kadak chauka {batter} ka! {runs_needed} off {balls_left}, match poora khula hai."
        hi = f"{batter} का चौका! {swing_pct}% का बदलाव, {balls_left} गेंदों में {runs_needed} रन चाहिए।"
    else:
        en = f"Knife-edge moment: {runs_needed} off {balls_left} at {wp_pct}% win prob."
        hi_en = f"Full tension mahol hai! {balls_left} ball mein {runs_needed}, {wp_pct}% pe atka hai."
        hi = f"मैच बेहद रोमांचक मोड़ पर: {balls_left} गेंदों में {runs_needed} रन, जीत की संभावना {wp_pct}%।"

    return {
        "English": " ".join(en.split()[:18]),
        "Hinglish": " ".join(hi_en.split()[:18]),
        "Hindi": " ".join(hi.split()[:18]),
    }


def classify_reason(ball: dict[str, Any]) -> str:
    if ball["wicket"]:
        return "WICKET_SWING"
    if ball["isHattrickBall"]:
        return "HATTRICK_THREAT"
    if ball["over"] >= 19:
        return "FINAL_OVER"
    br = ball["batterRuns"]
    if (40 <= br <= 55 and ball["runsBatter"] > 0) or (90 <= br <= 106 and ball["runsBatter"] > 0):
        return "MILESTONE"
    if abs(ball["swing"]) >= 0.08:
        return "BIG_SWING"
    return "CLIMAX_CHASE"


def compute_base_tension(ball: dict[str, Any]) -> tuple[float, dict[str, float]]:
    # Swing component (0..55)
    swing_comp = min(55.0, abs(ball["swing"]) * 360.0)
    # Closeness component weighted higher in last 5 overs
    closeness_raw = max(0.0, 1.0 - abs(ball["winProbAfter"] - 0.5) * 2.0)
    if ball["ballsLeft"] <= 6:
        closeness_weight = 44.0
    elif ball["ballsLeft"] <= 18:
        closeness_weight = 38.0
    elif ball["ballsLeft"] <= 30:
        closeness_weight = 32.0
    else:
        closeness_weight = 16.0
    closeness_comp = closeness_raw * closeness_weight

    # Intrinsic stake component (milestones, hat-trick, wickets in death)
    stake_comp = 0.0
    br = ball["batterRuns"]
    if (40 <= br < 50) or (90 <= br < 100):
        stake_comp += 14.0
    elif (br >= 50 and br - ball["runsBatter"] < 50) or (br >= 100 and br - ball["runsBatter"] < 100):
        stake_comp += 18.0
    if ball["isHattrickBall"]:
        stake_comp += 25.0
    if ball["wicket"] and ball["ballsLeft"] <= 36:
        stake_comp += 10.0

    total = min(100.0, round(swing_comp + closeness_comp + stake_comp, 1))
    return total, {
        "swing": round(swing_comp, 1),
        "closeness": round(closeness_comp, 1),
        "stake": round(stake_comp, 1),
    }


def main() -> None:
    ensure_zip()
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    zf = zipfile.ZipFile(RAW_ZIP)
    json_names = sorted(n for n in zf.namelist() if n.endswith(".json"))
    print(f"Parsing {len(json_names)} IPL matches from {RAW_ZIP.name} ...")

    X_rows: list[list[float]] = []
    y_rows: list[int] = []
    m_rows: list[int] = []
    parsed_matches: list[dict[str, Any]] = []

    for idx, fname in enumerate(json_names):
        raw = json.loads(zf.read(fname))
        extracted = extract_chase_deliveries(raw)
        if not extracted:
            continue
        target, deliveries, chase_won = extracted
        for b in deliveries:
            X_rows.append([
                float(b["runsNeeded"]),
                float(b["ballsLeft"]),
                float(b["wicketsLost"]),
                float(b["rrr"]),
                float(b["crrModel"]),
            ])
            y_rows.append(chase_won)
            m_rows.append(idx)

        parsed_matches.append({
            "file": fname,
            "raw": raw,
            "target": target,
            "deliveries": deliveries,
            "chaseWon": chase_won,
        })

    X = np.array(X_rows, dtype=np.float64)
    y = np.array(y_rows, dtype=np.int64)
    m_arr = np.array(m_rows, dtype=np.int64)

    model = train_logistic_regression(X, y, m_arr)
    print("Trained Logistic Regression:", json.dumps(model["metrics"], indent=2))
    print("Weights:", dict(zip(FEATURE_NAMES, model["weights"])))

    # Replay every match to compute win probs & drama score
    scored_matches: list[dict[str, Any]] = []
    for pm in parsed_matches:
        raw = pm["raw"]
        info = raw["info"]
        target = pm["target"]
        deliveries = pm["deliveries"]

        # Skip rain-truncated or very low-target chases for showcase quality
        if target < 140 or len(deliveries) < 100:
            continue

        prev_wp = predict_win_prob(model, target, 120, 0, target / 20.0, target / 20.0)
        high_swing_balls = 0
        lead_changes = 0
        max_swing = 0.0
        total_abs_swing = 0.0

        for b in deliveries:
            wp_after = predict_win_prob(
                model,
                b["runsNeeded"],
                b["ballsLeft"],
                b["wicketsLost"],
                b["rrr"],
                b["crrModel"],
            )
            swing = wp_after - prev_wp
            b["winProbBefore"] = round(prev_wp, 4)
            b["winProbAfter"] = round(wp_after, 4)
            b["swing"] = round(swing, 4)

            if abs(swing) >= 0.07:
                high_swing_balls += 1
            if (prev_wp < 0.5 <= wp_after) or (prev_wp > 0.5 >= wp_after):
                lead_changes += 1
            max_swing = max(max_swing, abs(swing))
            total_abs_swing += abs(swing)
            prev_wp = wp_after

        # Ensure last ball reached high excitement (close finish in final over or tight margin)
        last_ball = deliveries[-1]
        late_drama = sum(
            1 for b in deliveries if b["ballsLeft"] <= 24 and abs(b["swing"]) >= 0.07
        )
        # Drama score rewards high-swing balls, lead changes, late swings, and tight finishes
        finish_closeness = 1.0 if last_ball["over"] >= 19 else 0.3
        drama_score = (
            (high_swing_balls * 3.0 + lead_changes * 4.5 + late_drama * 4.0 + total_abs_swing * 5.0)
            * finish_closeness
        )

        season = str(info.get("season", ""))
        date = info.get("dates", [""])[0]
        scored_matches.append({
            "dramaScore": round(drama_score, 2),
            "highSwingBalls": high_swing_balls,
            "leadChanges": lead_changes,
            "lateDrama": late_drama,
            "maxSwing": round(max_swing, 4),
            "season": season,
            "date": date,
            "pm": pm,
        })

    scored_matches.sort(key=lambda x: -x["dramaScore"])
    print("\nTop 10 Most Dramatic IPL Chases:")
    for i, sm in enumerate(scored_matches[:10]):
        info = sm["pm"]["raw"]["info"]
        teams = " vs ".join(info.get("teams", []))
        outcome = info.get("outcome", {})
        print(
            f"#{i+1}: {sm['date']} ({sm['season']}) {teams} | "
            f"drama={sm['dramaScore']} swings={sm['highSwingBalls']} "
            f"leads={sm['leadChanges']} late={sm['lateDrama']} | "
            f"winner={outcome.get('winner')} by {outcome.get('by')}"
        )

    # Pick #1 primary + 2 diverse backup matches (avoid identical team pair if possible)
    selected: list[dict[str, Any]] = []
    seen_pairs: set[tuple[str, ...]] = set()
    for sm in scored_matches:
        teams = tuple(sorted(sm["pm"]["raw"]["info"].get("teams", [])))
        if len(selected) == 0:
            selected.append(sm)
            seen_pairs.add(teams)
        elif teams not in seen_pairs:
            selected.append(sm)
            seen_pairs.add(teams)
        if len(selected) == 3:
            break

    # Fallback if < 3 unique pairs
    for sm in scored_matches:
        if len(selected) == 3:
            break
        if sm not in selected:
            selected.append(sm)

    slots = [
        ("primary", "match-primary.json"),
        ("backup-1", "match-backup-1.json"),
        ("backup-2", "match-backup-2.json"),
    ]

    matches_index: list[dict[str, Any]] = []
    ai_cache: dict[str, dict[str, str]] = {}

    for (slot_id, filename), sm in zip(slots, selected):
        pm = sm["pm"]
        raw = pm["raw"]
        info = raw["info"]
        inn1 = raw["innings"][0]
        inn2 = raw["innings"][1]
        batting_first = inn1["team"]
        chasing_team = inn2["team"]

        players_map = info.get("players", {})
        squads = {
            batting_first: players_map.get(batting_first, []),
            chasing_team: players_map.get(chasing_team, []),
        }

        # Identify active players in chase for smart default suggestions
        active_chase_players: list[str] = []
        seen_p: set[str] = set()
        for b in pm["deliveries"]:
            for p in (b["batter"], b["bowler"]):
                if p not in seen_p:
                    seen_p.add(p)
                    active_chase_players.append(p)

        first_summary = summarize_first_innings(inn1)
        outcome = info.get("outcome", {})
        by = outcome.get("by", {})
        if "wickets" in by:
            result_text = f"{outcome['winner']} won by {by['wickets']} wickets"
        elif "runs" in by:
            result_text = f"{outcome['winner']} won by {by['runs']} runs"
        else:
            result_text = f"{outcome.get('winner', '')} won"

        chasing_meta = get_team_meta(chasing_team)
        bowling_meta = get_team_meta(batting_first)

        match_payload = {
            "id": slot_id,
            "matchId": Path(pm["file"]).stem,
            "season": str(info.get("season", "")),
            "date": info.get("dates", [""])[0],
            "venue": info.get("venue", ""),
            "city": info.get("city", ""),
            "event": info.get("event", {}).get("name", "Indian Premier League"),
            "resultText": result_text,
            "winner": outcome.get("winner", ""),
            "playerOfMatch": info.get("player_of_match", []),
            "target": pm["target"],
            "initialWinProb": round(
                predict_win_prob(model, pm["target"], 120, 0, pm["target"] / 20.0, pm["target"] / 20.0), 4
            ),
            "dramaMetrics": {
                "dramaScore": sm["dramaScore"],
                "highSwingBalls": sm["highSwingBalls"],
                "leadChanges": sm["leadChanges"],
                "lateDrama": sm["lateDrama"],
            },
            "teams": {
                "chasing": chasing_meta,
                "bowling": bowling_meta,
            },
            "squads": squads,
            "featuredPlayers": {
                chasing_team: [p for p in squads[chasing_team] if p in seen_p][:5] or squads[chasing_team][:5],
                batting_first: [p for p in squads[batting_first] if p in seen_p][:5] or squads[batting_first][:5],
            },
            "firstInnings": first_summary,
            "deliveries": pm["deliveries"],
        }

        out_file = OUT_DIR / filename
        out_file.write_text(json.dumps(match_payload, separators=(",", ":")), encoding="utf-8")

        matches_index.append({
            "id": slot_id,
            "file": f"/data/{filename}",
            "season": match_payload["season"],
            "date": match_payload["date"],
            "venue": match_payload["venue"],
            "city": match_payload["city"],
            "chasing": chasing_meta,
            "bowling": bowling_meta,
            "target": pm["target"],
            "resultText": result_text,
            "dramaMetrics": match_payload["dramaMetrics"],
        })

        # Pre-generate AI cache for all balls with base tension >= 30 (covers Full Sweat, Casual, Ghost)
        # Also cover balls near key players / milestones
        for b in pm["deliveries"]:
            base_t, _ = compute_base_tension(b)
            if base_t >= 18 or b["wicket"] is not None or b["over"] >= 18 or abs(b["swing"]) >= 0.04:
                reason_code = classify_reason(b)
                lines = build_alert_lines(
                    b, chasing_meta["short"], bowling_meta["short"], pm["target"], reason_code
                )
                for lang, text in lines.items():
                    key = f"alert:{slot_id}:{b['index']}:{lang}:default"
                    ai_cache[key] = text

    (OUT_DIR / "win-prob-model.json").write_text(json.dumps(model, indent=2), encoding="utf-8")
    (OUT_DIR / "matches.json").write_text(json.dumps(matches_index, indent=2), encoding="utf-8")
    (OUT_DIR / "ai-cache.json").write_text(json.dumps(ai_cache, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"\nExported 3 matches, model, and {len(ai_cache)} pre-cached alert lines to {OUT_DIR}")


if __name__ == "__main__":
    main()
