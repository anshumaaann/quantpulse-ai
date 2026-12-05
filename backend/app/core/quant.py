"""Local quantitative technical analysis and multi-factor AI scoring engine."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd


def _safe_float(val: Any, default: float = 0.0) -> float:
    try:
        f = float(val)
        return default if (math.isnan(f) or math.isinf(f)) else f
    except (TypeError, ValueError):
        return default


def compute_indicators(ohlcv: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute full suite of technical indicators on OHLCV bars."""
    if not ohlcv or len(ohlcv) < 15:
        raise ValueError("Need at least 15 OHLCV bars to compute technical indicators.")

    df = pd.DataFrame(ohlcv).copy()
    for col in ("open", "high", "low", "close", "volume"):
        df[col] = pd.to_numeric(df[col], errors="coerce").ffill().bfill()

    close = df["close"]
    high = df["high"]
    low = df["low"]
    volume = df["volume"].clip(lower=0.0)

    # Exponential & Simple Moving Averages
    df["ema_9"] = close.ewm(span=9, adjust=False).mean()
    df["ema_21"] = close.ewm(span=21, adjust=False).mean()
    df["ema_50"] = close.ewm(span=50, adjust=False).mean()
    df["ema_200"] = close.ewm(span=200, adjust=False).mean()
    df["sma_20"] = close.rolling(20, min_periods=1).mean()

    # Wilder's RSI(14)
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    avg_gain = gain.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    df["rsi_14"] = (100.0 - (100.0 / (1.0 + rs))).fillna(50.0)

    # MACD (12, 26, 9)
    ema12 = close.ewm(span=12, adjust=False).mean()
    ema26 = close.ewm(span=26, adjust=False).mean()
    df["macd"] = ema12 - ema26
    df["macd_signal"] = df["macd"].ewm(span=9, adjust=False).mean()
    df["macd_hist"] = df["macd"] - df["macd_signal"]

    # Bollinger Bands (20, 2)
    bb_std = close.rolling(20, min_periods=2).std().fillna(0.0)
    df["bb_upper"] = df["sma_20"] + 2.0 * bb_std
    df["bb_lower"] = df["sma_20"] - 2.0 * bb_std
    bb_range = (df["bb_upper"] - df["bb_lower"]).replace(0.0, np.nan)
    df["bb_pct_b"] = ((close - df["bb_lower"]) / bb_range).fillna(0.5)
    df["bb_width"] = (bb_range / df["sma_20"].replace(0.0, np.nan)).fillna(0.0) * 100.0

    # True Range & ATR(14)
    prev_close = close.shift(1).fillna(close)
    tr = pd.concat(
        [
            high - low,
            (high - prev_close).abs(),
            (low - prev_close).abs(),
        ],
        axis=1,
    ).max(axis=1)
    df["atr_14"] = tr.ewm(alpha=1 / 14, min_periods=1, adjust=False).mean()

    # SuperTrend (10, 3.0)
    atr10 = tr.ewm(alpha=1 / 10, min_periods=1, adjust=False).mean()
    hl2 = (high + low) / 2.0
    basic_ub = hl2 + 3.0 * atr10
    basic_lb = hl2 - 3.0 * atr10
    final_ub = basic_ub.copy()
    final_lb = basic_lb.copy()
    st_dir = np.ones(len(df), dtype=int)
    st_line = np.zeros(len(df), dtype=float)

    for i in range(1, len(df)):
        if basic_ub.iloc[i] < final_ub.iloc[i - 1] or close.iloc[i - 1] > final_ub.iloc[i - 1]:
            final_ub.iloc[i] = basic_ub.iloc[i]
        else:
            final_ub.iloc[i] = final_ub.iloc[i - 1]

        if basic_lb.iloc[i] > final_lb.iloc[i - 1] or close.iloc[i - 1] < final_lb.iloc[i - 1]:
            final_lb.iloc[i] = basic_lb.iloc[i]
        else:
            final_lb.iloc[i] = final_lb.iloc[i - 1]

        if st_dir[i - 1] == 1:
            st_dir[i] = -1 if close.iloc[i] < final_lb.iloc[i] else 1
        else:
            st_dir[i] = 1 if close.iloc[i] > final_ub.iloc[i] else -1

        st_line[i] = final_lb.iloc[i] if st_dir[i] == 1 else final_ub.iloc[i]
    st_line[0] = final_lb.iloc[0]
    df["supertrend"] = st_line
    df["supertrend_dir"] = st_dir

    # ADX(14)
    up_move = high.diff().fillna(0.0)
    down_move = (-low.diff()).fillna(0.0)
    plus_dm = np.where((up_move > down_move) & (up_move > 0), up_move, 0.0)
    minus_dm = np.where((down_move > up_move) & (down_move > 0), down_move, 0.0)
    atr_safe = df["atr_14"].replace(0.0, np.nan)
    plus_di = 100.0 * pd.Series(plus_dm, index=df.index).ewm(alpha=1 / 14, adjust=False).mean() / atr_safe
    minus_di = 100.0 * pd.Series(minus_dm, index=df.index).ewm(alpha=1 / 14, adjust=False).mean() / atr_safe
    dx = (100.0 * (plus_di - minus_di).abs() / (plus_di + minus_di).replace(0.0, np.nan)).fillna(20.0)
    df["adx_14"] = dx.ewm(alpha=1 / 14, adjust=False).mean().fillna(20.0)

    # Volume analytics
    vol_mean = volume.rolling(20, min_periods=1).mean()
    vol_std = volume.rolling(20, min_periods=2).std().replace(0.0, np.nan)
    df["rvol"] = (volume / vol_mean.replace(0.0, np.nan)).fillna(1.0)
    df["vol_zscore"] = ((volume - vol_mean) / vol_std).fillna(0.0)

    # Realized Annualized Volatility (20-period)
    log_ret = np.log((close / close.shift(1)).replace(0.0, np.nan)).dropna()
    hv_20 = float(log_ret.tail(20).std() * math.sqrt(252) * 100.0) if len(log_ret) >= 5 else 25.0
    if math.isnan(hv_20) or hv_20 <= 0:
        hv_20 = 25.0

    # Support / Resistance via classic Floor Pivots + 20-bar swings
    last = df.iloc[-1]
    prev = df.iloc[-2]
    pivot = (float(prev["high"]) + float(prev["low"]) + float(prev["close"])) / 3.0
    r1 = 2.0 * pivot - float(prev["low"])
    s1 = 2.0 * pivot - float(prev["high"])
    r2 = pivot + (float(prev["high"]) - float(prev["low"]))
    s2 = pivot - (float(prev["high"]) - float(prev["low"]))
    swing_high_20 = float(high.tail(20).max())
    swing_low_20 = float(low.tail(20).min())

    series = []
    for _, row in df.tail(120).iterrows():
        series.append(
            {
                "time": str(row["time"]),
                "open": round(_safe_float(row["open"]), 4),
                "high": round(_safe_float(row["high"]), 4),
                "low": round(_safe_float(row["low"]), 4),
                "close": round(_safe_float(row["close"]), 4),
                "volume": round(_safe_float(row["volume"]), 2),
                "ema_9": round(_safe_float(row["ema_9"]), 4),
                "ema_21": round(_safe_float(row["ema_21"]), 4),
                "ema_50": round(_safe_float(row["ema_50"]), 4),
                "bb_upper": round(_safe_float(row["bb_upper"]), 4),
                "bb_lower": round(_safe_float(row["bb_lower"]), 4),
                "supertrend": round(_safe_float(row["supertrend"]), 4),
                "rsi_14": round(_safe_float(row["rsi_14"], 50.0), 2),
                "macd": round(_safe_float(row["macd"]), 4),
                "macd_signal": round(_safe_float(row["macd_signal"]), 4),
                "macd_hist": round(_safe_float(row["macd_hist"]), 4),
            }
        )

    latest_price = _safe_float(last["close"])
    prev_price = _safe_float(prev["close"], latest_price)
    change_pct = ((latest_price - prev_price) / prev_price * 100.0) if prev_price else 0.0

    snapshot = {
        "price": round(latest_price, 4),
        "prev_close": round(prev_price, 4),
        "change_pct": round(change_pct, 2),
        "ema_9": round(_safe_float(last["ema_9"]), 4),
        "ema_21": round(_safe_float(last["ema_21"]), 4),
        "ema_50": round(_safe_float(last["ema_50"]), 4),
        "ema_200": round(_safe_float(last["ema_200"]), 4),
        "rsi_14": round(_safe_float(last["rsi_14"], 50.0), 2),
        "macd": round(_safe_float(last["macd"]), 4),
        "macd_signal": round(_safe_float(last["macd_signal"]), 4),
        "macd_hist": round(_safe_float(last["macd_hist"]), 4),
        "macd_hist_prev": round(_safe_float(prev["macd_hist"]), 4),
        "bb_upper": round(_safe_float(last["bb_upper"]), 4),
        "bb_lower": round(_safe_float(last["bb_lower"]), 4),
        "bb_pct_b": round(_safe_float(last["bb_pct_b"], 0.5), 3),
        "bb_width": round(_safe_float(last["bb_width"]), 2),
        "atr_14": round(_safe_float(last["atr_14"]), 4),
        "atr_pct": round((_safe_float(last["atr_14"]) / latest_price * 100.0) if latest_price else 0.0, 2),
        "supertrend_dir": int(last["supertrend_dir"]),
        "supertrend": round(_safe_float(last["supertrend"]), 4),
        "adx_14": round(_safe_float(last["adx_14"], 20.0), 2),
        "rvol": round(_safe_float(last["rvol"], 1.0), 2),
        "vol_zscore": round(_safe_float(last["vol_zscore"], 0.0), 2),
        "realized_vol_pct": round(hv_20, 2),
        "levels": {
            "pivot": round(pivot, 4),
            "r1": round(r1, 4),
            "r2": round(r2, 4),
            "s1": round(s1, 4),
            "s2": round(s2, 4),
            "swing_high_20": round(swing_high_20, 4),
            "swing_low_20": round(swing_low_20, 4),
        },
    }

    return {"snapshot": snapshot, "series": series}


def score_asset(
    symbol: str,
    snapshot: dict[str, Any],
    derivatives: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Produce a multi-factor local AI conviction score, signal, trade plan, and rationale."""
    price = snapshot["price"]
    ema9 = snapshot["ema_9"]
    ema21 = snapshot["ema_21"]
    ema50 = snapshot["ema_50"]
    ema200 = snapshot["ema_200"]
    rsi = snapshot["rsi_14"]
    macd_hist = snapshot["macd_hist"]
    macd_hist_prev = snapshot["macd_hist_prev"]
    st_dir = snapshot["supertrend_dir"]
    adx = snapshot["adx_14"]
    rvol = snapshot["rvol"]
    vol_z = snapshot["vol_zscore"]
    change_pct = snapshot["change_pct"]
    bb_pct_b = snapshot["bb_pct_b"]
    bb_width = snapshot["bb_width"]
    atr = max(snapshot["atr_14"], price * 0.005)

    rationale: list[str] = []

    # 1. Trend Alignment Factor (0-100)
    trend_score = 50.0
    if price > ema9 > ema21 > ema50:
        trend_score += 24.0
        rationale.append(f"Bullish EMA ribbon alignment (Price > EMA9 > EMA21 > EMA50).")
    elif price < ema9 < ema21 < ema50:
        trend_score -= 24.0
        rationale.append(f"Bearish EMA ribbon stack (Price < EMA9 < EMA21 < EMA50).")
    else:
        if price > ema21:
            trend_score += 8.0
        else:
            trend_score -= 8.0
        if price > ema50:
            trend_score += 7.0
        else:
            trend_score -= 7.0

    if price > ema200:
        trend_score += 10.0
    else:
        trend_score -= 10.0

    if st_dir == 1:
        trend_score += 12.0
        rationale.append(f"SuperTrend is bullish above {snapshot['supertrend']}.")
    else:
        trend_score -= 12.0
        rationale.append(f"SuperTrend is bearish below {snapshot['supertrend']}.")

    trend_score = max(0.0, min(100.0, trend_score))

    # 2. Momentum Factor (0-100)
    mom_score = 50.0
    if 52 <= rsi <= 68:
        mom_score += 20.0
        rationale.append(f"RSI(14) at {rsi:.1f} sits in healthy bullish momentum zone.")
    elif 30 <= rsi <= 44:
        mom_score -= 15.0
        rationale.append(f"RSI(14) at {rsi:.1f} shows weak/bearish momentum.")
    elif rsi > 72:
        mom_score += 6.0  # strong trend, slight overbought caution
        rationale.append(f"RSI(14) at {rsi:.1f} is overbought; watch for pullback.")
    elif rsi < 28:
        mom_score += 12.0  # mean-reversion oversold bounce potential
        rationale.append(f"RSI(14) at {rsi:.1f} is deeply oversold (mean-reversion alert).")

    if macd_hist > 0 and macd_hist > macd_hist_prev:
        mom_score += 22.0
        rationale.append("MACD histogram is positive and expanding.")
    elif macd_hist > 0:
        mom_score += 10.0
    elif macd_hist < 0 and macd_hist < macd_hist_prev:
        mom_score -= 22.0
        rationale.append("MACD histogram is negative and accelerating downward.")
    else:
        mom_score -= 10.0

    mom_score = max(0.0, min(100.0, mom_score))

    # 3. Volume & Flow Factor (0-100)
    vol_score = 50.0
    if rvol >= 1.35 and change_pct > 0:
        vol_score += min(35.0, 15.0 + vol_z * 8.0)
        rationale.append(f"Institutional accumulation detected (RVOL {rvol:.2f}x on green candle).")
    elif rvol >= 1.35 and change_pct < 0:
        vol_score -= min(35.0, 15.0 + vol_z * 8.0)
        rationale.append(f"Heavy distribution volume (RVOL {rvol:.2f}x on red candle).")
    elif rvol < 0.75:
        vol_score -= 5.0
    vol_score = max(0.0, min(100.0, vol_score))

    # 4. Structure & Volatility Factor (0-100)
    struct_score = 50.0
    if adx >= 25:
        struct_score += 15.0 if st_dir == 1 else -15.0
        rationale.append(f"Strong trend regime (ADX {adx:.1f}).")
    if bb_width < 4.5:
        struct_score += 10.0
        rationale.append(f"Bollinger Squeeze (width {bb_width:.1f}%) primes a volatility expansion.")
    elif bb_pct_b > 0.95 and st_dir == 1:
        struct_score += 8.0
    elif bb_pct_b < 0.05 and st_dir == -1:
        struct_score -= 8.0
    struct_score = max(0.0, min(100.0, struct_score))

    # 5. Derivatives / Sentiment Factor (0-100)
    deriv_score = 50.0
    if derivatives:
        funding = derivatives.get("funding_rate_pct")
        pcr = derivatives.get("pcr_oi")
        buildup = derivatives.get("buildup")
        if funding is not None:
            # Moderate positive funding is bullish; extreme >0.05% is crowded long risk
            if 0.003 <= funding <= 0.03:
                deriv_score += 15.0
            elif funding > 0.06:
                deriv_score -= 12.0
                rationale.append(f"Crowded long perp funding ({funding:.3f}%/8h) raises squeeze risk.")
            elif funding < -0.01:
                deriv_score += 12.0
                rationale.append(f"Negative funding ({funding:.3f}%/8h) favors short-squeeze upside.")
        if pcr is not None:
            if pcr >= 1.15:
                deriv_score += 18.0
                rationale.append(f"Bullish Put-Call OI ratio ({pcr:.2f}) indicates strong put writing support.")
            elif pcr <= 0.72:
                deriv_score -= 16.0
                rationale.append(f"Low PCR ({pcr:.2f}) signals heavy call resistance overhead.")
        if buildup == "Long Buildup":
            deriv_score += 18.0
        elif buildup == "Short Covering":
            deriv_score += 12.0
        elif buildup == "Short Buildup":
            deriv_score -= 18.0
        elif buildup == "Long Unwinding":
            deriv_score -= 10.0
    deriv_score = max(0.0, min(100.0, deriv_score))

    # Composite AI Conviction Score
    ai_score = (
        0.30 * trend_score
        + 0.25 * mom_score
        + 0.20 * vol_score
        + 0.15 * struct_score
        + 0.10 * deriv_score
    )
    ai_score = round(max(1.0, min(99.0, ai_score)), 1)

    if ai_score >= 74:
        signal = "STRONG BUY"
    elif ai_score >= 60:
        signal = "BUY"
    elif ai_score <= 26:
        signal = "STRONG SELL"
    elif ai_score <= 40:
        signal = "SELL"
    else:
        signal = "NEUTRAL"

    # Confidence reflects agreement across sub-factors + ADX strength
    factors = [trend_score, mom_score, vol_score, struct_score, deriv_score]
    dispersion = float(np.std(factors))
    confidence = round(max(35.0, min(96.0, 82.0 - 0.6 * dispersion + (adx - 20.0) * 0.4)), 1)

    # Actionable Trade Plan
    bullish_bias = ai_score >= 52
    if bullish_bias:
        entry = price
        stop_loss = round(max(price - 1.6 * atr, snapshot["levels"]["s1"] * 0.995 if snapshot["levels"]["s1"] < price else price - 1.6 * atr), 4)
        if stop_loss >= entry:
            stop_loss = round(price - 1.5 * atr, 4)
        risk = max(entry - stop_loss, price * 0.004)
        target_1 = round(entry + 1.8 * risk, 4)
        target_2 = round(entry + 3.0 * risk, 4)
        bias = "LONG"
    else:
        entry = price
        stop_loss = round(min(price + 1.6 * atr, snapshot["levels"]["r1"] * 1.005 if snapshot["levels"]["r1"] > price else price + 1.6 * atr), 4)
        if stop_loss <= entry:
            stop_loss = round(price + 1.5 * atr, 4)
        risk = max(stop_loss - entry, price * 0.004)
        target_1 = round(entry - 1.8 * risk, 4)
        target_2 = round(entry - 3.0 * risk, 4)
        bias = "SHORT"

    trade_plan = {
        "bias": bias,
        "entry": round(entry, 4),
        "stop_loss": stop_loss,
        "target_1": target_1,
        "target_2": target_2,
        "risk_reward": "1 : 2.4",
    }

    return {
        "symbol": symbol,
        "ai_score": ai_score,
        "signal": signal,
        "confidence": confidence,
        "factor_scores": {
            "trend": round(trend_score, 1),
            "momentum": round(mom_score, 1),
            "volume": round(vol_score, 1),
            "structure": round(struct_score, 1),
            "derivatives": round(deriv_score, 1),
        },
        "trade_plan": trade_plan,
        "rationale": rationale[:5],
    }
