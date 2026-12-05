# QuantPulse AI — Multi-Market Stock, Crypto, F&O & Option Chain Terminal

A full-stack **100% local quantitative AI trading terminal** covering **Crypto** (Binance Spot, Futures & Deribit Options), **India NSE & F&O** (NIFTY, BANKNIFTY, F&O Equities, India VIX & Sectoral Indices), and **US Equities & Options** (SPY, QQQ, NVDA, AAPL, TSLA, etc.) with **no external LLM API key required**.

## Key Features
- **Real-Time WebSocket Streaming**: 1.5s live Crypto ticker stream (`/ws/ticker`), scrolling market tape, tick flash animations, and live session status badges.
- **Market Pulse & AI Picks**: Global regime breadth, benchmark tracker, and top-ranked AI picks across Crypto, India NSE/F&O, and US Equities.
- **Multi-Market AI Quant Screener**: Multi-factor scoring engine (Trend, Momentum, Volume/RVOL, Structure/ADX, Derivatives Sentiment) with Entry, Stop Loss, and Targets.
- **Deep Technical Analyzer & Risk Sizer**: Interactive Price + EMA (9/21/50) + Bollinger Bands / H-L Range, RSI(14), MACD, SuperTrend, Floor Pivots, NSE lot-size-aware Risk Position Sizer, and 1-click Paper Trade logging.
- **F&O, Whale Flow & NSE Sector Rotation**: Open Interest Buildup Matrix (Long Buildup, Short Covering, Short Buildup, Long Unwinding), India VIX & NSE Sectoral Heatmap, plus Crypto Perpetuals Top-Trader Whale L/S Ratio, Taker Buy/Sell Ratio, Funding APR%, and Spot-Perp Basis%.
- **Option Chain Pro Lab & Strategy Sandbox**: Live NSE v3, Deribit, and Yahoo option chains with Black-Scholes-Merton Greeks ($\Delta, \Gamma, \Theta, \mathcal{V}$), Max Pain, Zero-Gamma Flip, ATM Straddle, IV Skew Smile, Unusual Options Activity (UOA) Radar, and an interactive click-to-build Strategy Sandbox with IV Shock & Days-Forward What-If payoff simulation.
- **1-Click Strategy Backtester**: Tests AI Composite, SuperTrend, and RSI+BB Mean Reversion over 1 year of historical OHLCV with Sharpe Ratio, Win Rate, Profit Factor, Max Drawdown, and Equity Curve vs Buy & Hold.
- **My Desk & Local AI Copilot**: Persistent Watchlist, live WebSocket Price Alerts, Paper Trading Desk with real-time P&L, and a local natural-language Quant AI Copilot.

## Quick Start

### 1. Start Backend (FastAPI on port 8000)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 2. Start Frontend (Vite on port 5173)
```powershell
cd frontend
npm install
npm run dev
```

Or run `.\start_terminal.ps1` from the project root to launch both in separate PowerShell windows.
