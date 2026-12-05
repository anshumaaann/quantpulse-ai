"""FastAPI entrypoint for the Multi-Market Quant & Options AI Terminal."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.services.ai_analyst import answer_quant_query
from app.services.market_data import (
    CRYPTO_UNIVERSE,
    INDIA_UNIVERSE,
    US_UNIVERSE,
    analyze_single_asset,
    fetch_live_crypto_ticks,
    get_bootstrap_payload,
    get_fno_overview,
    get_market_overview,
    get_market_sessions,
    get_option_chain_view,
    run_backtest_for_symbol,
    run_screener,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Pre-warm screener & derivatives cache in background on server start
    warmup_task = asyncio.create_task(get_bootstrap_payload())
    try:
        yield
    finally:
        warmup_task.cancel()


app = FastAPI(
    title="QuantPulse AI — Multi-Market Stock, Crypto, F&O & Option Chain Engine",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AskRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=500)


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "engine": "local-quant-v1"}


@app.get("/api/universe")
async def get_universe() -> dict[str, list[dict]]:
    return {
        "crypto": [{"symbol": c["symbol"], "display": c["display"], "name": c["name"]} for c in CRYPTO_UNIVERSE],
        "india": [{"symbol": i["symbol"], "display": i["symbol"], "name": i["name"]} for i in INDIA_UNIVERSE],
        "us": [{"symbol": u["symbol"], "display": u["symbol"], "name": u["name"]} for u in US_UNIVERSE],
    }


@app.get("/api/overview")
async def overview() -> dict:
    return await get_market_overview()


@app.get("/api/bootstrap")
async def bootstrap() -> dict:
    return await get_bootstrap_payload()


@app.get("/api/screener")
async def screener(
    market: str = Query("all", pattern="^(all|crypto|india|us)$"),
    limit: int = Query(30, ge=1, le=50),
) -> dict:
    return await run_screener(market=market, limit=limit)


@app.get("/api/analyze/{symbol}")
async def analyze(
    symbol: str,
    market: str | None = Query(None, pattern="^(crypto|india|us)$"),
    timeframe: str = Query("1d", pattern="^(1h|4h|1d)$"),
) -> dict:
    try:
        return await analyze_single_asset(symbol=symbol, market=market, timeframe=timeframe)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/fno/overview")
async def fno_overview() -> dict:
    return await get_fno_overview()


@app.get("/api/options/{symbol}")
async def options_chain(
    symbol: str,
    market: str | None = Query(None, pattern="^(crypto|india|us)$"),
    expiry: str | None = None,
) -> dict:
    return await get_option_chain_view(symbol=symbol, market=market, expiry=expiry)


@app.get("/api/backtest/{symbol}")
async def backtest(
    symbol: str,
    market: str | None = Query(None, pattern="^(crypto|india|us)$"),
    strategy: str = Query("ai_composite", pattern="^(ai_composite|supertrend|rsi_bb_reversion)$"),
) -> dict:
    try:
        return await run_backtest_for_symbol(symbol=symbol, market=market, strategy=strategy)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/sessions")
async def sessions() -> dict:
    return get_market_sessions()


@app.websocket("/ws/ticker")
async def ws_ticker(websocket: WebSocket) -> None:
    """Stream real-time crypto prices every 1.5s plus live market session status."""
    await websocket.accept()
    try:
        while True:
            ticks = await fetch_live_crypto_ticks()
            await websocket.send_json(
                {
                    "type": "ticks",
                    "ts": datetime.now(timezone.utc).isoformat(),
                    "sessions": get_market_sessions(),
                    "ticks": ticks,
                }
            )
            await asyncio.sleep(1.5)
    except WebSocketDisconnect:
        return
    except Exception:
        return


@app.post("/api/ai/ask")
async def ai_ask(req: AskRequest) -> dict:
    return await answer_quant_query(req.question)
