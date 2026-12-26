"""Black-Scholes-Merton option pricing, Greeks, Max Pain, GEX, and AI Option Strategy Lab."""

from __future__ import annotations

import math
from typing import Any

SQRT_2 = math.sqrt(2.0)
SQRT_2PI = math.sqrt(2.0 * math.pi)


def norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / SQRT_2))


def norm_pdf(x: float) -> float:
    return math.exp(-0.5 * x * x) / SQRT_2PI


def bs_price_and_greeks(
    spot: float,
    strike: float,
    time_to_expiry_years: float,
    rate: float,
    iv: float,
    option_type: str = "call",
    dividend_yield: float = 0.0,
) -> dict[str, float]:
    """Compute Black-Scholes-Merton price and first/second-order Greeks.

    Theta is returned per calendar day; Vega per 1% IV change; Rho per 1% rate change.
    """
    t = max(time_to_expiry_years, 1e-5)
    sigma = max(iv, 1e-4)
    s = max(spot, 1e-6)
    k = max(strike, 1e-6)
    is_call = option_type.lower() in ("call", "ce", "c")

    sqrt_t = math.sqrt(t)
    d1 = (math.log(s / k) + (rate - dividend_yield + 0.5 * sigma * sigma) * t) / (sigma * sqrt_t)
    d2 = d1 - sigma * sqrt_t

    disc_q = math.exp(-dividend_yield * t)
    disc_r = math.exp(-rate * t)
    pdf_d1 = norm_pdf(d1)

    if is_call:
        nd1 = norm_cdf(d1)
        nd2 = norm_cdf(d2)
        price = s * disc_q * nd1 - k * disc_r * nd2
        delta = disc_q * nd1
        theta_annual = (
            -(s * disc_q * pdf_d1 * sigma) / (2.0 * sqrt_t)
            - rate * k * disc_r * nd2
            + dividend_yield * s * disc_q * nd1
        )
        rho = k * t * disc_r * nd2 / 100.0
    else:
        n_neg_d1 = norm_cdf(-d1)
        n_neg_d2 = norm_cdf(-d2)
        price = k * disc_r * n_neg_d2 - s * disc_q * n_neg_d1
        delta = disc_q * (norm_cdf(d1) - 1.0)
        theta_annual = (
            -(s * disc_q * pdf_d1 * sigma) / (2.0 * sqrt_t)
            + rate * k * disc_r * n_neg_d2
            - dividend_yield * s * disc_q * n_neg_d1
        )
        rho = -k * t * disc_r * n_neg_d2 / 100.0

    gamma = (disc_q * pdf_d1) / (s * sigma * sqrt_t)
    vega = (s * disc_q * pdf_d1 * sqrt_t) / 100.0
    theta_daily = theta_annual / 365.0

    return {
        "price": round(max(0.0, price), 2),
        "delta": round(delta, 4),
        "gamma": round(gamma, 6),
        "theta": round(theta_daily, 2),
        "vega": round(vega, 2),
        "rho": round(rho, 3),
    }


def implied_volatility(
    market_price: float,
    spot: float,
    strike: float,
    time_to_expiry_years: float,
    rate: float,
    option_type: str = "call",
    dividend_yield: float = 0.0,
) -> float:
    """Solve for Black-Scholes IV using bisection + Newton-Raphson."""
    if market_price <= 0 or spot <= 0 or strike <= 0:
        return 0.25

    t = max(time_to_expiry_years, 1e-4)
    intrinsic = max(0.0, spot - strike) if option_type.lower() in ("call", "ce", "c") else max(0.0, strike - spot)
    if market_price <= intrinsic * 0.99:
        return 0.12

    low, high = 0.01, 3.0
    sigma = 0.25
    for _ in range(40):
        res = bs_price_and_greeks(spot, strike, t, rate, sigma, option_type, dividend_yield)
        diff = res["price"] - market_price
        if abs(diff) < 1e-3:
            return round(sigma, 4)
        if diff > 0:
            high = sigma
        else:
            low = sigma
        vega_raw = res["vega"] * 100.0
        if vega_raw > 1e-4:
            newton = sigma - diff / vega_raw
            if low < newton < high:
                sigma = newton
                continue
        sigma = 0.5 * (low + high)

    return round(max(0.05, min(2.5, sigma)), 4)


def classify_oi_buildup(price_chg_pct: float, oi_chg: float) -> str:
    """Classify Futures / Option OI buildup regime."""
    if price_chg_pct >= 0 and oi_chg >= 0:
        return "Long Buildup"
    if price_chg_pct >= 0 and oi_chg < 0:
        return "Short Covering"
    if price_chg_pct < 0 and oi_chg >= 0:
        return "Short Buildup"
    return "Long Unwinding"


def compute_max_pain(strikes_data: list[dict[str, Any]]) -> float:
    """Compute Max Pain strike where total option buyer payout at expiry is minimized."""
    if not strikes_data:
        return 0.0

    best_strike = float(strikes_data[0]["strike"])
    min_pain = float("inf")

    for cand in strikes_data:
        k_exp = float(cand["strike"])
        total_pain = 0.0
        for row in strikes_data:
            k = float(row["strike"])
            call_oi = float(row.get("call_oi", 0) or 0)
            put_oi = float(row.get("put_oi", 0) or 0)
            if k_exp > k:
                total_pain += (k_exp - k) * call_oi
            elif k_exp < k:
                total_pain += (k - k_exp) * put_oi
        if total_pain < min_pain:
            min_pain = total_pain
            best_strike = k_exp

    return best_strike


def analyze_option_chain(
    symbol: str,
    spot: float,
    strikes_data: list[dict[str, Any]],
    dte_days: float,
    risk_free_rate: float = 0.065,
    ai_trend_bias: str = "NEUTRAL",
    iv_rank: float = 48.0,
    full_chain_rows: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Enrich an option chain with Greeks, PCR, Max Pain, OI Walls, GEX, and AI Strategy."""
    t_years = max(dte_days / 365.0, 1 / 365.0)
    enriched: list[dict[str, Any]] = []

    total_call_oi = 0.0
    total_put_oi = 0.0
    total_call_vol = 0.0
    total_put_vol = 0.0
    atm_row = None
    min_dist = float("inf")

    for row in strikes_data:
        strike = float(row["strike"])
        dist = abs(strike - spot)

        call_iv = float(row.get("call_iv") or 0.0)
        put_iv = float(row.get("put_iv") or 0.0)
        call_ltp = float(row.get("call_ltp") or 0.0)
        put_ltp = float(row.get("put_ltp") or 0.0)

        if call_iv <= 0.01 and call_ltp > 0:
            call_iv = implied_volatility(call_ltp, spot, strike, t_years, risk_free_rate, "call")
        if put_iv <= 0.01 and put_ltp > 0:
            put_iv = implied_volatility(put_ltp, spot, strike, t_years, risk_free_rate, "put")

        call_iv = max(0.08, min(1.8, call_iv if call_iv > 0 else 0.22))
        put_iv = max(0.08, min(1.8, put_iv if put_iv > 0 else call_iv + 0.015))

        cg = bs_price_and_greeks(spot, strike, t_years, risk_free_rate, call_iv, "call")
        pg = bs_price_and_greeks(spot, strike, t_years, risk_free_rate, put_iv, "put")

        if call_ltp <= 0:
            call_ltp = cg["price"]
        if put_ltp <= 0:
            put_ltp = pg["price"]

        call_oi = float(row.get("call_oi") or 0.0)
        put_oi = float(row.get("put_oi") or 0.0)
        call_chg_oi = float(row.get("call_chg_oi") or 0.0)
        put_chg_oi = float(row.get("put_chg_oi") or 0.0)
        call_vol = float(row.get("call_volume") or 0.0)
        put_vol = float(row.get("put_volume") or 0.0)

        total_call_oi += call_oi
        total_put_oi += put_oi
        total_call_vol += call_vol
        total_put_vol += put_vol

        # Net Dealer Gamma Exposure (GEX proxy: Call OI * Gamma - Put OI * Gamma) * Spot^2 * 0.01
        net_gex = round((call_oi * cg["gamma"] - put_oi * pg["gamma"]) * spot * spot * 0.0001, 2)

        item = {
            "strike": strike,
            "is_atm": False,
            "call_oi": int(call_oi),
            "call_chg_oi": int(call_chg_oi),
            "call_volume": int(call_vol),
            "call_iv": round(call_iv * 100.0, 2),
            "call_ltp": round(call_ltp, 2),
            "call_delta": cg["delta"],
            "call_gamma": cg["gamma"],
            "call_theta": cg["theta"],
            "call_vega": cg["vega"],
            "put_oi": int(put_oi),
            "put_chg_oi": int(put_chg_oi),
            "put_volume": int(put_vol),
            "put_iv": round(put_iv * 100.0, 2),
            "put_ltp": round(put_ltp, 2),
            "put_delta": pg["delta"],
            "put_gamma": pg["gamma"],
            "put_theta": pg["theta"],
            "put_vega": pg["vega"],
            "net_gex": net_gex,
        }
        enriched.append(item)
        if dist < min_dist:
            min_dist = dist
            atm_row = item

    if atm_row is not None:
        atm_row["is_atm"] = True

    # Compute PCR, Max Pain & OI Walls across full chain when available (not truncated 21-strike slice)
    macro_rows = full_chain_rows if full_chain_rows else enriched
    macro_call_oi = sum(float(r.get("call_oi") or 0) for r in macro_rows)
    macro_put_oi = sum(float(r.get("put_oi") or 0) for r in macro_rows)
    macro_call_vol = sum(float(r.get("call_volume") or 0) for r in macro_rows)
    macro_put_vol = sum(float(r.get("put_volume") or 0) for r in macro_rows)

    pcr_oi = round(macro_put_oi / macro_call_oi, 2) if macro_call_oi > 0 else 1.0
    pcr_vol = round(macro_put_vol / macro_call_vol, 2) if macro_call_vol > 0 else 1.0
    max_pain = compute_max_pain(macro_rows)

    call_wall = max(macro_rows, key=lambda r: float(r.get("call_oi") or 0))["strike"] if macro_rows else spot
    put_wall = max(macro_rows, key=lambda r: float(r.get("put_oi") or 0))["strike"] if macro_rows else spot

    atm_straddle = round((atm_row["call_ltp"] + atm_row["put_ltp"]) if atm_row else spot * 0.02, 2)
    expected_move_pts = round(atm_straddle * 0.85, 2)
    expected_move_pct = round((expected_move_pts / spot * 100.0) if spot else 0.0, 2)
    atm_iv = round(((atm_row["call_iv"] + atm_row["put_iv"]) / 2.0) if atm_row else 20.0, 2)
    iv_skew = round((atm_row["put_iv"] - atm_row["call_iv"]) if atm_row else 0.0, 2)

    # Zero-Gamma Flip strike: strike where net_gex crosses zero nearest to spot
    gamma_flip = atm_row["strike"] if atm_row else spot
    best_flip_dist = float("inf")
    for idx in range(len(enriched) - 1):
        g1 = enriched[idx]["net_gex"]
        g2 = enriched[idx + 1]["net_gex"]
        if (g1 <= 0 <= g2) or (g2 <= 0 <= g1):
            mid = 0.5 * (enriched[idx]["strike"] + enriched[idx + 1]["strike"])
            d = abs(mid - spot)
            if d < best_flip_dist:
                best_flip_dist = d
                gamma_flip = round(mid, 2)

    # Unusual Options Activity (UOA): strikes with standout Volume/OI ratio
    uoa_candidates: list[dict[str, Any]] = []
    for r in enriched:
        if r["call_volume"] > 0:
            ratio = round(r["call_volume"] / max(r["call_oi"], 1), 2)
            if ratio >= 1.25 or r["call_chg_oi"] > 5000:
                uoa_candidates.append(
                    {
                        "strike": r["strike"],
                        "side": "CALL",
                        "tag": "CALL SWEEP" if ratio >= 2.0 else "CALL BUILD",
                        "volume": r["call_volume"],
                        "oi": r["call_oi"],
                        "vol_oi_ratio": ratio,
                        "ltp": r["call_ltp"],
                        "iv": r["call_iv"],
                    }
                )
        if r["put_volume"] > 0:
            ratio = round(r["put_volume"] / max(r["put_oi"], 1), 2)
            if ratio >= 1.25 or r["put_chg_oi"] > 5000:
                uoa_candidates.append(
                    {
                        "strike": r["strike"],
                        "side": "PUT",
                        "tag": "PUT SWEEP" if ratio >= 2.0 else "PUT BUILD",
                        "volume": r["put_volume"],
                        "oi": r["put_oi"],
                        "vol_oi_ratio": ratio,
                        "ltp": r["put_ltp"],
                        "iv": r["put_iv"],
                    }
                )
    uoa_candidates.sort(key=lambda x: (x["vol_oi_ratio"], x["volume"]), reverse=True)

    strategy = recommend_option_strategy(
        symbol=symbol,
        spot=spot,
        enriched=enriched,
        atm_row=atm_row,
        pcr_oi=pcr_oi,
        iv_rank=iv_rank,
        ai_trend_bias=ai_trend_bias,
        expected_move_pts=expected_move_pts,
        call_wall=call_wall,
        put_wall=put_wall,
    )

    return {
        "metrics": {
            "spot": round(spot, 2),
            "atm_strike": atm_row["strike"] if atm_row else spot,
            "atm_straddle": atm_straddle,
            "atm_iv": atm_iv,
            "iv_skew": iv_skew,
            "iv_rank": round(iv_rank, 1),
            "pcr_oi": pcr_oi,
            "pcr_volume": pcr_vol,
            "max_pain": max_pain,
            "gamma_flip": gamma_flip,
            "call_wall_resistance": call_wall,
            "put_wall_support": put_wall,
            "expected_move_pts": expected_move_pts,
            "expected_move_pct": expected_move_pct,
            "total_call_oi": int(macro_call_oi),
            "total_put_oi": int(macro_put_oi),
            "dte_days": round(dte_days, 1),
        },
        "chain": enriched,
        "uoa_alerts": uoa_candidates[:6],
        "ai_strategy": strategy,
    }


def recommend_option_strategy(
    symbol: str,
    spot: float,
    enriched: list[dict[str, Any]],
    atm_row: dict[str, Any] | None,
    pcr_oi: float,
    iv_rank: float,
    ai_trend_bias: str,
    expected_move_pts: float,
    call_wall: float,
    put_wall: float,
) -> dict[str, Any]:
    """Select an optimal multi-leg options strategy and generate a payoff curve."""
    if not enriched or not atm_row:
        return {}

    strikes = [r["strike"] for r in enriched]
    atm_idx = next((i for i, r in enumerate(enriched) if r["is_atm"]), len(enriched) // 2)

    def _row_at(offset: int) -> dict[str, Any]:
        idx = max(0, min(len(enriched) - 1, atm_idx + offset))
        return enriched[idx]

    bullish = "BUY" in ai_trend_bias or pcr_oi >= 1.15
    bearish = "SELL" in ai_trend_bias or pcr_oi <= 0.72
    high_iv = iv_rank >= 55.0

    legs: list[dict[str, Any]] = []
    if high_iv and not bullish and not bearish:
        name = "Iron Condor (Theta Harvest)"
        thesis = f"High IV Rank ({iv_rank:.0f}) with balanced PCR ({pcr_oi:.2f}) favors selling premium inside Put Wall {put_wall} and Call Wall {call_wall}."
        s_put = _row_at(-2)
        l_put = _row_at(-4)
        s_call = _row_at(2)
        l_call = _row_at(4)
        legs = [
            {"action": "SELL", "type": "PUT", "strike": s_put["strike"], "premium": s_put["put_ltp"], "delta": -s_put["put_delta"]},
            {"action": "BUY", "type": "PUT", "strike": l_put["strike"], "premium": l_put["put_ltp"], "delta": l_put["put_delta"]},
            {"action": "SELL", "type": "CALL", "strike": s_call["strike"], "premium": s_call["call_ltp"], "delta": -s_call["call_delta"]},
            {"action": "BUY", "type": "CALL", "strike": l_call["strike"], "premium": l_call["call_ltp"], "delta": l_call["call_delta"]},
        ]
    elif bullish and high_iv:
        name = "Bull Put Credit Spread"
        thesis = f"Bullish regime (PCR {pcr_oi:.2f}) + elevated IV ({iv_rank:.0f}) supports selling downside puts below ATM."
        s_put = _row_at(-1)
        l_put = _row_at(-3)
        legs = [
            {"action": "SELL", "type": "PUT", "strike": s_put["strike"], "premium": s_put["put_ltp"], "delta": -s_put["put_delta"]},
            {"action": "BUY", "type": "PUT", "strike": l_put["strike"], "premium": l_put["put_ltp"], "delta": l_put["put_delta"]},
        ]
    elif bullish:
        name = "Bull Call Debit Spread"
        thesis = f"Moderate IV ({iv_rank:.0f}) with bullish bias favors defined-risk upside participation toward Call Wall {call_wall}."
        l_call = _row_at(0)
        s_call = _row_at(2)
        legs = [
            {"action": "BUY", "type": "CALL", "strike": l_call["strike"], "premium": l_call["call_ltp"], "delta": l_call["call_delta"]},
            {"action": "SELL", "type": "CALL", "strike": s_call["strike"], "premium": s_call["call_ltp"], "delta": -s_call["call_delta"]},
        ]
    elif bearish and high_iv:
        name = "Bear Call Credit Spread"
        thesis = f"Bearish resistance near Call Wall {call_wall} + elevated IV ({iv_rank:.0f}) favors selling OTM calls."
        s_call = _row_at(1)
        l_call = _row_at(3)
        legs = [
            {"action": "SELL", "type": "CALL", "strike": s_call["strike"], "premium": s_call["call_ltp"], "delta": -s_call["call_delta"]},
            {"action": "BUY", "type": "CALL", "strike": l_call["strike"], "premium": l_call["call_ltp"], "delta": l_call["call_delta"]},
        ]
    elif bearish:
        name = "Bear Put Debit Spread"
        thesis = f"Bearish trend alignment with controlled IV supports buying ATM puts against OTM put sales."
        l_put = _row_at(0)
        s_put = _row_at(-2)
        legs = [
            {"action": "BUY", "type": "PUT", "strike": l_put["strike"], "premium": l_put["put_ltp"], "delta": l_put["put_delta"]},
            {"action": "SELL", "type": "PUT", "strike": s_put["strike"], "premium": s_put["put_ltp"], "delta": -s_put["put_delta"]},
        ]
    else:
        name = "Long Strangle (Breakout Play)"
        thesis = f"Neutral structure with contained IV ({iv_rank:.0f}) and ±{expected_move_pts:.1f} expected move favors a volatility expansion breakout."
        l_call = _row_at(1)
        l_put = _row_at(-1)
        legs = [
            {"action": "BUY", "type": "CALL", "strike": l_call["strike"], "premium": l_call["call_ltp"], "delta": l_call["call_delta"]},
            {"action": "BUY", "type": "PUT", "strike": l_put["strike"], "premium": l_put["put_ltp"], "delta": l_put["put_delta"]},
        ]

    # Compute expiry payoff curve across strike range
    min_k = min(strikes)
    max_k = max(strikes)
    step = max((max_k - min_k) / 28.0, 1e-4)
    payoff_curve = []
    max_profit = float("-inf")
    max_loss = float("inf")
    net_credit = sum(leg["premium"] if leg["action"] == "SELL" else -leg["premium"] for leg in legs)

    for i in range(29):
        px = min_k + i * step
        pnl = 0.0
        for leg in legs:
            intrinsic = max(0.0, px - leg["strike"]) if leg["type"] == "CALL" else max(0.0, leg["strike"] - px)
            if leg["action"] == "BUY":
                pnl += intrinsic - leg["premium"]
            else:
                pnl += leg["premium"] - intrinsic
        pnl = round(pnl, 2)
        max_profit = max(max_profit, pnl)
        max_loss = min(max_loss, pnl)
        payoff_curve.append({"price": round(px, 2), "pnl": pnl})

    return {
        "symbol": symbol,
        "name": name,
        "thesis": thesis,
        "net_credit_debit": round(net_credit, 2),
        "max_profit": round(max_profit, 2),
        "max_loss": round(max_loss, 2),
        "legs": legs,
        "payoff_curve": payoff_curve,
    }
