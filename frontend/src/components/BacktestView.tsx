import { useEffect, useState } from "react";
import { Area, AreaChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { FlaskConical, Play, Search } from "lucide-react";
import { api, formatPrice } from "../api";
import type { BacktestResponse, MarketType } from "../types";

interface Props {
  symbol: string;
  market: MarketType;
  onChangeTarget: (symbol: string, market: MarketType) => void;
}

const STRATEGIES = [
  { id: "ai_composite", label: "QuantPulse AI Multi-Factor" },
  { id: "supertrend", label: "SuperTrend(10,3) Trend Rider" },
  { id: "rsi_bb_reversion", label: "RSI + Bollinger Mean Reversion" },
] as const;

export function BacktestView({ symbol, market, onChangeTarget }: Props) {
  const [strategy, setStrategy] = useState<string>("ai_composite");
  const [customTicker, setCustomTicker] = useState("");
  const [customMarket, setCustomMarket] = useState<MarketType>(market);
  const [data, setData] = useState<BacktestResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getBacktest(symbol, market, strategy)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [symbol, market, strategy]);

  const handleCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTicker.trim()) return;
    onChangeTarget(customTicker.trim().toUpperCase(), customMarket);
    setCustomTicker("");
  };

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <FlaskConical className="h-4 w-4 text-cyan-400" />
            1-Click Strategy Backtester (1-Year Historical Verification)
          </h2>
          <p className="text-xs text-slate-400">
            Tests real historical OHLCV bars with 5 bps fee slippage against Buy & Hold benchmark.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleCustom} className="flex items-center gap-1.5">
            <select
              value={customMarket}
              onChange={(e) => setCustomMarket(e.target.value as MarketType)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
            >
              <option value="india">India</option>
              <option value="us">US</option>
              <option value="crypto">Crypto</option>
            </select>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
              <input
                value={customTicker}
                onChange={(e) => setCustomTicker(e.target.value)}
                placeholder="Ticker (e.g. BTC, NVDA)..."
                className="w-40 rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950">
              <Play className="h-3 w-3" />
              Test
            </button>
          </form>

          <select
            value={strategy}
            onChange={(e) => setStrategy(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-cyan-300"
          >
            {STRATEGIES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-300">{error}</div>
      )}

      {loading && !data ? (
        <div className="h-96 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />
      ) : (
        data && (
          <>
            {/* Metrics Grid */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
              {[
                [
                  "Strategy Return",
                  `${data.metrics.strategy_return_pct >= 0 ? "+" : ""}${data.metrics.strategy_return_pct}%`,
                  data.metrics.strategy_return_pct >= 0 ? "text-emerald-400" : "text-rose-400",
                ],
                [
                  "Buy & Hold",
                  `${data.metrics.buy_hold_return_pct >= 0 ? "+" : ""}${data.metrics.buy_hold_return_pct}%`,
                  "text-slate-200",
                ],
                [
                  "Alpha vs B&H",
                  `${data.metrics.alpha_pct >= 0 ? "+" : ""}${data.metrics.alpha_pct}%`,
                  data.metrics.alpha_pct >= 0 ? "text-cyan-300" : "text-amber-300",
                ],
                ["Win Rate", `${data.metrics.win_rate_pct}%`, "text-emerald-300"],
                ["Profit Factor", `${data.metrics.profit_factor}`, "text-cyan-300"],
                ["Sharpe Ratio", `${data.metrics.sharpe_ratio}`, "text-indigo-300"],
                ["Max Drawdown", `${data.metrics.max_drawdown_pct}%`, "text-rose-400"],
                ["Total Trades", `${data.metrics.total_trades} (${data.bars_tested}d)`, "text-slate-200"],
              ].map(([label, val, cls]) => (
                <div key={label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">{label}</div>
                  <div className={`mt-1 font-mono-num text-sm font-bold ${cls}`}>{val}</div>
                </div>
              ))}
            </div>

            {/* Equity Curve + Trade Log */}
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-7">
                <div className="mb-3 flex items-center justify-between text-xs font-bold text-slate-200">
                  <span>
                    {data.display} Equity Curve (Base = 100)
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-400">Source: {data.data_source}</span>
                </div>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.equity_curve}>
                      <defs>
                        <linearGradient id="stratFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="time" tick={{ fill: "#64748b", fontSize: 10 }} minTickGap={25} />
                      <YAxis domain={["auto", "auto"]} tick={{ fill: "#94a3b8", fontSize: 10 }} width={46} />
                      <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: "11px" }} />
                      <Area type="monotone" dataKey="strategy" name="Strategy" stroke="#10b981" fill="url(#stratFill)" strokeWidth={2} />
                      <Line type="monotone" dataKey="buy_hold" name="Buy & Hold" stroke="#64748b" dot={false} strokeDasharray="4 3" strokeWidth={1.5} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-5">
                <div className="mb-3 text-xs font-bold text-slate-200">Recent Simulated Trades</div>
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-left font-mono-num text-[11px]">
                    <thead>
                      <tr className="border-b border-slate-800 text-[10px] text-slate-400">
                        <th className="py-1.5">Entry</th>
                        <th className="py-1.5">Exit</th>
                        <th className="py-1.5 text-right">Return</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {data.trades.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="py-8 text-center text-slate-500">
                            No closed trades triggered in window.
                          </td>
                        </tr>
                      ) : (
                        data.trades.map((t, i) => (
                          <tr key={i}>
                            <td className="py-1.5 text-slate-300">
                              <div>{t.entry_time}</div>
                              <div className="text-[10px] text-slate-500">{formatPrice(t.entry_price, data.currency)}</div>
                            </td>
                            <td className="py-1.5 text-slate-300">
                              <div>{t.exit_time}</div>
                              <div className="text-[10px] text-slate-500">{formatPrice(t.exit_price, data.currency)}</div>
                            </td>
                            <td
                              className={`py-1.5 text-right font-bold ${
                                t.return_pct >= 0 ? "text-emerald-400" : "text-rose-400"
                              }`}
                            >
                              {t.return_pct >= 0 ? "+" : ""}
                              {t.return_pct}%
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
}
