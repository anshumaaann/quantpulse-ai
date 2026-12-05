"""100% local rule-based + quantitative natural-language AI Market Analyst."""

from __future__ import annotations

import re
from typing import Any

from app.services.market_data import (
    CRYPTO_UNIVERSE,
    INDIA_UNIVERSE,
    US_UNIVERSE,
    analyze_single_asset,
    get_fno_overview,
    get_option_chain_view,
    run_screener,
)


def _extract_symbols(query: str) -> list[tuple[str, str]]:
    """Find known or ticker-like symbols mentioned in a user prompt."""
    q_upper = query.upper()
    found: list[tuple[str, str]] = []

    alias_map = {
        "BITCOIN": ("BTCUSDT", "crypto"),
        "BTC": ("BTCUSDT", "crypto"),
        "ETHEREUM": ("ETHUSDT", "crypto"),
        "ETH": ("ETHUSDT", "crypto"),
        "SOLANA": ("SOLUSDT", "crypto"),
        "SOL": ("SOLUSDT", "crypto"),
        "NIFTY": ("NIFTY", "india"),
        "BANKNIFTY": ("BANKNIFTY", "india"),
        "BANK NIFTY": ("BANKNIFTY", "india"),
        "RELIANCE": ("RELIANCE", "india"),
        "HDFC": ("HDFCBANK", "india"),
        "TCS": ("TCS", "india"),
        "INFY": ("INFY", "india"),
        "SBIN": ("SBIN", "india"),
    }
    for k, v in alias_map.items():
        if re.search(rf"\b{re.escape(k)}\b", q_upper) and v not in found:
            found.append(v)

    for item in CRYPTO_UNIVERSE:
        short = item["symbol"].replace("USDT", "")
        if (re.search(rf"\b{short}\b", q_upper) or item["symbol"] in q_upper) and (item["symbol"], "crypto") not in found:
            found.append((item["symbol"], "crypto"))

    for item in INDIA_UNIVERSE:
        if re.search(rf"\b{item['symbol']}\b", q_upper) and (item["symbol"], "india") not in found:
            found.append((item["symbol"], "india"))

    for item in US_UNIVERSE:
        if re.search(rf"\b{item['symbol']}\b", q_upper) and (item["symbol"], "us") not in found:
            found.append((item["symbol"], "us"))

    return found


async def answer_quant_query(question: str) -> dict[str, Any]:
    """Process a user query with live quant data and return structured AI insights."""
    q = question.strip()
    q_low = q.lower()
    symbols = _extract_symbols(q)

    wants_option = any(w in q_low for w in ("option", "chain", "pcr", "max pain", "greeks", "straddle", "condor", "strategy", "iv", "expiry"))
    wants_fno = any(w in q_low for w in ("f&o", "fno", "futures", "buildup", "short covering", "funding", "oi"))
    wants_crypto = any(w in q_low for w in ("crypto", "coin", "altcoin", "bitcoin", "btc", "perp"))
    wants_india = any(w in q_low for w in ("india", "nse", "nifty", "banknifty"))
    wants_us = any(w in q_low for w in ("us ", "nasdaq", "spy", "qqq", "wall street"))

    cards: list[dict[str, Any]] = []
    lines: list[str] = []

    if wants_option:
        target_sym, target_mkt = symbols[0] if symbols else ("NIFTY", "india")
        chain = await get_option_chain_view(target_sym, target_mkt)
        m = chain["metrics"]
        strat = chain["ai_strategy"]
        lines.append(
            f"**{chain['symbol']} Option Chain Quant Brief** (Spot: {m['spot']}, Source: `{chain['data_source']}`):"
        )
        lines.append(
            f"- **PCR (OI)**: `{m['pcr_oi']}` | **Max Pain**: `{m['max_pain']}` | **ATM IV**: `{m['atm_iv']}%` (IV Rank `{m['iv_rank']}`)"
        )
        lines.append(
            f"- **OI Walls**: Support Put Wall at `{m['put_wall_support']}` & Resistance Call Wall at `{m['call_wall_resistance']}` (±{m['expected_move_pct']}% expected move)."
        )
        if strat:
            lines.append(f"- **Recommended Strategy**: **{strat['name']}** — {strat['thesis']}")
            cards.append(
                {
                    "kind": "option_strategy",
                    "title": f"{chain['symbol']} • {strat['name']}",
                    "badge": f"PCR {m['pcr_oi']}",
                    "metrics": {
                        "Spot": m["spot"],
                        "Max Pain": m["max_pain"],
                        "ATM IV": f"{m['atm_iv']}%",
                        "Expected Move": f"±{m['expected_move_pct']}%",
                    },
                    "legs": strat["legs"],
                }
            )
        return {"answer": "\n".join(lines), "cards": cards}

    if wants_fno and not symbols:
        fno = await get_fno_overview()
        lb = fno["buildup_matrix"]["Long Buildup"][:4]
        sc = fno["buildup_matrix"]["Short Covering"][:3]
        sb = fno["buildup_matrix"]["Short Buildup"][:3]
        lines.append("**F&O & Derivatives Pulse (India + US + Crypto Perps):**")
        if lb:
            names = ", ".join(f"{x['symbol']} ({x['change_pct']:+.2f}%, AI {x['ai_score']})" for x in lb)
            lines.append(f"- **Long Buildup Leaders**: {names}")
        if sc:
            names = ", ".join(f"{x['symbol']} ({x['change_pct']:+.2f}%)" for x in sc)
            lines.append(f"- **Short Covering Candidates**: {names}")
        if sb:
            names = ", ".join(f"{x['symbol']} ({x['change_pct']:+.2f}%)" for x in sb)
            lines.append(f"- **Short Buildup / Weakness**: {names}")
        for x in (lb + sc)[:4]:
            cards.append(
                {
                    "kind": "asset_pick",
                    "symbol": x["symbol"],
                    "market": x["market"],
                    "title": f"{x['symbol']} • {x.get('derivatives', {}).get('buildup', 'F&O')}",
                    "badge": f"AI {x['ai_score']} • {x['signal']}",
                    "metrics": {
                        "Price": x["price"],
                        "24h %": f"{x['change_pct']:+.2f}%",
                        "RSI(14)": x["rsi_14"],
                        "RVOL": f"{x['rvol']}x",
                    },
                }
            )
        return {"answer": "\n".join(lines), "cards": cards}

    if symbols:
        for sym, mkt in symbols[:3]:
            res = await analyze_single_asset(sym, mkt, "1d")
            snap = res["snapshot"]
            ai = res["ai"]
            tp = ai["trade_plan"]
            lines.append(
                f"**{res['display']} ({res['name']})** — Price `{snap['price']}` ({snap['change_pct']:+.2f}%) | AI Score: **{ai['ai_score']}/100 ({ai['signal']})**"
            )
            for r in ai["rationale"][:3]:
                lines.append(f"  - {r}")
            lines.append(
                f"  - **Trade Plan ({tp['bias']})**: Entry `{tp['entry']}` | Stop `{tp['stop_loss']}` | T1 `{tp['target_1']}` | T2 `{tp['target_2']}`"
            )
            cards.append(
                {
                    "kind": "asset_pick",
                    "symbol": res["symbol"],
                    "market": res["market"],
                    "title": f"{res['display']} • {ai['signal']}",
                    "badge": f"AI {ai['ai_score']} ({ai['confidence']}% conf)",
                    "metrics": {
                        "Price": snap["price"],
                        "RSI(14)": snap["rsi_14"],
                        "Stop Loss": tp["stop_loss"],
                        "Target 1": tp["target_1"],
                    },
                }
            )
        return {"answer": "\n".join(lines), "cards": cards}

    # Default: Screener top picks for requested market or global
    mkt_filter = "crypto" if wants_crypto else ("india" if wants_india else ("us" if wants_us else "all"))
    scr = await run_screener(mkt_filter, limit=12)
    top = scr["items"][:4]
    label = mkt_filter.upper() if mkt_filter != "all" else "MULTI-MARKET (CRYPTO + INDIA + US)"
    lines.append(f"**Top {label} AI Quant Picks Right Now:**")
    for idx, x in enumerate(top, 1):
        tp = x["trade_plan"]
        lines.append(
            f"{idx}. **{x['display']}** (`{x['market'].upper()}`) — AI Score **{x['ai_score']}** ({x['signal']}) | Price `{x['price']}` ({x['change_pct']:+.2f}%) | Target `{tp['target_1']}` / Stop `{tp['stop_loss']}`"
        )
        cards.append(
            {
                "kind": "asset_pick",
                "symbol": x["symbol"],
                "market": x["market"],
                "title": f"{x['display']} • {x['signal']}",
                "badge": f"AI {x['ai_score']}",
                "metrics": {
                    "Price": x["price"],
                    "24h %": f"{x['change_pct']:+.2f}%",
                    "RSI(14)": x["rsi_14"],
                    "Target 1": tp["target_1"],
                },
            }
        )
    return {"answer": "\n".join(lines), "cards": cards}
