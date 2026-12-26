"""FastAPI entrypoint for the Multi-Market Quant & Options AI Terminal."""

from __future__ import annotations

import asyncio
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.services.ai_analyst import answer_quant_query
from app.services.market_data import (
    CRYPTO_UNIVERSE,
    INDIA_UNIVERSE,
    US_UNIVERSE,
    analyze_single_asset,
    fetch_live_crypto_ticks,
    fetch_live_equity_ticks,
    get_bootstrap_payload,
    get_fno_overview,
    get_index_movers,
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


@app.api_route("/api/health", methods=["GET", "HEAD"])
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


@app.get("/api/movers/{index_symbol}")
async def index_movers(index_symbol: str = "NIFTY") -> dict:
    return await get_index_movers(index_symbol)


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
    """Stream real-time crypto prices every 1.5s plus open equity ticks every ~9s."""
    await websocket.accept()
    tick_cycle = 0
    try:
        while True:
            crypto_ticks = await fetch_live_crypto_ticks()
            equity_ticks = await fetch_live_equity_ticks() if tick_cycle % 6 == 0 else []
            await websocket.send_json(
                {
                    "type": "ticks",
                    "ts": datetime.now(timezone.utc).isoformat(),
                    "sessions": get_market_sessions(),
                    "ticks": crypto_ticks + equity_ticks,
                }
            )
            tick_cycle += 1
            await asyncio.sleep(1.5)
    except WebSocketDisconnect:
        return
    except Exception:
        return


@app.post("/api/ai/ask")
async def ai_ask(req: AskRequest) -> dict:
    return await answer_quant_query(req.question)


# Serve built React/Vite SPA in production when static bundle is present
_CANDIDATE_STATIC = [
    Path(os.environ["STATIC_DIR"]) if os.environ.get("STATIC_DIR") else None,
    Path(__file__).resolve().parent.parent / "static",
    Path(__file__).resolve().parent.parent.parent / "frontend" / "dist",
]
_STATIC_DIR = next((p for p in _CANDIDATE_STATIC if p is not None and (p / "index.html").is_file()), None)

if _STATIC_DIR is not None:
    _assets_dir = _STATIC_DIR / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="assets")

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def serve_spa(full_path: str) -> FileResponse:
        if full_path.startswith(("api/", "ws/")):
            raise HTTPException(status_code=404, detail="Not found")
        target = (_STATIC_DIR / full_path).resolve()
        if full_path and target.is_file() and _STATIC_DIR.resolve() in target.parents:
            return FileResponse(str(target))
        return FileResponse(str(_STATIC_DIR / "index.html"))
