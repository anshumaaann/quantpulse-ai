<div align="center">

# ⚡ QuantPulse AI

**Institutional-Grade Multi-Market Stock, Crypto, F&O & Option Chain AI Terminal**

*100% Local Quantitative Scoring · Black-Scholes Greeks & Strategy Sandbox · Live WebSocket Streaming · Zero External LLM Keys*

[![Live Demo](https://img.shields.io/badge/Live_Demo-Open_Terminal-22D3EE?style=for-the-badge&logo=render&logoColor=black)](https://quantpulse-ai-i10q.onrender.com/)
[![Python](https://img.shields.io/badge/Python-3.12-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Zero API Keys](https://img.shields.io/badge/External_LLM_Keys-None_Required-10B981?style=for-the-badge)]()

<h3>🚀 Live Terminal: <a href="https://quantpulse-ai-i10q.onrender.com/">https://quantpulse-ai-i10q.onrender.com/</a></h3>
<sub>API Swagger Docs: <a href="https://quantpulse-ai-i10q.onrender.com/docs">https://quantpulse-ai-i10q.onrender.com/docs</a></sub>

</div>

---

## Why QuantPulse AI?

Most retail screeners show a single market with delayed indicators. **QuantPulse AI** unifies **Crypto (Spot, Perps & Deribit Options)**, **India NSE & F&O (NIFTY, BANKNIFTY, Equities, India VIX & Sectoral Indices)**, and **US Equities & Options (SPY, QQQ, NVDA, TSLA, etc.)** inside one high-speed dark trading terminal — powered by a deterministic multi-factor quantitative engine that runs completely on your machine.

---

## Core Capabilities

| Module | What It Delivers |
| :--- | :--- |
| **📡 Real-Time Streaming** | 1.5-second WebSocket crypto ticks (`/ws/ticker`), scrolling market tape, emerald/rose tick flash animations, and live session status (`LIVE 24/7` vs `NSE` / `US` exchange hours). |
| **🧭 Market Pulse & AI Picks** | Global regime breadth gauge, benchmark strip (`NIFTY`, `BANKNIFTY`, `SPY`, `QQQ`, `BTC`, `ETH`), and top AI conviction picks per market with radial score rings. |
| **🔥 Multi-Market AI Screener** | Ranks 30+ assets across Crypto, India, and US using a 5-factor model (**Trend, Momentum, Volume/RVOL, Structure/ADX, Derivatives**) with Entry, Target 1, Target 2 & Stop Loss. |
| **📊 Deep Technical Analyzer** | Interactive Price + EMA (9/21/50) + Bollinger Bands / H-L Range, RSI(14), MACD, SuperTrend, Floor Pivots, **NSE Lot-Size Risk Position Sizer**, and 1-click Paper Trade logging. |
| **⚡ F&O, Whale Flow & Sectors** | **F&O OI Buildup Matrix** (Long Buildup, Short Covering, Short Buildup, Long Unwinding), **India VIX & NSE Sectoral Heatmap**, plus **Binance Whale L/S Ratio**, **Taker Buy/Sell Ratio**, **Funding APR%**, and **Spot-Perp Basis%**. |
| **🧬 Option Chain Pro Lab** | Live NSE v3, Deribit & Yahoo option chains with **Black-Scholes-Merton Greeks ($\Delta, \Gamma, \Theta, \mathcal{V}$)**, **Max Pain**, **Zero-Gamma Flip**, **ATM Straddle**, **IV Skew Smile**, **UOA Sweep Radar**, and an interactive **Click-to-Build Strategy Sandbox** with **IV Shock** & **Days Forward** T+0 vs Expiry payoff simulation. |
| **🧪 1-Click Strategy Backtester** | Tests **QuantPulse AI Composite**, **SuperTrend(10,3)**, and **RSI + Bollinger Mean Reversion** over 1 year of historical OHLCV with Sharpe Ratio, Win Rate, Profit Factor, Max Drawdown & Equity Curve vs Buy & Hold. |
| **💼 My Desk & AI Copilot** | Persistent Watchlist, live WebSocket Price Alerts, Paper Trading Desk with real-time mark-to-market P&L, and a local natural-language Quant AI Copilot. |

---

## System Architecture

```mermaid
flowchart LR
    UI["React + Vite + Tailwind Terminal\n(8 Interactive Views + BSM Sandbox)"]
    WS["WebSocket /ws/ticker (1.5s)"]
    REST["FastAPI REST (/api/bootstrap, /options, /backtest)"]

    subgraph Core["Local Quant & Math Engines"]
        Q["quant.py\nEMA · RSI · MACD · SuperTrend · ADX · AI Score"]
        O["options_math.py\nBSM Greeks · IV Solver · Max Pain · Gamma Flip · UOA"]
        B["backtest.py\n1Y Vectorized Simulator · Sharpe · Drawdown"]
        A["ai_analyst.py\nLocal Natural-Language Quant Copilot"]
    end

    subgraph Feeds["Public & Open-Source Live Feeds"]
        BIN["Binance Spot & Futures\n(Klines, Funding, OI, Whale L/S, Taker Flow)"]
        DER["Deribit Public API\n(BTC & ETH Live Option Chains)"]
        NSE["NSE India v3 & Indices\n(Option Chain, OI Spurts, India VIX, Sectors)"]
        YF["Yahoo Finance & yfinance\n(US/India OHLCV & US Option Chains)"]
    end

    UI <-->|Vite Proxy| WS
    UI <-->|Vite Proxy| REST
    WS --> BIN
    REST --> Core
    Core --> BIN
    Core --> DER
    Core --> NSE
    Core --> YF
```

---

## Live Data Feeds & Transparency

Every response tags its exact `data_source` / `oi_source` so you always know what is live from the exchange vs modeled:

| Market / Feed | Source | What Is Live |
| :--- | :--- | :--- |
| **Crypto Spot & Perps** | Binance Spot & Futures (`api/v3`, `fapi/v1`, `futures/data`) | Live 1.5s spot ticks, OHLCV, 8h funding & APR%, mark-spot basis%, 24h OI $\Delta\%$, Top-Trader Whale L/S, Taker Buy/Sell ratio |
| **Crypto Options** | Deribit Public API (`get_book_summary_by_currency`) | Live BTC & ETH option chains (liquid expiries, strikes, OI, volume, mark IV, USD premiums) |
| **India NSE Spot & Sectors** | Yahoo Finance + NSE `allIndices` | Live OHLCV, `INDIA VIX`, and NSE sectoral indices (`IT`, `BANK`, `AUTO`, `PHARMA`, `METAL`, `FMCG`, `ENERGY`) |
| **India NSE F&O & Option Chains** | NSE `option-chain-v3` & `live-analysis-oi-spurts-underlyings` | Live strikes, CE/PE OI, Change in OI, IV%, LTP, Volume & F&O OI spurts *(graceful BSM fallback if NSE throttles)* |
| **US Equities & Options** | Yahoo Finance Chart API + `yfinance` | Live OHLCV and live US option chains (`SPY`, `QQQ`, `NVDA`, `TSLA`, `AAPL`, etc.); F&O quadrant uses labeled `RVOL Proxy` |

---

## Quick Start

### Prerequisites
* **Python 3.12+**
* **Node.js 20+** and **npm**

### 1. Clone the Repository
```powershell
git clone https://github.com/anshumaaann/quantpulse-ai.git
cd quantpulse-ai
```

### 2. Backend Setup (FastAPI on port `8000`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 3. Frontend Setup (Vite on port `5173`)
```powershell
cd frontend
npm install
npm run dev
```

> **Windows Shortcut:** After installing dependencies once, run `.\start_terminal.ps1` from the project root to launch both servers in separate PowerShell windows. Open **http://localhost:5173** in your browser (Swagger API docs at **http://127.0.0.1:8000/docs**).

---

## Open-Source Self-Hosting & Deployment

QuantPulse AI includes an open-source, vendor-lock-free deployment stack (`Dockerfile` + `docker-compose.yml` + `Caddyfile` + GitHub Actions GHCR CI/CD):

### Option A: Docker Compose + Caddy (Automatic HTTPS on Any Linux VM / Oracle Free Tier / VPS)
```bash
git clone https://github.com/anshumaaann/quantpulse-ai.git
cd quantpulse-ai

# Run HTTP on port 8000
docker compose up -d --build

# Or run with Caddy open-source reverse proxy & automatic Let's Encrypt HTTPS + WebSockets:
DOMAIN=your-domain.com docker compose --profile https up -d --build
```

### Option B: Open-Source PaaS (Coolify / Dokploy / CapRover)
Deploy with auto-SSL and push-to-deploy from GitHub using open-source PaaS platforms:
* **[Coolify](https://coolify.io/)** (Apache-2.0): Point to `anshumaaann/quantpulse-ai` → select **Dockerfile** build pack → port `8000`.
* **[Dokploy](https://dokploy.com/)** (Apache-2.0): Connect GitHub repo → deploy `Dockerfile` or `docker-compose.yml`.

### Option C: Pre-Built Container Image (GitHub Container Registry)
Every push to `main` runs `.github/workflows/ci.yml` (`pytest` + `vite build`) and publishes `ghcr.io/anshumaaann/quantpulse-ai:latest`:
```bash
docker run -d -p 8000:8000 --restart unless-stopped ghcr.io/anshumaaann/quantpulse-ai:latest
```

---

## Running Tests & Production Build

```powershell
# Backend unit & API tests (5 tests)
cd backend
.\.venv\Scripts\python.exe -m pytest -v

# Frontend TypeScript check & Vite bundle
cd ..\frontend
npm run build
```

---

## API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Health check & engine version |
| `GET` | `/api/bootstrap` | Warmed single-call payload (`overview`, `screener`, `fno`, `sessions`) |
| `GET` | `/api/overview` | Global regime, India VIX, NSE sectors, benchmarks & top AI picks |
| `GET` | `/api/screener?market=all\|crypto\|india\|us` | Ranked multi-factor AI screener |
| `GET` | `/api/analyze/{symbol}?market=...&timeframe=1h\|4h\|1d` | OHLCV + indicators + AI verdict + trade plan |
| `GET` | `/api/fno/overview` | OI Buildup Matrix, India VIX/Sectors & Crypto Whale Orderflow |
| `GET` | `/api/options/{symbol}?market=...&expiry=...` | Enriched Option Chain, Greeks, Max Pain, Gamma Flip, UOA & AI Strategy |
| `GET` | `/api/backtest/{symbol}?strategy=ai_composite\|supertrend\|rsi_bb_reversion` | 1-year historical strategy backtest & equity curve |
| `POST` | `/api/ai/ask` | Local Quant AI Copilot natural-language query endpoint |
| `WS` | `/ws/ticker` | Real-time 1.5s crypto price stream & exchange session status |

---

## Project Structure

```text
quantpulse-ai/
├── backend/
│   ├── app/
│   │   ├── core/
│   │   │   ├── backtest.py        # 1Y strategy backtester (Sharpe, DD, PF)
│   │   │   ├── options_math.py    # BSM Greeks, IV solver, Max Pain, Gamma Flip, UOA
│   │   │   └── quant.py           # Indicators & 5-factor AI conviction scorer
│   │   ├── services/
│   │   │   ├── ai_analyst.py      # Local Quant AI Copilot query parser
│   │   │   └── market_data.py     # Pooled async feeds, single-flight cache & NSE/Deribit/Yahoo
│   │   └── main.py                # FastAPI routes, lifespan warmup & /ws/ticker
│   ├── tests/
│   │   └── test_quant_and_api.py  # Pytest suite (5 tests)
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/            # Overview, Screener, Analyzer, F&O, OptionChain, Backtest, Desk, Copilot
│   │   ├── api.ts                 # Typed REST client & formatters
│   │   ├── bsm.ts                 # Client-side BSM simulator for T+0 / IV-Shock sliders
│   │   ├── types.ts               # TypeScript domain interfaces
│   │   └── App.tsx                # Live WebSocket ticker, alerts, watchlist & routing
│   ├── package.json
│   └── vite.config.ts
├── start_terminal.ps1             # One-click Windows launcher
└── README.md
```

---

> **Disclaimer:** QuantPulse AI is built strictly for quantitative research, technical analysis, and educational purposes. It does not constitute financial or investment advice.
