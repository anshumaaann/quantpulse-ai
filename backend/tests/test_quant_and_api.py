"""Unit and API tests for QuantPulse AI backend."""

from __future__ import annotations

import math

from fastapi.testclient import TestClient

from app.core.backtest import run_strategy_backtest
from app.core.options_math import analyze_option_chain, bs_price_and_greeks, compute_max_pain, implied_volatility
from app.core.quant import compute_indicators, score_asset
from app.main import app


def _make_sample_ohlcv(n: int = 80, start: float = 100.0, step: float = 0.8) -> list[dict]:
    bars = []
    px = start
    for i in range(n):
        o = px
        c = px + step * (1.0 if i % 5 != 0 else -0.4)
        h = max(o, c) + 1.2
        l = min(o, c) - 1.0
        bars.append(
            {
                "time": f"2026-01-{(i % 28) + 1:02d}",
                "open": o,
                "high": h,
                "low": l,
                "close": c,
                "volume": 10000.0 + i * 250.0,
            }
        )
        px = c
    return bars


def test_quant_indicators_and_scoring() -> None:
    bars = _make_sample_ohlcv(80, 100.0, 0.9)
    res = compute_indicators(bars)
    snap = res["snapshot"]
    assert snap["price"] > 100.0
    assert 0.0 <= snap["rsi_14"] <= 100.0
    assert snap["ema_9"] > snap["ema_21"] > snap["ema_50"]
    assert snap["supertrend_dir"] == 1

    ai = score_asset("TEST", snap, {"pcr_oi": 1.3, "buildup": "Long Buildup"})
    assert 60.0 <= ai["ai_score"] <= 99.0
    assert ai["signal"] in ("BUY", "STRONG BUY")
    assert ai["trade_plan"]["target_1"] > ai["trade_plan"]["entry"] > ai["trade_plan"]["stop_loss"]


def test_black_scholes_greeks_and_iv_roundtrip() -> None:
    spot = 24500.0
    strike = 24500.0
    t = 14 / 365.0
    rate = 0.065
    sigma = 0.18

    call_g = bs_price_and_greeks(spot, strike, t, rate, sigma, "call")
    put_g = bs_price_and_greeks(spot, strike, t, rate, sigma, "put")

    assert 0.45 < call_g["delta"] < 0.62
    assert -0.55 < put_g["delta"] < -0.38
    assert call_g["gamma"] > 0 and call_g["vega"] > 0
    assert call_g["theta"] < 0

    # Put-call parity sanity: C - P ≈ S - K*e^(-rT)
    lhs = call_g["price"] - put_g["price"]
    rhs = spot - strike * math.exp(-rate * t)
    assert abs(lhs - rhs) < 2.0

    recovered_iv = implied_volatility(call_g["price"], spot, strike, t, rate, "call")
    assert abs(recovered_iv - sigma) < 0.01


def test_option_chain_max_pain_and_strategy() -> None:
    strikes = []
    for k in range(24000, 25100, 100):
        strikes.append(
            {
                "strike": float(k),
                "call_oi": 90000 if k >= 24600 else 15000,
                "call_chg_oi": 8000,
                "call_volume": 40000,
                "call_iv": 0.16,
                "call_ltp": 0.0,
                "put_oi": 95000 if k <= 24400 else 14000,
                "put_chg_oi": 9500,
                "put_volume": 42000,
                "put_iv": 0.17,
                "put_ltp": 0.0,
            }
        )

    mp = compute_max_pain(strikes)
    assert 24300.0 <= mp <= 24700.0

    analyzed = analyze_option_chain("NIFTY", 24500.0, strikes, dte_days=7.0, ai_trend_bias="BUY", iv_rank=62.0)
    assert analyzed["metrics"]["atm_strike"] == 24500.0
    assert analyzed["metrics"]["pcr_oi"] > 0.8
    assert len(analyzed["chain"]) == len(strikes)
    assert analyzed["ai_strategy"]["name"]
    assert len(analyzed["ai_strategy"]["payoff_curve"]) == 29


def test_api_health_and_universe() -> None:
    client = TestClient(app)
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
    assert client.head("/api/health").status_code == 200

    u = client.get("/api/universe")
    assert u.status_code == 200
    data = u.json()
    assert len(data["crypto"]) >= 5
    assert len(data["india"]) >= 5
    assert len(data["us"]) >= 5


def test_backtester_and_option_pro_metrics() -> None:
    bars = _make_sample_ohlcv(120, 100.0, 0.7)
    for strat in ("ai_composite", "supertrend", "rsi_bb_reversion"):
        res = run_strategy_backtest(bars, strategy=strat)
        assert res["bars_tested"] > 50
        assert len(res["equity_curve"]) == res["bars_tested"]
        assert "sharpe_ratio" in res["metrics"]
        assert "max_drawdown_pct" in res["metrics"]

    strikes = [
        {
            "strike": float(k),
            "call_oi": 20000,
            "call_chg_oi": 1000,
            "call_volume": 75000 if k == 24600 else 10000,
            "call_iv": 0.16,
            "call_ltp": 0.0,
            "put_oi": 22000,
            "put_chg_oi": 1500,
            "put_volume": 80000 if k == 24400 else 10000,
            "put_iv": 0.18,
            "put_ltp": 0.0,
        }
        for k in range(24200, 24900, 100)
    ]
    oc = analyze_option_chain("NIFTY", 24500.0, strikes, dte_days=6.0)
    assert "gamma_flip" in oc["metrics"]
    assert "atm_straddle" in oc["metrics"]
    assert len(oc["uoa_alerts"]) >= 2

    # Full-chain PCR overrides narrow window PCR accurately
    full_rows = strikes + [
        {"strike": 23800.0, "call_oi": 1000, "put_oi": 180000, "call_volume": 500, "put_volume": 20000}
    ]
    oc_full = analyze_option_chain("NIFTY", 24500.0, strikes, dte_days=6.0, full_chain_rows=full_rows)
    assert oc_full["metrics"]["total_put_oi"] == oc["metrics"]["total_put_oi"] + 180000
    assert oc_full["metrics"]["pcr_oi"] > oc["metrics"]["pcr_oi"]
