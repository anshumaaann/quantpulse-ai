"""Async market data service covering Crypto (Binance), India NSE/F&O, and US Equities/Options."""

from __future__ import annotations

import asyncio
import math
import random
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
import yfinance as yf
from curl_cffi import requests as cffi_req

from app.core.backtest import run_strategy_backtest
from app.core.options_math import analyze_option_chain, bs_price_and_greeks, classify_oi_buildup
from app.core.quant import compute_indicators, score_asset

# Simple in-memory TTL cache + single-flight task deduplication + pooled HTTP client
_CACHE: dict[str, tuple[float, Any]] = {}
_IN_FLIGHT: dict[str, asyncio.Task[Any]] = {}
_HTTP_CLIENT: httpx.AsyncClient | None = None


def _get_http_client() -> httpx.AsyncClient:
    global _HTTP_CLIENT
    if _HTTP_CLIENT is None or _HTTP_CLIENT.is_closed:
        _HTTP_CLIENT = httpx.AsyncClient(
            timeout=5.0,
            headers=_HTTP_HEADERS,
            limits=httpx.Limits(max_connections=60, max_keepalive_connections=30),
        )
    return _HTTP_CLIENT


async def _single_flight(key: str, coro_factory: Any) -> Any:
    """Deduplicate concurrent identical async calls so only one upstream fetch runs."""
    task = _IN_FLIGHT.get(key)
    if task is not None and not task.done():
        return await task
    task = asyncio.create_task(coro_factory())
    _IN_FLIGHT[key] = task
    try:
        return await task
    finally:
        if _IN_FLIGHT.get(key) is task:
            _IN_FLIGHT.pop(key, None)


def _cache_get(key: str, ttl_seconds: float) -> Any | None:
    entry = _CACHE.get(key)
    if not entry:
        return None
    ts, val = entry
    if time.time() - ts > ttl_seconds:
        return None
    return val


def _cache_set(key: str, val: Any) -> Any:
    _CACHE[key] = (time.time(), val)
    return val


CRYPTO_UNIVERSE = [
    {"symbol": "BTCUSDT", "display": "BTC/USDT", "name": "Bitcoin", "base": 96500.0},
    {"symbol": "ETHUSDT", "display": "ETH/USDT", "name": "Ethereum", "base": 3650.0},
    {"symbol": "SOLUSDT", "display": "SOL/USDT", "name": "Solana", "base": 235.0},
    {"symbol": "BNBUSDT", "display": "BNB/USDT", "name": "BNB", "base": 710.0},
    {"symbol": "XRPUSDT", "display": "XRP/USDT", "name": "XRP", "base": 2.45},
    {"symbol": "ADAUSDT", "display": "ADA/USDT", "name": "Cardano", "base": 1.15},
    {"symbol": "AVAXUSDT", "display": "AVAX/USDT", "name": "Avalanche", "base": 48.0},
    {"symbol": "DOGEUSDT", "display": "DOGE/USDT", "name": "Dogecoin", "base": 0.42},
    {"symbol": "LINKUSDT", "display": "LINK/USDT", "name": "Chainlink", "base": 24.5},
    {"symbol": "SUIUSDT", "display": "SUI/USDT", "name": "Sui", "base": 4.1},
]

INDIA_UNIVERSE = [
    {"symbol": "NIFTY", "yahoo": "^NSEI", "name": "NIFTY 50 Index", "base": 24500.0, "step": 50.0, "is_index": True},
    {"symbol": "BANKNIFTY", "yahoo": "^NSEBANK", "name": "BANK NIFTY Index", "base": 52800.0, "step": 100.0, "is_index": True},
    {"symbol": "RELIANCE", "yahoo": "RELIANCE.NS", "name": "Reliance Industries", "base": 1310.0, "step": 20.0, "is_index": False},
    {"symbol": "TCS", "yahoo": "TCS.NS", "name": "Tata Consultancy", "base": 4280.0, "step": 50.0, "is_index": False},
    {"symbol": "HDFCBANK", "yahoo": "HDFCBANK.NS", "name": "HDFC Bank", "base": 1820.0, "step": 20.0, "is_index": False},
    {"symbol": "ICICIBANK", "yahoo": "ICICIBANK.NS", "name": "ICICI Bank", "base": 1320.0, "step": 20.0, "is_index": False},
    {"symbol": "INFY", "yahoo": "INFY.NS", "name": "Infosys", "base": 1910.0, "step": 20.0, "is_index": False},
    {"symbol": "SBIN", "yahoo": "SBIN.NS", "name": "State Bank of India", "base": 850.0, "step": 10.0, "is_index": False},
    {"symbol": "BHARTIARTL", "yahoo": "BHARTIARTL.NS", "name": "Bharti Airtel", "base": 1620.0, "step": 20.0, "is_index": False},
    {"symbol": "BAJFINANCE", "yahoo": "BAJFINANCE.NS", "name": "Bajaj Finance", "base": 6950.0, "step": 100.0, "is_index": False},
]

US_UNIVERSE = [
    {"symbol": "SPY", "yahoo": "SPY", "name": "SPDR S&P 500 ETF", "base": 602.0, "step": 5.0, "is_index": True},
    {"symbol": "QQQ", "yahoo": "QQQ", "name": "Invesco QQQ Trust", "base": 520.0, "step": 5.0, "is_index": True},
    {"symbol": "NVDA", "yahoo": "NVDA", "name": "NVIDIA Corp", "base": 142.0, "step": 5.0, "is_index": False},
    {"symbol": "AAPL", "yahoo": "AAPL", "name": "Apple Inc", "base": 242.0, "step": 5.0, "is_index": False},
    {"symbol": "MSFT", "yahoo": "MSFT", "name": "Microsoft Corp", "base": 440.0, "step": 5.0, "is_index": False},
    {"symbol": "TSLA", "yahoo": "TSLA", "name": "Tesla Inc", "base": 365.0, "step": 10.0, "is_index": False},
    {"symbol": "AMD", "yahoo": "AMD", "name": "Advanced Micro Devices", "base": 145.0, "step": 5.0, "is_index": False},
    {"symbol": "META", "yahoo": "META", "name": "Meta Platforms", "base": 610.0, "step": 10.0, "is_index": False},
    {"symbol": "AMZN", "yahoo": "AMZN", "name": "Amazon.com Inc", "base": 220.0, "step": 5.0, "is_index": False},
    {"symbol": "GOOGL", "yahoo": "GOOGL", "name": "Alphabet Inc", "base": 178.0, "step": 5.0, "is_index": False},
]

_HTTP_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
    "Accept": "application/json,text/plain,*/*",
}


def _generate_fallback_ohlcv(symbol: str, base_price: float, bars: int = 160, volatility: float = 0.022) -> list[dict[str, Any]]:
    """Deterministic fallback OHLCV generator if upstream market feeds are unreachable."""
    seed = sum(ord(c) * (idx + 1) for idx, c in enumerate(symbol))
    rng = random.Random(seed)
    price = base_price * rng.uniform(0.86, 0.98)
    drift = rng.uniform(-0.0005, 0.0018)
    now = datetime.now(timezone.utc)
    out = []
    for i in range(bars):
        dt = (now - timedelta(days=bars - i)).strftime("%Y-%m-%d")
        ret = drift + rng.gauss(0.0, volatility)
        open_p = price
        close_p = max(base_price * 0.25, open_p * (1.0 + ret))
        wick = abs(rng.gauss(0.0, volatility * 0.65))
        high_p = max(open_p, close_p) * (1.0 + wick)
        low_p = min(open_p, close_p) * (1.0 - wick)
        vol = base_price * rng.uniform(800, 4500) * (1.5 if abs(ret) > volatility else 1.0)
        out.append(
            {
                "time": dt,
                "open": round(open_p, 4),
                "high": round(high_p, 4),
                "low": round(low_p, 4),
                "close": round(close_p, 4),
                "volume": round(vol, 2),
            }
        )
        price = close_p
    return out


async def _fetch_binance_klines(symbol: str, interval: str = "1d", limit: int = 160) -> tuple[list[dict[str, Any]], str]:
    cache_key = f"binance_klines:{symbol}:{interval}:{limit}"
    cached = _cache_get(cache_key, 300)
    if cached is not None:
        return cached

    endpoints = [
        "https://data-api.binance.vision/api/v3/klines",
        "https://api.binance.com/api/v3/klines",
    ]
    client = _get_http_client()
    for url in endpoints:
        try:
            resp = await client.get(url, params={"symbol": symbol, "interval": interval, "limit": limit})
            if resp.status_code == 200:
                raw = resp.json()
                if isinstance(raw, list) and len(raw) >= 20:
                    bars = []
                    for k in raw:
                        ts = datetime.fromtimestamp(k[0] / 1000.0, tz=timezone.utc)
                        t_str = ts.strftime("%Y-%m-%d %H:%M") if interval != "1d" else ts.strftime("%Y-%m-%d")
                        bars.append(
                            {
                                "time": t_str,
                                "open": float(k[1]),
                                "high": float(k[2]),
                                "low": float(k[3]),
                                "close": float(k[4]),
                                "volume": float(k[5]),
                            }
                        )
                    return _cache_set(cache_key, (bars, "live"))
        except Exception:
            continue

    # Fallback 1: OKX public spot candles (works globally on cloud IPs)
    okx_inst = symbol.replace("USDT", "-USDT") if symbol.endswith("USDT") else symbol
    okx_bar = {"1h": "1H", "4h": "4H", "1d": "1D"}.get(interval, "1D")
    try:
        resp = await client.get(
            "https://www.okx.com/api/v5/market/candles",
            params={"instId": okx_inst, "bar": okx_bar, "limit": str(min(limit, 300))},
            timeout=5.0,
        )
        if resp.status_code == 200:
            raw_okx = resp.json().get("data", [])
            if isinstance(raw_okx, list) and len(raw_okx) >= 20:
                bars = []
                for k in reversed(raw_okx):
                    ts = datetime.fromtimestamp(int(k[0]) / 1000.0, tz=timezone.utc)
                    t_str = ts.strftime("%Y-%m-%d %H:%M") if interval != "1d" else ts.strftime("%Y-%m-%d")
                    bars.append(
                        {
                            "time": t_str,
                            "open": float(k[1]),
                            "high": float(k[2]),
                            "low": float(k[3]),
                            "close": float(k[4]),
                            "volume": float(k[5]),
                        }
                    )
                return _cache_set(cache_key, (bars, "live"))
    except Exception:
        pass

    # Fallback 2 via Yahoo Finance crypto pair e.g. BTC-USD
    base_sym = symbol.replace("USDT", "-USD")
    bars, src = await _fetch_yahoo_ohlcv(base_sym, range_str="1y" if limit > 200 else "6mo", interval="1d")
    if src == "live":
        return _cache_set(cache_key, (bars, "live"))

    meta = next((c for c in CRYPTO_UNIVERSE if c["symbol"] == symbol), None)
    base_px = meta["base"] if meta else 100.0
    return _cache_set(cache_key, (_generate_fallback_ohlcv(symbol, base_px, limit, 0.032), "simulated_fallback"))


async def _fetch_binance_perp_metrics() -> dict[str, dict[str, Any]]:
    """Fetch funding rates, mark prices & 24h OI change across Binance USDT-M perpetuals."""
    cached = _cache_get("binance_perp_metrics", 180)
    if cached is not None:
        return cached

    async def _load() -> dict[str, dict[str, Any]]:
        result: dict[str, dict[str, Any]] = {}
        client = _get_http_client()
        try:
            resp = await client.get("https://fapi.binance.com/fapi/v1/premiumIndex", timeout=3.5)
            if resp.status_code == 200:
                for row in resp.json():
                    sym = row.get("symbol", "")
                    if sym.endswith("USDT"):
                        rate = float(row.get("lastFundingRate") or 0.0) * 100.0
                        result[sym] = {
                            "funding_rate_pct": round(rate, 4),
                            "mark_price": float(row.get("markPrice") or 0.0),
                        }
        except Exception:
            pass

        async def _get_perp_extra(sym: str) -> None:
            try:
                rh, rls, rtk = await asyncio.gather(
                    client.get(
                        "https://fapi.binance.com/futures/data/openInterestHist",
                        params={"symbol": sym, "period": "1d", "limit": 2},
                        timeout=3.0,
                    ),
                    client.get(
                        "https://fapi.binance.com/futures/data/topLongShortPositionRatio",
                        params={"symbol": sym, "period": "1d", "limit": 1},
                        timeout=3.0,
                    ),
                    client.get(
                        "https://fapi.binance.com/futures/data/takerlongshortRatio",
                        params={"symbol": sym, "period": "1d", "limit": 1},
                        timeout=3.0,
                    ),
                    return_exceptions=True,
                )
                entry = result.setdefault(sym, {})
                if not isinstance(rh, Exception) and rh.status_code == 200:
                    hist = rh.json()
                    if isinstance(hist, list) and len(hist) >= 1:
                        curr_oi = float(hist[-1].get("sumOpenInterest") or 0.0)
                        entry["open_interest"] = round(curr_oi, 2)
                        if len(hist) >= 2:
                            prev_oi = float(hist[-2].get("sumOpenInterest") or 0.0)
                            if prev_oi > 0:
                                entry["oi_change_pct"] = round((curr_oi - prev_oi) / prev_oi * 100.0, 2)
                if not isinstance(rls, Exception) and rls.status_code == 200:
                    ls = rls.json()
                    if isinstance(ls, list) and ls:
                        entry["whale_ls_ratio"] = round(float(ls[-1].get("longShortRatio") or 1.0), 2)
                        entry["whale_long_pct"] = round(float(ls[-1].get("longAccount") or 0.5) * 100.0, 1)
                if not isinstance(rtk, Exception) and rtk.status_code == 200:
                    tk = rtk.json()
                    if isinstance(tk, list) and tk:
                        entry["taker_buy_sell_ratio"] = round(float(tk[-1].get("buySellRatio") or 1.0), 2)
            except Exception:
                pass

        if result:
            await asyncio.gather(*[_get_perp_extra(c["symbol"]) for c in CRYPTO_UNIVERSE])
            return _cache_set("binance_perp_metrics", result)

        # Fallback: OKX Public Swap OI + Funding Rates (when Binance Futures is geo-blocked)
        try:
            oi_resp = await client.get(
                "https://www.okx.com/api/v5/public/open-interest",
                params={"instType": "SWAP"},
                timeout=4.0,
            )
            oi_map: dict[str, float] = {}
            if oi_resp.status_code == 200:
                for row in oi_resp.json().get("data", []):
                    inst_id = row.get("instId", "")
                    if inst_id.endswith("-USDT-SWAP"):
                        sym_key = inst_id.replace("-USDT-SWAP", "USDT")
                        oi_map[sym_key] = round(float(row.get("oiCcy") or 0.0), 2)

            async def _okx_fund(c_sym: str) -> None:
                base = c_sym.replace("USDT", "")
                try:
                    fr = await client.get(
                        "https://www.okx.com/api/v5/public/funding-rate",
                        params={"instId": f"{base}-USDT-SWAP"},
                        timeout=3.5,
                    )
                    if fr.status_code == 200:
                        arr = fr.json().get("data", [])
                        if arr:
                            rate = float(arr[0].get("fundingRate") or 0.0) * 100.0
                            entry = result.setdefault(c_sym, {})
                            entry["funding_rate_pct"] = round(rate, 4)
                            if c_sym in oi_map:
                                entry["open_interest"] = oi_map[c_sym]
                except Exception:
                    pass

            await asyncio.gather(*[_okx_fund(c["symbol"]) for c in CRYPTO_UNIVERSE])
        except Exception:
            pass

        return _cache_set("binance_perp_metrics", result)

    return await _single_flight("sf:binance_perp_metrics", _load)


async def _fetch_yahoo_ohlcv(yahoo_symbol: str, range_str: str = "6mo", interval: str = "1d") -> tuple[list[dict[str, Any]], str]:
    cache_key = f"yahoo_ohlcv:{yahoo_symbol}:{range_str}:{interval}"
    cached = _cache_get(cache_key, 45)
    if cached is not None:
        return cached

    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{yahoo_symbol}"
    client = _get_http_client()
    try:
        resp = await client.get(url, params={"range": range_str, "interval": interval})
        if resp.status_code == 200:
            data = resp.json()
            res = data.get("chart", {}).get("result", [])
            if res:
                item = res[0]
                meta = item.get("meta", {})
                timestamps = item.get("timestamp", [])
                quote = item.get("indicators", {}).get("quote", [{}])[0]
                opens = quote.get("open", [])
                highs = quote.get("high", [])
                lows = quote.get("low", [])
                closes = quote.get("close", [])
                vols = quote.get("volume", [])
                bars = []
                for i, ts in enumerate(timestamps):
                    c = closes[i] if i < len(closes) else None
                    if c is None:
                        continue
                    dt = datetime.fromtimestamp(ts, tz=timezone.utc)
                    t_str = dt.strftime("%Y-%m-%d %H:%M") if interval in ("15m", "1h", "60m") else dt.strftime("%Y-%m-%d")
                    bars.append(
                        {
                            "time": t_str,
                            "open": float(opens[i] if opens[i] is not None else c),
                            "high": float(highs[i] if highs[i] is not None else c),
                            "low": float(lows[i] if lows[i] is not None else c),
                            "close": float(c),
                            "volume": float(vols[i] if i < len(vols) and vols[i] is not None else 0.0),
                        }
                    )
                reg_px = meta.get("regularMarketPrice")
                if bars and reg_px is not None and float(reg_px) > 0:
                    reg_f = float(reg_px)
                    bars[-1]["close"] = reg_f
                    bars[-1]["high"] = max(bars[-1]["high"], reg_f)
                    bars[-1]["low"] = min(bars[-1]["low"], reg_f)
                if len(bars) >= 15:
                    return _cache_set(cache_key, (bars, "live"))
    except Exception:
        pass

    # Fallback deterministic bars
    all_meta = INDIA_UNIVERSE + US_UNIVERSE
    meta = next((m for m in all_meta if m["yahoo"] == yahoo_symbol or m["symbol"] == yahoo_symbol), None)
    base_px = meta["base"] if meta else 200.0
    return _cache_set(cache_key, (_generate_fallback_ohlcv(yahoo_symbol, base_px, 160, 0.016), "simulated_fallback"))


def resolve_symbol(symbol: str, market: str | None = None) -> dict[str, Any]:
    """Normalize symbol and resolve market metadata."""
    sym = symbol.strip().upper()
    if market == "crypto" or sym.endswith("USDT"):
        if not sym.endswith("USDT"):
            sym = f"{sym}USDT"
        meta = next((c for c in CRYPTO_UNIVERSE if c["symbol"] == sym), None)
        return {
            "market": "crypto",
            "symbol": sym,
            "display": meta["display"] if meta else sym.replace("USDT", "/USDT"),
            "name": meta["name"] if meta else sym,
            "currency": "USD",
            "step": 1.0,
        }

    ind = next((m for m in INDIA_UNIVERSE if m["symbol"] == sym or m["yahoo"] == sym), None)
    if ind or market == "india" or sym.endswith(".NS"):
        yahoo = ind["yahoo"] if ind else (sym if sym.endswith(".NS") or sym.startswith("^") else f"{sym}.NS")
        clean = ind["symbol"] if ind else sym.replace(".NS", "")
        return {
            "market": "india",
            "symbol": clean,
            "yahoo": yahoo,
            "display": clean,
            "name": ind["name"] if ind else clean,
            "currency": "INR",
            "step": ind["step"] if ind else 20.0,
            "is_index": ind["is_index"] if ind else False,
        }

    us = next((m for m in US_UNIVERSE if m["symbol"] == sym), None)
    return {
        "market": "us",
        "symbol": sym,
        "yahoo": sym,
        "display": sym,
        "name": us["name"] if us else sym,
        "currency": "USD",
        "step": us["step"] if us else 5.0,
        "is_index": us["is_index"] if us else False,
    }


async def analyze_single_asset(symbol: str, market: str | None = None, timeframe: str = "1d") -> dict[str, Any]:
    """Fetch OHLCV + compute full technical indicators + AI Quant Score + Trade Plan."""
    meta = resolve_symbol(symbol, market)
    mkt = meta["market"]

    tf_map_crypto = {"1h": ("1h", 160), "4h": ("4h", 160), "1d": ("1d", 160)}
    tf_map_yahoo = {"1h": ("1mo", "1h"), "4h": ("3mo", "1h"), "1d": ("6mo", "1d")}

    derivs: dict[str, Any] = {}
    if mkt == "crypto":
        interval, limit = tf_map_crypto.get(timeframe, ("1d", 160))
        ohlcv, data_source = await _fetch_binance_klines(meta["symbol"], interval=interval, limit=limit)
        perp_map = await _fetch_binance_perp_metrics()
        perp = perp_map.get(meta["symbol"], {})
        if perp:
            fr = perp.get("funding_rate_pct")
            derivs["funding_rate_pct"] = fr
            if fr is not None:
                derivs["funding_apr_pct"] = round(fr * 3.0 * 365.0, 2)
            derivs["mark_price"] = perp.get("mark_price")
            derivs["open_interest"] = perp.get("open_interest")
            derivs["whale_ls_ratio"] = perp.get("whale_ls_ratio")
            derivs["whale_long_pct"] = perp.get("whale_long_pct")
            derivs["taker_buy_sell_ratio"] = perp.get("taker_buy_sell_ratio")
            if perp.get("oi_change_pct") is not None:
                derivs["oi_change_pct"] = perp["oi_change_pct"]
                derivs["buildup"] = classify_oi_buildup(0.0, perp["oi_change_pct"])
    else:
        rng, ivl = tf_map_yahoo.get(timeframe, ("6mo", "1d"))
        ohlcv, data_source = await _fetch_yahoo_ohlcv(meta["yahoo"], range_str=rng, interval=ivl)

    ind = compute_indicators(ohlcv)
    snap = ind["snapshot"]

    # Synchronize spot price & 24h change with live ticker feeds so every screen matches real exchange quotes
    if mkt == "crypto":
        ticks_cached = _cache_get("live_crypto_ticks_5s", 5)
        if ticks_cached is None:
            ticks_cached = await _single_flight("sf:crypto_ticks_5s", fetch_live_crypto_ticks)
            if ticks_cached:
                _cache_set("live_crypto_ticks_5s", ticks_cached)
        live_t = next((t for t in (ticks_cached or []) if t["symbol"] == meta["symbol"]), None)
        if live_t and live_t.get("price", 0) > 0:
            snap["price"] = round(float(live_t["price"]), 4)
            snap["change_pct"] = round(float(live_t["change_pct"]), 2)
    elif mkt == "india" and meta["symbol"] in ("NIFTY", "BANKNIFTY"):
        nse_meta = await _fetch_nse_sectors_and_vix()
        idx_key = "NIFTY 50" if meta["symbol"] == "NIFTY" else "NIFTY BANK"
        idx_live = nse_meta.get("indices_map", {}).get(idx_key)
        if idx_live and idx_live.get("last", 0) > 0:
            snap["price"] = round(float(idx_live["last"]), 2)
            snap["change_pct"] = round(float(idx_live["change_pct"]), 2)

    if mkt == "crypto":
        mp = derivs.get("mark_price")
        if mp and snap["price"] > 0:
            derivs["basis_pct"] = round((mp - snap["price"]) / snap["price"] * 100.0, 3)
        if derivs.get("oi_change_pct") is not None:
            derivs["buildup"] = classify_oi_buildup(snap["change_pct"], derivs["oi_change_pct"])
            derivs["oi_source"] = "live_binance_futures"
    elif mkt == "india":
        nse_oi = await _fetch_nse_oi_spurts()
        spurt = nse_oi.get(meta["symbol"])
        if spurt:
            derivs["open_interest"] = spurt["latest_oi"]
            derivs["oi_change_pct"] = spurt["oi_change_pct"]
            derivs["buildup"] = classify_oi_buildup(snap["change_pct"], spurt["oi_change_pct"])
            derivs["oi_source"] = "live_nse_oi_spurts"
        else:
            # Fallback buildup proxy for symbols not in top NSE spurts list
            seed = sum(ord(c) for c in meta["symbol"]) + int(snap["price"]) % 97
            oi_delta_pct = round(((seed % 240) - 95) / 10.0, 2)
            derivs["oi_change_pct"] = oi_delta_pct
            derivs["buildup"] = classify_oi_buildup(snap["change_pct"], oi_delta_pct)
            derivs["oi_source"] = "rvol_proxy"
    elif mkt == "us":
        seed = sum(ord(c) for c in meta["symbol"]) + int(snap["price"]) % 97
        oi_delta_pct = round(((seed % 240) - 95) / 10.0, 2)
        if snap["change_pct"] > 0.4 and snap["rvol"] > 1.05:
            oi_delta_pct = abs(oi_delta_pct) + 2.4
        elif snap["change_pct"] < -0.4 and snap["rvol"] > 1.05:
            oi_delta_pct = abs(oi_delta_pct) + 1.8
        derivs["oi_change_pct"] = oi_delta_pct
        derivs["buildup"] = classify_oi_buildup(snap["change_pct"], oi_delta_pct)
        derivs["oi_source"] = "rvol_proxy"

    ai = score_asset(meta["symbol"], snap, derivs if derivs else None)

    return {
        "symbol": meta["symbol"],
        "display": meta["display"],
        "name": meta["name"],
        "market": mkt,
        "currency": meta["currency"],
        "timeframe": timeframe,
        "data_source": data_source,
        "snapshot": snap,
        "derivatives": derivs,
        "ai": ai,
        "series": ind["series"],
    }


async def run_screener(market: str = "all", limit: int = 24) -> dict[str, Any]:
    """Scan Crypto, India NSE/F&O, and US equities in parallel and rank by AI Score."""
    cache_key = f"screener:{market}:{limit}"
    cached = _cache_get(cache_key, 180)
    if cached is not None:
        return cached

    async def _compute() -> dict[str, Any]:
        # Pre-warm shared batch feeds once before fanning out across 30 assets
        pre_tasks = []
        if market in ("all", "crypto"):
            pre_tasks.append(_fetch_binance_perp_metrics())
        if market in ("all", "india"):
            pre_tasks.append(_fetch_nse_oi_spurts())
        if pre_tasks:
            await asyncio.gather(*pre_tasks, return_exceptions=True)

        tasks = []
        if market in ("all", "crypto"):
            for item in CRYPTO_UNIVERSE:
                tasks.append(analyze_single_asset(item["symbol"], "crypto", "1d"))
        if market in ("all", "india"):
            for item in INDIA_UNIVERSE:
                tasks.append(analyze_single_asset(item["symbol"], "india", "1d"))
        if market in ("all", "us"):
            for item in US_UNIVERSE:
                tasks.append(analyze_single_asset(item["symbol"], "us", "1d"))

        results = await asyncio.gather(*tasks, return_exceptions=True)
        rows = []
        for res in results:
            if isinstance(res, dict):
                snap = res["snapshot"]
                ai = res["ai"]
                rows.append(
                    {
                        "symbol": res["symbol"],
                        "display": res["display"],
                        "name": res["name"],
                        "market": res["market"],
                        "currency": res["currency"],
                        "data_source": res["data_source"],
                        "price": snap["price"],
                        "change_pct": snap["change_pct"],
                        "rsi_14": snap["rsi_14"],
                        "rvol": snap["rvol"],
                        "vol_zscore": snap["vol_zscore"],
                        "adx_14": snap["adx_14"],
                        "realized_vol_pct": snap["realized_vol_pct"],
                        "supertrend_dir": snap["supertrend_dir"],
                        "ai_score": ai["ai_score"],
                        "signal": ai["signal"],
                        "confidence": ai["confidence"],
                        "trade_plan": ai["trade_plan"],
                        "rationale": ai["rationale"],
                        "derivatives": res["derivatives"],
                    }
                )

        rows.sort(key=lambda r: r["ai_score"], reverse=True)
        payload = {
            "market": market,
            "count": len(rows[:limit]),
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "items": rows[:limit],
        }
        return _cache_set(cache_key, payload)

    return await _single_flight(f"sf:{cache_key}", _compute)


async def get_bootstrap_payload() -> dict[str, Any]:
    """Return overview, screener, fno, and market sessions in a single fast request."""
    screener = await run_screener("all", limit=40)
    overview = await get_market_overview()
    fno = await get_fno_overview()
    return {
        "overview": overview,
        "screener": screener,
        "fno": fno,
        "sessions": get_market_sessions(),
    }


async def get_market_overview() -> dict[str, Any]:
    """Return top-level Market Pulse across India, US, and Crypto + top AI Picks."""
    screener = await run_screener("all", limit=40)
    items = screener["items"]

    def _pick(sym: str) -> dict[str, Any] | None:
        return next((x for x in items if x["symbol"] == sym), None)

    benchmarks = [
        _pick("NIFTY"),
        _pick("BANKNIFTY"),
        _pick("SPY"),
        _pick("QQQ"),
        _pick("BTCUSDT"),
        _pick("ETHUSDT"),
    ]
    benchmarks = [b for b in benchmarks if b is not None]

    best_crypto = sorted([x for x in items if x["market"] == "crypto"], key=lambda x: x["ai_score"], reverse=True)[:4]
    best_india = sorted([x for x in items if x["market"] == "india"], key=lambda x: x["ai_score"], reverse=True)[:4]
    best_us = sorted([x for x in items if x["market"] == "us"], key=lambda x: x["ai_score"], reverse=True)[:4]

    avg_score = round(sum(x["ai_score"] for x in items) / max(len(items), 1), 1)
    bullish_count = sum(1 for x in items if "BUY" in x["signal"])
    bearish_count = sum(1 for x in items if "SELL" in x["signal"])
    regime = "Risk-On Bullish" if avg_score >= 58 else ("Risk-Off Bearish" if avg_score <= 42 else "Tactical / Rotation")

    nse_meta = await _fetch_nse_sectors_and_vix()

    return {
        "updated_at": screener["updated_at"],
        "regime": {
            "label": regime,
            "breadth_score": avg_score,
            "bullish_count": bullish_count,
            "bearish_count": bearish_count,
            "total_tracked": len(items),
        },
        "india_vix": nse_meta.get("india_vix"),
        "sectors": nse_meta.get("sectors", []),
        "benchmarks": benchmarks,
        "top_picks": {
            "crypto": best_crypto,
            "india": best_india,
            "us": best_us,
        },
    }


async def get_fno_overview() -> dict[str, Any]:
    """Build F&O & Derivatives Pulse across India F&O, Crypto Perpetuals, and US Options Underlyings."""
    screener, nse_meta = await asyncio.gather(
        run_screener("all", limit=40),
        _fetch_nse_sectors_and_vix(),
    )
    items = screener["items"]

    india_fno = [x for x in items if x["market"] == "india"]
    crypto_perps = [x for x in items if x["market"] == "crypto"]
    us_opts = [x for x in items if x["market"] == "us"]

    buildup_groups = {
        "Long Buildup": [],
        "Short Covering": [],
        "Short Buildup": [],
        "Long Unwinding": [],
    }
    for row in india_fno + us_opts:
        b = row.get("derivatives", {}).get("buildup", "Long Buildup")
        if b in buildup_groups:
            buildup_groups[b].append(row)

    return {
        "updated_at": screener["updated_at"],
        "india_vix": nse_meta.get("india_vix"),
        "sectors": nse_meta.get("sectors", []),
        "buildup_matrix": buildup_groups,
        "india_fno": india_fno,
        "crypto_perps": crypto_perps,
        "us_derivatives": us_opts,
    }


def _fetch_nse_sectors_and_vix_sync() -> dict[str, Any]:
    """Fetch India VIX, major NSE sectoral indices, and benchmark NIFTY/BANKNIFTY quotes."""
    wanted_sectors = {
        "NIFTY BANK",
        "NIFTY IT",
        "NIFTY AUTO",
        "NIFTY PHARMA",
        "NIFTY METAL",
        "NIFTY FMCG",
        "NIFTY ENERGY",
        "NIFTY FIN SERVICE",
    }
    wanted_all = wanted_sectors | {"INDIA VIX", "NIFTY 50"}
    try:
        s = _nse_session()
        headers = {"Referer": "https://www.nseindia.com/", "Accept": "application/json"}
        r = s.get("https://www.nseindia.com/api/allIndices", headers=headers, timeout=8)
        if r.status_code == 200:
            india_vix = None
            sectors = []
            indices_map: dict[str, dict[str, Any]] = {}
            for row in r.json().get("data", []):
                name = row.get("index")
                if name not in wanted_all:
                    continue
                item = {
                    "name": name,
                    "last": round(float(row.get("last") or 0), 2),
                    "prev_close": round(float(row.get("previousClose") or row.get("last") or 0), 2),
                    "change": round(float(row.get("variation") or 0), 2),
                    "change_pct": round(float(row.get("percentChange") or 0), 2),
                }
                indices_map[name] = item
                if name == "INDIA VIX":
                    india_vix = item
                elif name in wanted_sectors:
                    sectors.append(item)
            sectors.sort(key=lambda x: x["change_pct"], reverse=True)
            return {"india_vix": india_vix, "sectors": sectors, "indices_map": indices_map}
    except Exception:
        pass
    return {"india_vix": None, "sectors": [], "indices_map": {}}


async def _fetch_nse_sectors_and_vix() -> dict[str, Any]:
    cached = _cache_get("nse_sectors_vix", 180)
    if cached is not None:
        return cached

    async def _load() -> dict[str, Any]:
        data = await asyncio.to_thread(_fetch_nse_sectors_and_vix_sync)
        if data.get("sectors") or data.get("india_vix"):
            return _cache_set("nse_sectors_vix", data)
        return data

    return await _single_flight("sf:nse_sectors_vix", _load)


async def run_backtest_for_symbol(symbol: str, market: str | None = None, strategy: str = "ai_composite") -> dict[str, Any]:
    """Fetch up to 1 year of daily bars and run historical strategy backtest."""
    meta = resolve_symbol(symbol, market)
    if meta["market"] == "crypto":
        ohlcv, data_source = await _fetch_binance_klines(meta["symbol"], interval="1d", limit=365)
    else:
        ohlcv, data_source = await _fetch_yahoo_ohlcv(meta["yahoo"], range_str="1y", interval="1d")

    bt = run_strategy_backtest(ohlcv, strategy=strategy)
    return {
        "symbol": meta["symbol"],
        "display": meta["display"],
        "name": meta["name"],
        "market": meta["market"],
        "currency": meta["currency"],
        "data_source": data_source,
        **bt,
    }


def _nse_session() -> cffi_req.Session:
    """Return a cached curl_cffi browser-impersonated NSE session with warmed cookies."""
    cached = _cache_get("nse_cffi_session", 240)
    if cached is not None:
        return cached
    s = cffi_req.Session(impersonate="chrome")
    s.get("https://www.nseindia.com/option-chain", timeout=8)
    return _cache_set("nse_cffi_session", s)


def _fetch_nse_oi_spurts_sync() -> dict[str, dict[str, Any]]:
    """Fetch live NSE F&O OI spurts across underlyings."""
    try:
        s = _nse_session()
        headers = {"Referer": "https://www.nseindia.com/", "Accept": "application/json"}
        r = s.get("https://www.nseindia.com/api/live-analysis-oi-spurts-underlyings", headers=headers, timeout=8)
        if r.status_code == 200:
            out: dict[str, dict[str, Any]] = {}
            for row in r.json().get("data", []):
                sym = row.get("symbol")
                if sym:
                    out[sym] = {
                        "latest_oi": float(row.get("latestOI") or 0),
                        "oi_change_pct": float(row.get("avgInOI") or 0),
                        "change_in_oi": float(row.get("changeInOI") or 0),
                    }
            if out:
                return out
    except Exception:
        pass
    return {}


async def _fetch_nse_oi_spurts() -> dict[str, dict[str, Any]]:
    cached = _cache_get("nse_oi_spurts", 180)
    if cached is not None:
        return cached

    async def _load() -> dict[str, dict[str, Any]]:
        data = await asyncio.to_thread(_fetch_nse_oi_spurts_sync)
        if data:
            return _cache_set("nse_oi_spurts", data)
        return {}

    return await _single_flight("sf:nse_oi_spurts", _load)


def _try_nse_option_chain_sync(symbol: str, expiry: str | None = None) -> dict[str, Any] | None:
    """Fetch live NSE India v3 option chain using curl_cffi browser TLS profile."""
    is_idx = symbol in ("NIFTY", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY")
    oc_type = "Indices" if is_idx else "Equity"
    headers = {"Referer": "https://www.nseindia.com/option-chain", "Accept": "application/json"}
    try:
        s = _nse_session()
        ci_resp = s.get(
            "https://www.nseindia.com/api/option-chain-contract-info",
            params={"symbol": symbol},
            headers=headers,
            timeout=8,
        )
        if ci_resp.status_code != 200:
            return None
        expiries = ci_resp.json().get("expiryDates") or []
        if not expiries:
            return None
        chosen_exp = expiry if expiry in expiries else expiries[0]
        oc_resp = s.get(
            "https://www.nseindia.com/api/option-chain-v3",
            params={"type": oc_type, "symbol": symbol, "expiry": chosen_exp},
            headers=headers,
            timeout=8,
        )
        if oc_resp.status_code == 200:
            payload = oc_resp.json()
            records = payload.get("records", {})
            data = records.get("data", [])
            spot = float(records.get("underlyingValue") or 0)
            if data and spot > 0:
                return {
                    "spot": spot,
                    "expiries": expiries[:6],
                    "selected_expiry": chosen_exp,
                    "rows": data,
                    "source": "live_nse",
                }
    except Exception:
        pass
    return None


async def _try_nse_option_chain(symbol: str, expiry: str | None = None) -> dict[str, Any] | None:
    cache_key = f"nse_oc:{symbol}:{expiry or 'nearest'}"
    cached = _cache_get(cache_key, 8)
    if cached is not None:
        return cached
    res = await asyncio.to_thread(_try_nse_option_chain_sync, symbol, expiry)
    if res:
        return _cache_set(cache_key, res)
    return None


async def _try_deribit_option_chain(symbol: str, expiry: str | None = None) -> dict[str, Any] | None:
    """Fetch live BTC or ETH option chain from Deribit's public REST API."""
    ccy = symbol.replace("USDT", "").upper()
    if ccy not in ("BTC", "ETH"):
        return None
    cache_key = f"deribit_oc:{ccy}"
    raw_list = _cache_get(cache_key, 8)
    if raw_list is None:
        try:
            client = _get_http_client()
            r = await client.get(
                "https://www.deribit.com/api/v2/public/get_book_summary_by_currency",
                params={"currency": ccy, "kind": "option"},
                timeout=7.0,
            )
            if r.status_code == 200:
                raw_list = r.json().get("result", [])
                if raw_list:
                    _cache_set(cache_key, raw_list)
        except Exception:
            return None
    if not raw_list:
        return None

    # Parse instrument_name e.g. BTC-9DEC26-41000-P
    by_exp: dict[str, dict[float, dict[str, Any]]] = defaultdict(dict)
    exp_dates: dict[str, datetime] = {}
    spot = 0.0

    for item in raw_list:
        name = item.get("instrument_name", "")
        parts = name.split("-")
        if len(parts) != 4:
            continue
        _, exp_code, strike_str, cp = parts
        try:
            strike = float(strike_str)
            exp_dt = datetime.strptime(exp_code, "%d%b%y").replace(tzinfo=timezone.utc)
        except ValueError:
            continue
        exp_iso = exp_dt.strftime("%Y-%m-%d")
        exp_dates[exp_iso] = exp_dt
        u_px = float(item.get("underlying_price") or item.get("estimated_delivery_price") or 0.0)
        if u_px > 0:
            spot = u_px
        mark_usd = float(item.get("mark_price") or item.get("mid_price") or 0.0) * (u_px or spot)
        iv_dec = float(item.get("mark_iv") or 0.0) / 100.0
        oi = float(item.get("open_interest") or 0.0)
        vol = float(item.get("volume") or 0.0)

        row = by_exp[exp_iso].setdefault(strike, {"strike": strike})
        if cp == "C":
            row.update({"call_oi": oi, "call_chg_oi": 0.0, "call_volume": vol, "call_iv": iv_dec, "call_ltp": round(mark_usd, 2)})
        else:
            row.update({"put_oi": oi, "put_chg_oi": 0.0, "put_volume": vol, "put_iv": iv_dec, "put_ltp": round(mark_usd, 2)})

    if not by_exp or spot <= 0:
        return None

    # Keep expiries with >= 8 strikes, compute total OI per expiry
    exp_oi: dict[str, float] = {}
    for exp_iso, strikes_map in by_exp.items():
        if len(strikes_map) >= 8:
            exp_oi[exp_iso] = sum(
                float(r.get("call_oi") or 0) + float(r.get("put_oi") or 0) for r in strikes_map.values()
            )
    sorted_exps = sorted(exp_oi.keys())[:8]
    if not sorted_exps:
        sorted_exps = sorted(by_exp.keys())[:6]

    if expiry and expiry in sorted_exps:
        chosen_exp = expiry
    else:
        # Pick the nearest expiry that has meaningful liquidity (>= 10% of peak expiry OI)
        peak_oi = max(exp_oi.values(), default=0.0)
        liquid_exps = [e for e in sorted_exps if exp_oi.get(e, 0.0) >= max(10.0, peak_oi * 0.10)]
        chosen_exp = liquid_exps[0] if liquid_exps else sorted_exps[0]

    rows = sorted(by_exp[chosen_exp].values(), key=lambda x: x["strike"])
    dte = max(1.0, float((exp_dates[chosen_exp] - datetime.now(timezone.utc)).total_seconds() / 86400.0))
    return {"spot": spot, "expiries": sorted_exps, "selected_expiry": chosen_exp, "dte_days": dte, "rows": rows}


async def fetch_live_crypto_ticks() -> list[dict[str, Any]]:
    """Fetch real-time 24hr spot prices & % changes for all tracked crypto pairs (uncached)."""
    symbols = [c["symbol"] for c in CRYPTO_UNIVERSE]
    endpoints = [
        "https://data-api.binance.vision/api/v3/ticker/24hr",
        "https://api.binance.com/api/v3/ticker/24hr",
    ]
    import json
    params = {"symbols": json.dumps(symbols, separators=(",", ":"))}
    client = _get_http_client()
    for url in endpoints:
        try:
            r = await client.get(url, params=params, timeout=3.5)
            if r.status_code == 200:
                data = r.json()
                if isinstance(data, list) and len(data) > 0:
                    return [
                        {
                            "symbol": row["symbol"],
                            "market": "crypto",
                            "price": float(row["lastPrice"]),
                            "change_pct": round(float(row["priceChangePercent"]), 2),
                            "high_24h": float(row["highPrice"]),
                            "low_24h": float(row["lowPrice"]),
                            "volume_quote": float(row["quoteVolume"]),
                        }
                        for row in data
                    ]
        except Exception:
            continue

    # Global fallback: OKX Spot Tickers (works on Singapore/US cloud servers)
    wanted_okx = {f"{s.replace('USDT', '')}-USDT": s for s in symbols}
    try:
        r = await client.get("https://www.okx.com/api/v5/market/tickers", params={"instType": "SPOT"}, timeout=4.5)
        if r.status_code == 200:
            ticks = []
            for row in r.json().get("data", []):
                sym = wanted_okx.get(row.get("instId", ""))
                if not sym:
                    continue
                last_px = float(row.get("last") or 0.0)
                open_px = float(row.get("open24h") or last_px)
                chg = ((last_px - open_px) / open_px * 100.0) if open_px > 0 else 0.0
                ticks.append(
                    {
                        "symbol": sym,
                        "market": "crypto",
                        "price": last_px,
                        "change_pct": round(chg, 2),
                        "high_24h": float(row.get("high24h") or last_px),
                        "low_24h": float(row.get("low24h") or last_px),
                        "volume_quote": float(row.get("volCcy24h") or 0.0),
                    }
                )
            if ticks:
                return ticks
    except Exception:
        pass
    # Global fallback 2: Kraken Public Spot Tickers (immune to Singapore/US Binance blocks)
    kraken_pairs = {
        "XXBTZUSD": "BTCUSDT",
        "XETHZUSD": "ETHUSDT",
        "SOLUSD": "SOLUSDT",
        "BNBUSD": "BNBUSDT",
        "XXRPZUSD": "XRPUSDT",
        "ADAUSD": "ADAUSDT",
        "AVAXUSD": "AVAXUSDT",
        "XDGUSD": "DOGEUSDT",
        "LINKUSD": "LINKUSDT",
        "SUIUSD": "SUIUSDT",
    }
    try:
        rk = await client.get(
            "https://api.kraken.com/0/public/Ticker",
            params={"pair": "XBTUSD,ETHUSD,SOLUSD,BNBUSD,XRPUSD,ADAUSD,AVAXUSD,DOGEUSD,LINKUSD,SUIUSD"},
            timeout=4.5,
        )
        if rk.status_code == 200:
            res_map = rk.json().get("result", {})
            ticks = []
            for k_pair, sym in kraken_pairs.items():
                row = res_map.get(k_pair)
                if not row:
                    continue
                last_px = float(row["c"][0])
                open_px = float(row.get("o") or last_px)
                chg = ((last_px - open_px) / open_px * 100.0) if open_px > 0 else 0.0
                ticks.append(
                    {
                        "symbol": sym,
                        "market": "crypto",
                        "price": last_px,
                        "change_pct": round(chg, 2),
                        "high_24h": float(row["h"][1]),
                        "low_24h": float(row["l"][1]),
                        "volume_quote": float(row["v"][1]) * last_px,
                    }
                )
            if ticks:
                return ticks
    except Exception:
        pass
    return []


async def fetch_live_equity_ticks() -> list[dict[str, Any]]:
    """Fetch live quotes for open India NSE and US equities via Yahoo chart meta + NSE allIndices."""
    sess = get_market_sessions()
    ticks: list[dict[str, Any]] = []
    targets: list[dict[str, Any]] = []
    if sess["india"]["is_open"]:
        targets.extend(INDIA_UNIVERSE)
    if sess["us"]["is_open"]:
        targets.extend(US_UNIVERSE)
    if not targets:
        return ticks

    client = _get_http_client()

    async def _one(meta: dict[str, Any]) -> dict[str, Any] | None:
        try:
            r = await client.get(
                f"https://query1.finance.yahoo.com/v8/finance/chart/{meta['yahoo']}",
                params={"range": "5d", "interval": "1d"},
                timeout=3.5,
            )
            if r.status_code == 200:
                res = r.json().get("chart", {}).get("result", [])
                if res:
                    m = res[0].get("meta", {})
                    closes = [x for x in res[0].get("indicators", {}).get("quote", [{}])[0].get("close", []) if x is not None]
                    px = float(m.get("regularMarketPrice") or (closes[-1] if closes else 0))
                    if len(closes) >= 2:
                        prev = float(closes[-2]) if abs(px - float(closes[-1])) < max(0.05, px * 0.0005) else float(closes[-1])
                    else:
                        prev = float(m.get("previousClose") or m.get("chartPreviousClose") or px)
                    if px > 0:
                        chg = ((px - prev) / prev * 100.0) if prev > 0 else 0.0
                        mkt = "india" if meta["yahoo"].endswith(".NS") or meta["yahoo"].startswith("^") else "us"
                        return {
                            "symbol": meta["symbol"],
                            "market": mkt,
                            "price": round(px, 2),
                            "change_pct": round(chg, 2),
                        }
        except Exception:
            pass
        return None

    res_list = await asyncio.gather(*[_one(m) for m in targets])
    return [x for x in res_list if x is not None]


def get_market_sessions() -> dict[str, dict[str, Any]]:
    """Compute real-time open/closed market status for Crypto, India NSE, and US NYSE/NASDAQ."""
    now_utc = datetime.now(timezone.utc)
    # India IST = UTC + 5:30
    ist = now_utc + timedelta(hours=5, minutes=30)
    ist_mins = ist.hour * 60 + ist.minute
    nse_open = ist.weekday() < 5 and (9 * 60 + 15) <= ist_mins <= (15 * 60 + 30)

    # US Eastern (EST UTC-5 standard in Dec; approximate EDT/EST cleanly)
    us_et = now_utc - timedelta(hours=5)
    us_mins = us_et.hour * 60 + us_et.minute
    us_open = us_et.weekday() < 5 and (9 * 60 + 30) <= us_mins <= (16 * 60)

    return {
        "crypto": {"is_open": True, "label": "LIVE 24/7", "detail": "Binance Spot & Perps"},
        "india": {
            "is_open": nse_open,
            "label": "LIVE NSE" if nse_open else "CLOSED",
            "detail": "NSE 09:15–15:30 IST" if nse_open else "Weekend / After Hours (Last Close)",
        },
        "us": {
            "is_open": us_open,
            "label": "LIVE US" if us_open else "CLOSED",
            "detail": "NYSE/NASDAQ 09:30–16:00 ET" if us_open else "Weekend / After Hours (Last Close)",
        },
    }


def _try_yfinance_option_chain(yahoo_symbol: str, expiry: str | None = None) -> dict[str, Any] | None:
    """Attempt live US option chain via yfinance."""
    try:
        tk = yf.Ticker(yahoo_symbol)
        expiries = list(tk.options or [])
        if not expiries:
            return None
        chosen = expiry if expiry in expiries else expiries[0]
        chain = tk.option_chain(chosen)
        calls = chain.calls
        puts = chain.puts
        if calls.empty and puts.empty:
            return None

        by_strike: dict[float, dict[str, Any]] = {}
        for _, r in calls.iterrows():
            k = float(r["strike"])
            by_strike.setdefault(k, {"strike": k})
            by_strike[k].update(
                {
                    "call_oi": float(r.get("openInterest") or 0),
                    "call_chg_oi": 0.0,
                    "call_volume": float(r.get("volume") or 0),
                    "call_iv": float(r.get("impliedVolatility") or 0),
                    "call_ltp": float(r.get("lastPrice") or 0),
                }
            )
        for _, r in puts.iterrows():
            k = float(r["strike"])
            by_strike.setdefault(k, {"strike": k})
            by_strike[k].update(
                {
                    "put_oi": float(r.get("openInterest") or 0),
                    "put_chg_oi": 0.0,
                    "put_volume": float(r.get("volume") or 0),
                    "put_iv": float(r.get("impliedVolatility") or 0),
                    "put_ltp": float(r.get("lastPrice") or 0),
                }
            )
        rows = sorted(by_strike.values(), key=lambda x: x["strike"])
        return {"expiries": expiries[:6], "selected_expiry": chosen, "rows": rows, "source": "live_yahoo_options"}
    except Exception:
        return None


def _build_analytical_chain(spot: float, step: float, base_iv: float, dte_days: float, seed_val: int, ai_bias: str) -> list[dict[str, Any]]:
    """Build a realistic Black-Scholes-calibrated option chain around spot when exchange chain is unavailable."""
    atm = round(spot / step) * step
    rng = random.Random(seed_val)
    t_years = max(dte_days / 365.0, 1 / 365.0)
    rows = []

    bias_put_mult = 1.25 if "BUY" in ai_bias else (0.82 if "SELL" in ai_bias else 1.0)
    bias_call_mult = 0.85 if "BUY" in ai_bias else (1.28 if "SELL" in ai_bias else 1.0)

    for i in range(-10, 11):
        strike = round(atm + i * step, 2)
        moneyness = (strike - spot) / max(spot, 1.0)
        # Volatility smile + put skew
        smile = 0.35 * (moneyness ** 2) * 10.0
        skew = -0.18 * moneyness
        call_iv = max(0.09, min(1.2, base_iv + smile + skew))
        put_iv = max(0.09, min(1.2, call_iv + 0.014))

        cg = bs_price_and_greeks(spot, strike, t_years, 0.065, call_iv, "call")
        pg = bs_price_and_greeks(spot, strike, t_years, 0.065, put_iv, "put")

        # Realistic OI clustering near ATM and round numbers (+2/+3 steps)
        dist_weight = math.exp(-0.5 * (i / 4.2) ** 2)
        round_boost = 1.45 if (int(strike) % int(step * 5) == 0) else 1.0
        call_oi = int((45000 if i >= 0 else 12000) * dist_weight * round_boost * bias_call_mult * rng.uniform(0.75, 1.35))
        put_oi = int((45000 if i <= 0 else 12000) * dist_weight * round_boost * bias_put_mult * rng.uniform(0.75, 1.35))

        call_chg_oi = int(call_oi * rng.uniform(-0.18, 0.32))
        put_chg_oi = int(put_oi * rng.uniform(-0.15, 0.36))

        rows.append(
            {
                "strike": strike,
                "call_oi": call_oi,
                "call_chg_oi": call_chg_oi,
                "call_volume": int(call_oi * rng.uniform(0.35, 1.4)),
                "call_iv": round(call_iv, 4),
                "call_ltp": cg["price"],
                "put_oi": put_oi,
                "put_chg_oi": put_chg_oi,
                "put_volume": int(put_oi * rng.uniform(0.35, 1.4)),
                "put_iv": round(put_iv, 4),
                "put_ltp": pg["price"],
            }
        )
    return rows


async def get_option_chain_view(symbol: str, market: str | None = None, expiry: str | None = None) -> dict[str, Any]:
    """Get enriched Option Chain, Greeks, Max Pain, PCR, GEX, and AI Strategy for India or US."""
    meta = resolve_symbol(symbol, market)
    if meta["market"] == "crypto":
        asset = await analyze_single_asset(meta["symbol"], "crypto", "1d")
        spot = asset["snapshot"]["price"]
        deribit = await _try_deribit_option_chain(meta["symbol"], expiry)
        if deribit and deribit["rows"]:
            spot = deribit["spot"]
            rows = deribit["rows"]
            atm_idx = min(range(len(rows)), key=lambda i: abs(rows[i]["strike"] - spot))
            window = rows[max(0, atm_idx - 10) : atm_idx + 11]
            base_iv = max(0.30, asset["snapshot"]["realized_vol_pct"] / 100.0)
            analyzed = analyze_option_chain(
                meta["symbol"],
                spot,
                window,
                deribit["dte_days"],
                0.045,
                asset["ai"]["signal"],
                iv_rank=min(90.0, base_iv * 95.0),
                full_chain_rows=rows,
            )
            return {
                "symbol": meta["symbol"],
                "name": meta["name"],
                "market": "crypto",
                "currency": "USD",
                "data_source": "live_deribit_options",
                "selected_expiry": deribit["selected_expiry"],
                "expiries": deribit["expiries"],
                **analyzed,
            }

        step = max(round(spot * 0.015, 2), 0.1)
        if spot > 20000:
            step = 1000.0
        elif spot > 1500:
            step = 50.0
        elif spot > 100:
            step = 5.0
        base_iv = max(0.35, min(1.1, asset["snapshot"]["realized_vol_pct"] / 100.0))
        dte = 7.0
        expiries = [(datetime.now(timezone.utc) + timedelta(days=d)).strftime("%Y-%m-%d") for d in (7, 14, 30)]
        chosen_exp = expiry if expiry in expiries else expiries[0]
        raw_rows = _build_analytical_chain(spot, step, base_iv, dte, int(spot), asset["ai"]["signal"])
        analyzed = analyze_option_chain(
            meta["symbol"], spot, raw_rows, dte, 0.045, asset["ai"]["signal"], iv_rank=min(88.0, base_iv * 95.0)
        )
        return {
            "symbol": meta["symbol"],
            "name": meta["name"],
            "market": "crypto",
            "currency": "USD",
            "data_source": f"{asset['data_source']}_spot_bsm_chain",
            "selected_expiry": chosen_exp,
            "expiries": expiries,
            **analyzed,
        }

    # First get live spot & AI trend bias
    asset = await analyze_single_asset(meta["symbol"], meta["market"], "1d")
    spot = asset["snapshot"]["price"]
    base_iv = max(0.12, min(0.65, asset["snapshot"]["realized_vol_pct"] / 100.0))
    ai_bias = asset["ai"]["signal"]
    iv_rank = round(max(18.0, min(86.0, (base_iv - 0.10) / 0.40 * 100.0)), 1)

    if meta["market"] == "india":
        nse = await _try_nse_option_chain(meta["symbol"], expiry)
        if nse:
            spot = nse["spot"]
            expiries = nse["expiries"]
            chosen_exp = nse["selected_expiry"]
            filtered = list(nse["rows"])
            filtered.sort(key=lambda r: float(r.get("strikePrice") or 0))
            atm_idx = min(range(len(filtered)), key=lambda i: abs(float(filtered[i]["strikePrice"]) - spot)) if filtered else 0
            window = filtered[max(0, atm_idx - 10) : atm_idx + 11]

            def _nse_row(r: dict[str, Any]) -> dict[str, Any]:
                ce = r.get("CE") or {}
                pe = r.get("PE") or {}
                return {
                    "strike": float(r["strikePrice"]),
                    "call_oi": float(ce.get("openInterest") or 0),
                    "call_chg_oi": float(ce.get("changeinOpenInterest") or 0),
                    "call_volume": float(ce.get("totalTradedVolume") or 0),
                    "call_iv": float(ce.get("impliedVolatility") or 0) / 100.0,
                    "call_ltp": float(ce.get("lastPrice") or 0),
                    "put_oi": float(pe.get("openInterest") or 0),
                    "put_chg_oi": float(pe.get("changeinOpenInterest") or 0),
                    "put_volume": float(pe.get("totalTradedVolume") or 0),
                    "put_iv": float(pe.get("impliedVolatility") or 0) / 100.0,
                    "put_ltp": float(pe.get("lastPrice") or 0),
                }

            all_nse_rows = [_nse_row(r) for r in filtered if r.get("strikePrice") is not None]
            raw_rows = [_nse_row(r) for r in window if r.get("strikePrice") is not None]
            if raw_rows:
                try:
                    dte = max(1.0, float((datetime.strptime(chosen_exp, "%d-%b-%Y").replace(tzinfo=timezone.utc) - datetime.now(timezone.utc)).days))
                except Exception:
                    dte = 6.0
                analyzed = analyze_option_chain(
                    meta["symbol"],
                    spot,
                    raw_rows,
                    dte,
                    0.068,
                    ai_bias,
                    iv_rank,
                    full_chain_rows=all_nse_rows,
                )
                return {
                    "symbol": meta["symbol"],
                    "name": meta["name"],
                    "market": "india",
                    "currency": "INR",
                    "data_source": "live_nse",
                    "selected_expiry": chosen_exp,
                    "expiries": expiries,
                    **analyzed,
                }

        # Fallback: live spot from Yahoo + Black-Scholes analytical chain
        expiries = [(datetime.now(timezone.utc) + timedelta(days=d)).strftime("%Y-%m-%d") for d in (5, 12, 19, 26)]
        chosen_exp = expiry if expiry in expiries else expiries[0]
        dte = float((datetime.strptime(chosen_exp, "%Y-%m-%d").replace(tzinfo=timezone.utc) - datetime.now(timezone.utc)).days or 5)
        raw_rows = _build_analytical_chain(spot, meta["step"], base_iv, max(2.0, dte), int(spot), ai_bias)
        analyzed = analyze_option_chain(meta["symbol"], spot, raw_rows, max(2.0, dte), 0.068, ai_bias, iv_rank)
        return {
            "symbol": meta["symbol"],
            "name": meta["name"],
            "market": "india",
            "currency": "INR",
            "data_source": f"{asset['data_source']}_spot_bsm_chain",
            "selected_expiry": chosen_exp,
            "expiries": expiries,
            **analyzed,
        }

    # US Options via yfinance
    yf_opt = await asyncio.to_thread(_try_yfinance_option_chain, meta["yahoo"], expiry)
    if yf_opt and yf_opt["rows"]:
        rows = yf_opt["rows"]
        atm_idx = min(range(len(rows)), key=lambda i: abs(rows[i]["strike"] - spot))
        window = rows[max(0, atm_idx - 10) : atm_idx + 11]
        chosen_exp = yf_opt["selected_expiry"]
        try:
            dte = max(1.0, float((datetime.strptime(chosen_exp, "%Y-%m-%d").replace(tzinfo=timezone.utc) - datetime.now(timezone.utc)).days))
        except Exception:
            dte = 10.0
        analyzed = analyze_option_chain(
            meta["symbol"],
            spot,
            window,
            dte,
            0.045,
            ai_bias,
            iv_rank,
            full_chain_rows=rows,
        )
        return {
            "symbol": meta["symbol"],
            "name": meta["name"],
            "market": "us",
            "currency": "USD",
            "data_source": "live_yahoo_options",
            "selected_expiry": chosen_exp,
            "expiries": yf_opt["expiries"],
            **analyzed,
        }

    expiries = [(datetime.now(timezone.utc) + timedelta(days=d)).strftime("%Y-%m-%d") for d in (7, 14, 28)]
    chosen_exp = expiry if expiry in expiries else expiries[0]
    raw_rows = _build_analytical_chain(spot, meta["step"], base_iv, 7.0, int(spot), ai_bias)
    analyzed = analyze_option_chain(meta["symbol"], spot, raw_rows, 7.0, 0.045, ai_bias, iv_rank)
    return {
        "symbol": meta["symbol"],
        "name": meta["name"],
        "market": "us",
        "currency": "USD",
        "data_source": f"{asset['data_source']}_spot_bsm_chain",
        "selected_expiry": chosen_exp,
        "expiries": expiries,
        **analyzed,
    }


# Heavyweight Index Constituents for Real-Time Pullers & Draggers Analysis
INDEX_CONSTITUENTS: dict[str, dict[str, Any]] = {
    "NIFTY": {
        "market": "india",
        "currency": "INR",
        "lot_size": 75,
        "name": "NIFTY 50 Index",
        "constituents": [
            {"symbol": "HDFCBANK", "yahoo": "HDFCBANK.NS", "name": "HDFC Bank", "weight": 12.6},
            {"symbol": "ICICIBANK", "yahoo": "ICICIBANK.NS", "name": "ICICI Bank", "weight": 8.5},
            {"symbol": "RELIANCE", "yahoo": "RELIANCE.NS", "name": "Reliance Industries", "weight": 8.3},
            {"symbol": "INFY", "yahoo": "INFY.NS", "name": "Infosys", "weight": 5.8},
            {"symbol": "BHARTIARTL", "yahoo": "BHARTIARTL.NS", "name": "Bharti Airtel", "weight": 4.2},
            {"symbol": "LT", "yahoo": "LT.NS", "name": "Larsen & Toubro", "weight": 4.0},
            {"symbol": "ITC", "yahoo": "ITC.NS", "name": "ITC Ltd", "weight": 4.0},
            {"symbol": "TCS", "yahoo": "TCS.NS", "name": "Tata Consultancy", "weight": 3.8},
            {"symbol": "AXISBANK", "yahoo": "AXISBANK.NS", "name": "Axis Bank", "weight": 3.1},
            {"symbol": "SBIN", "yahoo": "SBIN.NS", "name": "State Bank of India", "weight": 3.0},
            {"symbol": "KOTAKBANK", "yahoo": "KOTAKBANK.NS", "name": "Kotak Mahindra Bank", "weight": 2.6},
            {"symbol": "M&M", "yahoo": "M&M.NS", "name": "Mahindra & Mahindra", "weight": 2.3},
            {"symbol": "BAJFINANCE", "yahoo": "BAJFINANCE.NS", "name": "Bajaj Finance", "weight": 2.1},
            {"symbol": "HINDUNILVR", "yahoo": "HINDUNILVR.NS", "name": "Hindustan Unilever", "weight": 2.0},
            {"symbol": "SUNPHARMA", "yahoo": "SUNPHARMA.NS", "name": "Sun Pharma", "weight": 1.8},
            {"symbol": "NTPC", "yahoo": "NTPC.NS", "name": "NTPC Ltd", "weight": 1.6},
            {"symbol": "MARUTI", "yahoo": "MARUTI.NS", "name": "Maruti Suzuki", "weight": 1.5},
            {"symbol": "TATAMOTORS", "yahoo": "TATAMOTORS.NS", "name": "Tata Motors", "weight": 1.5},
        ],
    },
    "BANKNIFTY": {
        "market": "india",
        "currency": "INR",
        "lot_size": 30,
        "name": "BANK NIFTY Index",
        "constituents": [
            {"symbol": "HDFCBANK", "yahoo": "HDFCBANK.NS", "name": "HDFC Bank", "weight": 28.5},
            {"symbol": "ICICIBANK", "yahoo": "ICICIBANK.NS", "name": "ICICI Bank", "weight": 24.0},
            {"symbol": "SBIN", "yahoo": "SBIN.NS", "name": "State Bank of India", "weight": 10.5},
            {"symbol": "KOTAKBANK", "yahoo": "KOTAKBANK.NS", "name": "Kotak Mahindra Bank", "weight": 9.2},
            {"symbol": "AXISBANK", "yahoo": "AXISBANK.NS", "name": "Axis Bank", "weight": 9.0},
            {"symbol": "INDUSINDBK", "yahoo": "INDUSINDBK.NS", "name": "IndusInd Bank", "weight": 5.5},
            {"symbol": "BANKBARODA", "yahoo": "BANKBARODA.NS", "name": "Bank of Baroda", "weight": 3.0},
            {"symbol": "FEDERALBNK", "yahoo": "FEDERALBNK.NS", "name": "Federal Bank", "weight": 2.8},
            {"symbol": "AUBANK", "yahoo": "AUBANK.NS", "name": "AU Small Finance Bank", "weight": 2.5},
            {"symbol": "PNB", "yahoo": "PNB.NS", "name": "Punjab National Bank", "weight": 2.2},
            {"symbol": "IDFCFIRSTB", "yahoo": "IDFCFIRSTB.NS", "name": "IDFC First Bank", "weight": 1.8},
            {"symbol": "CANBK", "yahoo": "CANBK.NS", "name": "Canara Bank", "weight": 1.0},
        ],
    },
    "SPY": {
        "market": "us",
        "currency": "USD",
        "lot_size": 100,
        "name": "SPDR S&P 500 ETF",
        "constituents": [
            {"symbol": "NVDA", "yahoo": "NVDA", "name": "NVIDIA Corp", "weight": 6.8},
            {"symbol": "AAPL", "yahoo": "AAPL", "name": "Apple Inc", "weight": 6.7},
            {"symbol": "MSFT", "yahoo": "MSFT", "name": "Microsoft Corp", "weight": 6.2},
            {"symbol": "AMZN", "yahoo": "AMZN", "name": "Amazon.com", "weight": 3.9},
            {"symbol": "GOOGL", "yahoo": "GOOGL", "name": "Alphabet Inc", "weight": 3.8},
            {"symbol": "META", "yahoo": "META", "name": "Meta Platforms", "weight": 2.6},
            {"symbol": "AVGO", "yahoo": "AVGO", "name": "Broadcom Inc", "weight": 2.1},
            {"symbol": "TSLA", "yahoo": "TSLA", "name": "Tesla Inc", "weight": 1.9},
            {"symbol": "BRK-B", "yahoo": "BRK-B", "name": "Berkshire Hathaway", "weight": 1.7},
            {"symbol": "JPM", "yahoo": "JPM", "name": "JPMorgan Chase", "weight": 1.4},
            {"symbol": "LLY", "yahoo": "LLY", "name": "Eli Lilly", "weight": 1.3},
            {"symbol": "V", "yahoo": "V", "name": "Visa Inc", "weight": 1.1},
        ],
    },
    "QQQ": {
        "market": "us",
        "currency": "USD",
        "lot_size": 100,
        "name": "Invesco QQQ (Nasdaq-100)",
        "constituents": [
            {"symbol": "AAPL", "yahoo": "AAPL", "name": "Apple Inc", "weight": 8.9},
            {"symbol": "NVDA", "yahoo": "NVDA", "name": "NVIDIA Corp", "weight": 8.5},
            {"symbol": "MSFT", "yahoo": "MSFT", "name": "Microsoft Corp", "weight": 8.0},
            {"symbol": "AMZN", "yahoo": "AMZN", "name": "Amazon.com", "weight": 5.5},
            {"symbol": "GOOGL", "yahoo": "GOOGL", "name": "Alphabet Inc", "weight": 5.1},
            {"symbol": "AVGO", "yahoo": "AVGO", "name": "Broadcom Inc", "weight": 4.8},
            {"symbol": "META", "yahoo": "META", "name": "Meta Platforms", "weight": 4.7},
            {"symbol": "TSLA", "yahoo": "TSLA", "name": "Tesla Inc", "weight": 3.6},
            {"symbol": "COST", "yahoo": "COST", "name": "Costco Wholesale", "weight": 2.6},
            {"symbol": "NFLX", "yahoo": "NFLX", "name": "Netflix Inc", "weight": 2.4},
            {"symbol": "AMD", "yahoo": "AMD", "name": "Advanced Micro Devices", "weight": 1.8},
        ],
    },
}


def _fetch_nse_variations_sync() -> dict[str, dict[str, Any]]:
    """Fetch NSE live NIFTY & BANKNIFTY gainers/losers variations."""
    out: dict[str, dict[str, Any]] = {}
    try:
        s = _nse_session()
        hdr = {"Referer": "https://www.nseindia.com/market-data/live-equity-market", "Accept": "application/json"}
        for side in ("gainers", "loosers"):
            r = s.get(f"https://www.nseindia.com/api/live-analysis-variations?index={side}", headers=hdr, timeout=7)
            if r.status_code == 200:
                j = r.json()
                for idx_key in ("NIFTY", "BANKNIFTY"):
                    for row in j.get(idx_key, {}).get("data", []):
                        sym = row.get("symbol")
                        if sym:
                            out[sym] = {
                                "ltp": float(row.get("ltp") or 0),
                                "prev_price": float(row.get("prev_price") or 0),
                                "change_pct": float(row.get("perChange") or 0),
                            }
    except Exception:
        pass
    return out


async def get_index_movers(index_symbol: str = "NIFTY") -> dict[str, Any]:
    """Compute real-time index Pullers & Draggers + actionable Option Trading Co-Pilot."""
    idx_key = index_symbol.strip().upper()
    if idx_key not in INDEX_CONSTITUENTS:
        idx_key = "NIFTY"

    cache_key = f"index_movers:{idx_key}"
    cached = _cache_get(cache_key, 15)
    if cached is not None:
        return cached

    async def _compute() -> dict[str, Any]:
        cfg = INDEX_CONSTITUENTS[idx_key]
        mkt = cfg["market"]
        client = _get_http_client()

        oc_task = get_option_chain_view(idx_key, mkt)
        nse_var_task = asyncio.to_thread(_fetch_nse_variations_sync) if mkt == "india" else asyncio.sleep(0, result={})

        async def _fetch_constituent(c: dict[str, Any]) -> dict[str, Any] | None:
            try:
                r = await client.get(
                    f"https://query1.finance.yahoo.com/v8/finance/chart/{c['yahoo']}",
                    params={"range": "5d", "interval": "1d"},
                    timeout=4.5,
                )
                if r.status_code == 200:
                    res = r.json().get("chart", {}).get("result", [])
                    if res:
                        meta_y = res[0].get("meta", {})
                        closes = [x for x in res[0].get("indicators", {}).get("quote", [{}])[0].get("close", []) if x is not None]
                        vols = [x for x in res[0].get("indicators", {}).get("quote", [{}])[0].get("volume", []) if x is not None]
                        px = float(meta_y.get("regularMarketPrice") or (closes[-1] if closes else 0))
                        if len(closes) >= 2:
                            prev = float(closes[-2]) if abs(px - float(closes[-1])) < 1e-3 else float(closes[-1])
                        else:
                            prev = float(meta_y.get("chartPreviousClose") or px)
                        chg_pct = ((px - prev) / prev * 100.0) if prev > 0 else 0.0
                        rvol = round((vols[-1] / (sum(vols[:-1]) / max(len(vols) - 1, 1))) if len(vols) >= 3 and sum(vols[:-1]) > 0 else 1.0, 2)
                        return {
                            "symbol": c["symbol"],
                            "name": c["name"],
                            "weight_pct": c["weight"],
                            "price": round(px, 2),
                            "prev_close": round(prev, 2),
                            "change_pct": round(chg_pct, 2),
                            "rvol": rvol,
                        }
            except Exception:
                pass
            return None

        oc, nse_vars, *const_results = await asyncio.gather(
            oc_task,
            nse_var_task,
            *[_fetch_constituent(c) for c in cfg["constituents"]],
        )

        spot = float(oc["metrics"]["spot"])
        items: list[dict[str, Any]] = []
        for c, res in zip(cfg["constituents"], const_results):
            if res is None:
                continue
            if isinstance(nse_vars, dict) and c["symbol"] in nse_vars and nse_vars[c["symbol"]]["ltp"] > 0:
                nv = nse_vars[c["symbol"]]
                res["price"] = round(nv["ltp"], 2)
                res["prev_close"] = round(nv["prev_price"] or res["prev_close"], 2)
                res["change_pct"] = round(nv["change_pct"], 2)

            pts_impact = round(spot * (c["weight"] / 100.0) * (res["change_pct"] / 100.0), 2)
            res["pts_impact"] = pts_impact
            res["market"] = mkt
            items.append(res)

        pullers = sorted([x for x in items if x["pts_impact"] > 0], key=lambda x: x["pts_impact"], reverse=True)
        draggers = sorted([x for x in items if x["pts_impact"] < 0], key=lambda x: x["pts_impact"])
        net_pull = round(sum(x["pts_impact"] for x in pullers), 2)
        net_drag = round(sum(x["pts_impact"] for x in draggers), 2)
        net_impact = round(net_pull + net_drag, 2)
        advancers = len(pullers)
        decliners = len(draggers)
        breadth_pct = round((advancers / max(len(items), 1)) * 100.0, 1)

        m = oc["metrics"]
        pcr = float(m["pcr_oi"])
        max_pain = float(m["max_pain"])
        gamma_flip = float(m.get("gamma_flip") or m["atm_strike"])
        iv_rank = float(m["iv_rank"])
        lot_size = cfg["lot_size"]
        chain_rows = oc["chain"]
        atm_row = next((r for r in chain_rows if r["is_atm"]), chain_rows[len(chain_rows) // 2] if chain_rows else None)

        bull_flow = net_impact > 0 and breadth_pct >= 58.0
        bear_flow = net_impact < 0 and breadth_pct <= 42.0
        divergent = not bull_flow and not bear_flow

        reasons: list[str] = []
        if pullers:
            top_p = ", ".join(f"{p['symbol']} (+{p['pts_impact']} pts)" for p in pullers[:3])
            reasons.append(f"Top Pullers: {top_p}")
        if draggers:
            top_d = ", ".join(f"{d['symbol']} ({d['pts_impact']} pts)" for d in draggers[:3])
            reasons.append(f"Top Draggers: {top_d}")
        reasons.append(
            f"Breadth {advancers} Adv / {decliners} Dec ({breadth_pct}%) · Net Constituent Impact {net_impact:+.2f} pts"
        )
        reasons.append(
            f"Option Chain Alignment: PCR {pcr} · Max Pain {max_pain} · Gamma Flip {gamma_flip} · Put Wall {m['put_wall_support']} / Call Wall {m['call_wall_resistance']}"
        )

        pcr_bull_floor = 0.65 if mkt == "us" else 0.75
        pcr_bear_ceil = 1.25 if mkt == "us" else 1.20

        suggested_trade: dict[str, Any] = {}
        if bull_flow and pcr >= pcr_bull_floor:
            verdict = "BULLISH — BUY CALL / BULL PUT SPREAD"
            bias = "BULLISH"
            if atm_row:
                ltp = atm_row["call_ltp"]
                suggested_trade = {
                    "instrument": f"{idx_key} {atm_row['strike']} CE (ATM Call)",
                    "action": "BUY CALL" if iv_rank < 58 else "SELL BULL PUT SPREAD",
                    "strike": atm_row["strike"],
                    "option_type": "CALL",
                    "entry_premium": ltp,
                    "stop_loss_premium": round(ltp * 0.70, 2),
                    "target_premium": round(ltp * 1.45, 2),
                    "delta": atm_row["call_delta"],
                    "theta": atm_row["call_theta"],
                    "lot_size": lot_size,
                    "capital_per_lot": round(ltp * lot_size, 2),
                }
        elif bear_flow and pcr <= pcr_bear_ceil:
            verdict = "BEARISH — BUY PUT / BEAR CALL SPREAD"
            bias = "BEARISH"
            if atm_row:
                ltp = atm_row["put_ltp"]
                suggested_trade = {
                    "instrument": f"{idx_key} {atm_row['strike']} PE (ATM Put)",
                    "action": "BUY PUT" if iv_rank < 58 else "SELL BEAR CALL SPREAD",
                    "strike": atm_row["strike"],
                    "option_type": "PUT",
                    "entry_premium": ltp,
                    "stop_loss_premium": round(ltp * 0.70, 2),
                    "target_premium": round(ltp * 1.45, 2),
                    "delta": atm_row["put_delta"],
                    "theta": atm_row["put_theta"],
                    "lot_size": lot_size,
                    "capital_per_lot": round(ltp * lot_size, 2),
                }
        else:
            verdict = "DIVERGENT / TUG-OF-WAR — NON-DIRECTIONAL OR WAIT"
            bias = "NEUTRAL"
            if atm_row:
                straddle = round(atm_row["call_ltp"] + atm_row["put_ltp"], 2)
                otm_puts = [r for r in chain_rows if r["strike"] < spot]
                otm_calls = [r for r in chain_rows if r["strike"] > spot]
                wing_pe = max(otm_puts, key=lambda r: r["put_oi"])["strike"] if otm_puts else m["put_wall_support"]
                wing_ce = max(otm_calls, key=lambda r: r["call_oi"])["strike"] if otm_calls else m["call_wall_resistance"]
                suggested_trade = {
                    "instrument": f"{idx_key} Iron Condor ({wing_pe} PE / {wing_ce} CE)",
                    "action": "IRON CONDOR / WAIT FOR BREAKOUT",
                    "strike": atm_row["strike"],
                    "option_type": "STRADDLE",
                    "entry_premium": straddle,
                    "stop_loss_premium": round(straddle * 1.25, 2),
                    "target_premium": round(straddle * 0.70, 2),
                    "delta": round(atm_row["call_delta"] + atm_row["put_delta"], 3),
                    "theta": round(atm_row["call_theta"] + atm_row["put_theta"], 2),
                    "lot_size": lot_size,
                    "capital_per_lot": round(straddle * lot_size, 2),
                }

        payload = {
            "symbol": idx_key,
            "name": cfg["name"],
            "market": mkt,
            "currency": cfg["currency"],
            "lot_size": lot_size,
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "spot": spot,
            "data_source": oc["data_source"],
            "summary": {
                "net_pull_pts": net_pull,
                "net_drag_pts": net_drag,
                "net_impact_pts": net_impact,
                "advancers": advancers,
                "decliners": decliners,
                "breadth_pct": breadth_pct,
                "divergent": divergent,
            },
            "pullers": pullers[:6],
            "draggers": draggers[:6],
            "all_constituents": sorted(items, key=lambda x: x["pts_impact"], reverse=True),
            "option_metrics": m,
            "option_trade_signal": {
                "verdict": verdict,
                "bias": bias,
                "reasons": reasons,
                "suggested_trade": suggested_trade,
            },
        }
        return _cache_set(cache_key, payload)

    return await _single_flight(f"sf:{cache_key}", _compute)
