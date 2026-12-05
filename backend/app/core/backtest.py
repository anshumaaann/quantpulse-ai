"""Fast vectorized/bar-by-bar strategy backtester for Crypto, India & US equities."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd


def run_strategy_backtest(
    ohlcv: list[dict[str, Any]],
    strategy: str = "ai_composite",
    fee_bps: float = 5.0,
) -> dict[str, Any]:
    """Run a realistic historical backtest with slippage/fees and compute institutional metrics."""
    if not ohlcv or len(ohlcv) < 35:
        raise ValueError("Need at least 35 historical bars to run backtest.")

    df = pd.DataFrame(ohlcv).copy()
    for col in ("open", "high", "low", "close", "volume"):
        df[col] = pd.to_numeric(df[col], errors="coerce").ffill().bfill()

    close = df["close"]
    high = df["high"]
    low = df["low"]

    df["ema_9"] = close.ewm(span=9, adjust=False).mean()
    df["ema_21"] = close.ewm(span=21, adjust=False).mean()
    df["sma_20"] = close.rolling(20, min_periods=1).mean()
    bb_std = close.rolling(20, min_periods=2).std().fillna(0.0)
    df["bb_upper"] = df["sma_20"] + 2.0 * bb_std
    df["bb_lower"] = df["sma_20"] - 2.0 * bb_std

    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    avg_gain = gain.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    df["rsi_14"] = (100.0 - (100.0 / (1.0 + rs))).fillna(50.0)

    prev_close = close.shift(1).fillna(close)
    tr = pd.concat([high - low, (high - prev_close).abs(), (low - prev_close).abs()], axis=1).max(axis=1)
    atr10 = tr.ewm(alpha=1 / 10, min_periods=1, adjust=False).mean()
    hl2 = (high + low) / 2.0
    basic_ub = hl2 + 3.0 * atr10
    basic_lb = hl2 - 3.0 * atr10
    final_ub = basic_ub.copy()
    final_lb = basic_lb.copy()
    st_dir = np.ones(len(df), dtype=int)
    for i in range(1, len(df)):
        final_ub.iloc[i] = (
            basic_ub.iloc[i]
            if (basic_ub.iloc[i] < final_ub.iloc[i - 1] or close.iloc[i - 1] > final_ub.iloc[i - 1])
            else final_ub.iloc[i - 1]
        )
        final_lb.iloc[i] = (
            basic_lb.iloc[i]
            if (basic_lb.iloc[i] > final_lb.iloc[i - 1] or close.iloc[i - 1] < final_lb.iloc[i - 1])
            else final_lb.iloc[i - 1]
        )
        if st_dir[i - 1] == 1:
            st_dir[i] = -1 if close.iloc[i] < final_lb.iloc[i] else 1
        else:
            st_dir[i] = 1 if close.iloc[i] > final_ub.iloc[i] else -1
    df["st_dir"] = st_dir

    # Bar-by-bar simulation starting at bar 21
    start_idx = 21
    base_px = float(close.iloc[start_idx])
    equity = 100.0
    peak_eq = 100.0
    max_dd = 0.0
    in_pos = False
    entry_px = 0.0
    entry_time = ""
    fee_mult = 1.0 - (fee_bps / 10000.0)

    trades: list[dict[str, Any]] = []
    equity_curve: list[dict[str, Any]] = []
    daily_rets: list[float] = []

    for i in range(start_idx, len(df)):
        row = df.iloc[i]
        prev = df.iloc[i - 1]
        px = float(row["close"])
        prev_px = float(prev["close"])
        t_str = str(row["time"])

        # Mark-to-market bar return if in position
        bar_ret = 0.0
        if in_pos and prev_px > 0:
            bar_ret = (px - prev_px) / prev_px
            equity *= 1.0 + bar_ret
        daily_rets.append(bar_ret)

        # Entry / Exit signal logic
        want_enter = False
        want_exit = False
        if strategy == "supertrend":
            want_enter = row["st_dir"] == 1
            want_exit = row["st_dir"] == -1
        elif strategy == "rsi_bb_reversion":
            want_enter = row["rsi_14"] < 36 or px <= row["bb_lower"]
            want_exit = row["rsi_14"] > 64 or px >= row["bb_upper"]
        else:
            # ai_composite: EMA alignment + SuperTrend + healthy RSI
            want_enter = (row["ema_9"] > row["ema_21"]) and (row["st_dir"] == 1) and (45.0 <= row["rsi_14"] <= 74.0)
            want_exit = (row["st_dir"] == -1) or (row["ema_9"] < row["ema_21"] * 0.996)

        if not in_pos and want_enter:
            in_pos = True
            entry_px = px
            entry_time = t_str
            equity *= fee_mult
        elif in_pos and want_exit:
            in_pos = False
            equity *= fee_mult
            tr_ret = ((px - entry_px) / entry_px * 100.0) - (2 * fee_bps / 100.0)
            trades.append(
                {
                    "entry_time": entry_time,
                    "exit_time": t_str,
                    "entry_price": round(entry_px, 4),
                    "exit_price": round(px, 4),
                    "return_pct": round(tr_ret, 2),
                }
            )

        peak_eq = max(peak_eq, equity)
        dd = ((equity - peak_eq) / peak_eq * 100.0) if peak_eq > 0 else 0.0
        max_dd = min(max_dd, dd)

        bh_eq = (px / base_px * 100.0) if base_px > 0 else 100.0
        equity_curve.append(
            {
                "time": t_str,
                "strategy": round(equity, 2),
                "buy_hold": round(bh_eq, 2),
            }
        )

    # Close open trade at last bar for reporting if still active
    if in_pos:
        last_px = float(df.iloc[-1]["close"])
        tr_ret = ((last_px - entry_px) / entry_px * 100.0) - (fee_bps / 100.0)
        trades.append(
            {
                "entry_time": entry_time,
                "exit_time": f"{df.iloc[-1]['time']} (Open)",
                "entry_price": round(entry_px, 4),
                "exit_price": round(last_px, 4),
                "return_pct": round(tr_ret, 2),
            }
        )

    wins = [t for t in trades if t["return_pct"] > 0]
    losses = [t for t in trades if t["return_pct"] <= 0]
    win_rate = round((len(wins) / len(trades) * 100.0) if trades else 0.0, 1)
    gross_win = sum(t["return_pct"] for t in wins)
    gross_loss = abs(sum(t["return_pct"] for t in losses))
    profit_factor = round((gross_win / gross_loss) if gross_loss > 0 else (gross_win if gross_win > 0 else 1.0), 2)

    ret_arr = np.array(daily_rets, dtype=float)
    std_r = float(np.std(ret_arr)) if len(ret_arr) > 2 else 0.0
    sharpe = round((float(np.mean(ret_arr)) / std_r * math.sqrt(252)) if std_r > 1e-8 else 0.0, 2)

    strat_ret = round(equity - 100.0, 2)
    bh_ret = round(equity_curve[-1]["buy_hold"] - 100.0, 2) if equity_curve else 0.0

    return {
        "strategy": strategy,
        "bars_tested": len(df) - start_idx,
        "metrics": {
            "strategy_return_pct": strat_ret,
            "buy_hold_return_pct": bh_ret,
            "alpha_pct": round(strat_ret - bh_ret, 2),
            "win_rate_pct": win_rate,
            "profit_factor": profit_factor,
            "sharpe_ratio": sharpe,
            "max_drawdown_pct": round(max_dd, 2),
            "total_trades": len(trades),
        },
        "equity_curve": equity_curve,
        "trades": list(reversed(trades))[:15],
    }
