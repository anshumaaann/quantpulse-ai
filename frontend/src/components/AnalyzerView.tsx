import { useEffect, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BrainCircuit, Briefcase, FlaskConical, Layers, Search, ShieldAlert, Star, Target } from "lucide-react";
import { api, formatPrice, signalStyle } from "../api";
import type { AssetAnalysisResponse, LiveTick, MarketType, PaperTrade } from "../types";
import { AiScoreRing } from "./AiScoreRing";

interface Props {
  symbol: string;
  market: MarketType;
  liveTick?: LiveTick;
  flash?: "up" | "down";
  isWatched: boolean;
  onToggleWatchlist: (symbol: string) => void;
  onPaperTrade: (trade: Omit<PaperTrade, "id" | "opened_at">) => void;
  onChangeTarget: (symbol: string, market: MarketType) => void;
  onOpenOptions: (symbol: string, market: MarketType) => void;
  onOpenBacktest: (symbol: string, market: MarketType) => void;
}

const NSE_LOT_SIZES: Record<string, number> = {
  NIFTY: 75,
  BANKNIFTY: 30,
  RELIANCE: 500,
  TCS: 175,
  HDFCBANK: 550,
  ICICIBANK: 700,
  INFY: 400,
  SBIN: 750,
  BHARTIARTL: 475,
  BAJFINANCE: 125,
};

const QUICK_GROUPS: { market: MarketType; label: string; items: { symbol: string; label: string }[] }[] = [
  {
    market: "india",
    label: "India",
    items: [
      { symbol: "NIFTY", label: "NIFTY" },
      { symbol: "BANKNIFTY", label: "BANKNIFTY" },
      { symbol: "RELIANCE", label: "RELIANCE" },
    ],
  },
  {
    market: "us",
    label: "US",
    items: [
      { symbol: "SPY", label: "SPY" },
      { symbol: "NVDA", label: "NVDA" },
      { symbol: "TSLA", label: "TSLA" },
    ],
  },
  {
    market: "crypto",
    label: "Crypto",
    items: [
      { symbol: "BTCUSDT", label: "BTC" },
      { symbol: "ETHUSDT", label: "ETH" },
      { symbol: "SOLUSDT", label: "SOL" },
    ],
  },
];

export function AnalyzerView({
  symbol,
  market,
  liveTick,
  flash,
  isWatched,
  onToggleWatchlist,
  onPaperTrade,
  onChangeTarget,
  onOpenOptions,
  onOpenBacktest,
}: Props) {
  const [timeframe, setTimeframe] = useState<"1h" | "4h" | "1d">("1d");
  const [chartMode, setChartMode] = useState<"area" | "ohlc">("area");
  const [capital, setCapital] = useState(10000);
  const [riskPct, setRiskPct] = useState(1.5);
  const [paperSaved, setPaperSaved] = useState(false);
  const [customTicker, setCustomTicker] = useState("");
  const [customMarket, setCustomMarket] = useState<MarketType>(market);
  const [data, setData] = useState<AssetAnalysisResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .analyzeAsset(symbol, market, timeframe)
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
  }, [symbol, market, timeframe]);

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTicker.trim()) return;
    onChangeTarget(customTicker.trim().toUpperCase(), customMarket);
    setCustomTicker("");
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          {QUICK_GROUPS.map((grp) => (
            <div key={grp.market} className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800/80 bg-slate-950/60 px-2 py-1">
              <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{grp.label}:</span>
              {grp.items.map((q) => (
                <button
                  key={q.symbol}
                  onClick={() => onChangeTarget(q.symbol, grp.market)}
                  className={`rounded-md px-2 py-0.5 text-xs font-semibold transition ${
                    symbol === q.symbol
                      ? "bg-cyan-500 text-slate-950"
                      : "text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleCustomSubmit} className="flex items-center gap-1.5">
            <select
              value={customMarket}
              onChange={(e) => setCustomMarket(e.target.value as MarketType)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200 focus:outline-none"
            >
              <option value="crypto">Crypto</option>
              <option value="india">India</option>
              <option value="us">US</option>
            </select>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
              <input
                value={customTicker}
                onChange={(e) => setCustomTicker(e.target.value)}
                placeholder="Any ticker (e.g. AMD, INFY)..."
                className="w-44 rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-slate-700"
            >
              Go
            </button>
          </form>

          <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5">
            {(["1h", "4h", "1d"] as const).map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold uppercase ${
                  timeframe === tf ? "bg-cyan-500/20 text-cyan-300" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-300">
          Failed to analyze {symbol}: {error}
        </div>
      )}

      {loading && !data ? (
        <div className="h-96 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />
      ) : (
        data && (
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Charts Column */}
            <div className="space-y-4 lg:col-span-8">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-lg font-bold text-white">{data.display}</h2>
                      <span className="text-xs text-slate-400">{data.name}</span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] uppercase text-slate-400">
                        {data.data_source}
                      </span>
                    </div>
                    <div className="mt-1 flex items-baseline gap-3">
                      <span
                        className={`px-1 font-mono-num text-2xl font-bold text-white ${
                          flash === "up" ? "flash-up" : flash === "down" ? "flash-down" : ""
                        }`}
                      >
                        {formatPrice(liveTick ? liveTick.price : data.snapshot.price, data.currency)}
                      </span>
                      <span
                        className={`font-mono-num text-sm font-semibold ${
                          (liveTick ? liveTick.change_pct : data.snapshot.change_pct) >= 0
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }`}
                      >
                        {(liveTick ? liveTick.change_pct : data.snapshot.change_pct) >= 0 ? "+" : ""}
                        {(liveTick ? liveTick.change_pct : data.snapshot.change_pct).toFixed(2)}%
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
                      <button
                        onClick={() => setChartMode("area")}
                        className={`rounded-md px-2.5 py-1 font-semibold ${
                          chartMode === "area" ? "bg-cyan-500/20 text-cyan-300" : "text-slate-400"
                        }`}
                      >
                        Line+BB
                      </button>
                      <button
                        onClick={() => setChartMode("ohlc")}
                        className={`rounded-md px-2.5 py-1 font-semibold ${
                          chartMode === "ohlc" ? "bg-cyan-500/20 text-cyan-300" : "text-slate-400"
                        }`}
                      >
                        H/L Range
                      </button>
                    </div>
                    <button
                      onClick={() => onToggleWatchlist(data.symbol)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        isWatched
                          ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                          : "border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                      }`}
                    >
                      <Star className={`h-3.5 w-3.5 ${isWatched ? "fill-amber-400" : ""}`} />
                      {isWatched ? "Pinned" : "Watch"}
                    </button>
                    <button
                      onClick={() => onOpenBacktest(data.symbol, data.market)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                    >
                      <FlaskConical className="h-3.5 w-3.5" />
                      1Y Backtest
                    </button>
                    <button
                      onClick={() => onOpenOptions(data.symbol, data.market)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Option Chain
                    </button>
                  </div>
                </div>

                {/* Price + EMA + BB Chart */}
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={data.series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.32} />
                          <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="time" tick={{ fill: "#64748b", fontSize: 10 }} minTickGap={25} />
                      <YAxis
                        domain={["auto", "auto"]}
                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                        width={68}
                        tickFormatter={(v) => `${data.currency === "INR" ? "₹" : "$"}${Number(v).toLocaleString()}`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0f172a",
                          borderColor: "#334155",
                          fontSize: "11px",
                        }}
                      />
                      {chartMode === "ohlc" ? (
                        <>
                          <Line type="monotone" dataKey="high" name="High" stroke="#34d399" dot={false} strokeWidth={1.2} />
                          <Line type="monotone" dataKey="low" name="Low" stroke="#fb7185" dot={false} strokeWidth={1.2} />
                        </>
                      ) : (
                        <>
                          <Line
                            type="monotone"
                            dataKey="bb_upper"
                            name="BB Upper"
                            stroke="#475569"
                            strokeDasharray="3 3"
                            dot={false}
                            strokeWidth={1}
                          />
                          <Line
                            type="monotone"
                            dataKey="bb_lower"
                            name="BB Lower"
                            stroke="#475569"
                            strokeDasharray="3 3"
                            dot={false}
                            strokeWidth={1}
                          />
                        </>
                      )}
                      <Area
                        type="monotone"
                        dataKey="close"
                        name="Close"
                        stroke="#22d3ee"
                        strokeWidth={2.2}
                        fill="url(#priceFill)"
                      />
                      <Line type="monotone" dataKey="ema_9" name="EMA 9" stroke="#34d399" dot={false} strokeWidth={1.3} />
                      <Line type="monotone" dataKey="ema_21" name="EMA 21" stroke="#f59e0b" dot={false} strokeWidth={1.3} />
                      <Line type="monotone" dataKey="ema_50" name="EMA 50" stroke="#a78bfa" dot={false} strokeWidth={1.3} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                {/* RSI & MACD Subcharts */}
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3">
                    <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                      <span>RSI (14)</span>
                      <span className="font-mono-num text-slate-200">{data.snapshot.rsi_14}</span>
                    </div>
                    <div className="h-28">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={data.series}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis dataKey="time" hide />
                          <YAxis domain={[0, 100]} tick={{ fill: "#64748b", fontSize: 10 }} width={28} />
                          <ReferenceLine y={70} stroke="#f43f5e" strokeDasharray="2 2" />
                          <ReferenceLine y={30} stroke="#10b981" strokeDasharray="2 2" />
                          <Line type="monotone" dataKey="rsi_14" stroke="#38bdf8" dot={false} strokeWidth={1.5} />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3">
                    <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                      <span>MACD (12,26,9)</span>
                      <span className="font-mono-num text-slate-200">{data.snapshot.macd_hist}</span>
                    </div>
                    <div className="h-28">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={data.series}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis dataKey="time" hide />
                          <YAxis tick={{ fill: "#64748b", fontSize: 10 }} width={36} />
                          <ReferenceLine y={0} stroke="#475569" />
                          <Bar dataKey="macd_hist" fill="#06b6d4" />
                          <Line type="monotone" dataKey="macd" stroke="#34d399" dot={false} strokeWidth={1.3} />
                          <Line type="monotone" dataKey="macd_signal" stroke="#f59e0b" dot={false} strokeWidth={1.3} />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* AI Quant Plan & Factor Panel */}
            <div className="space-y-4 lg:col-span-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-400">
                    <BrainCircuit className="h-4 w-4" />
                    AI Quant Verdict
                  </div>
                  <span className={`rounded border px-2 py-0.5 text-[11px] font-bold ${signalStyle(data.ai.signal)}`}>
                    {data.ai.signal}
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <AiScoreRing score={data.ai.ai_score} size={58} />
                    <div>
                      <div className="text-xs text-slate-400">Conviction Score</div>
                      <div className="font-mono-num text-lg font-bold text-white">
                        {data.ai.ai_score}
                        <span className="text-xs text-slate-500">/100</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-400">Confidence</div>
                    <div className="font-mono-num text-lg font-semibold text-cyan-300">{data.ai.confidence}%</div>
                  </div>
                </div>

                {/* Factor Breakdown */}
                <div className="mt-4 space-y-2">
                  {Object.entries(data.ai.factor_scores).map(([k, v]) => (
                    <div key={k} className="text-xs">
                      <div className="mb-1 flex justify-between capitalize text-slate-300">
                        <span>{k}</span>
                        <span className="font-mono-num text-slate-200">{v}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full ${v >= 60 ? "bg-emerald-400" : v <= 40 ? "bg-rose-400" : "bg-cyan-400"}`}
                          style={{ width: `${v}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Trade Plan */}
                <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5 text-slate-200">
                      <Target className="h-3.5 w-3.5 text-emerald-400" />
                      Actionable {data.ai.trade_plan.bias} Setup
                    </span>
                    <span className="font-mono-num text-cyan-300">R:R {data.ai.trade_plan.risk_reward}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs font-mono-num">
                    <div className="rounded bg-slate-900 p-2">
                      <span className="block text-[10px] text-slate-500">ENTRY</span>
                      <span className="text-slate-100">{formatPrice(data.ai.trade_plan.entry, data.currency)}</span>
                    </div>
                    <div className="rounded bg-slate-900 p-2">
                      <span className="block text-[10px] text-slate-500">STOP LOSS</span>
                      <span className="text-rose-400">{formatPrice(data.ai.trade_plan.stop_loss, data.currency)}</span>
                    </div>
                    <div className="rounded bg-slate-900 p-2">
                      <span className="block text-[10px] text-slate-500">TARGET 1</span>
                      <span className="text-emerald-400">{formatPrice(data.ai.trade_plan.target_1, data.currency)}</span>
                    </div>
                    <div className="rounded bg-slate-900 p-2">
                      <span className="block text-[10px] text-slate-500">TARGET 2</span>
                      <span className="text-emerald-300">{formatPrice(data.ai.trade_plan.target_2, data.currency)}</span>
                    </div>
                  </div>

                  {/* Lot-Size & Risk Position Sizer */}
                  {(() => {
                    const tp = data.ai.trade_plan;
                    const riskPerUnit = Math.max(Math.abs(tp.entry - tp.stop_loss), tp.entry * 0.004);
                    const maxRiskAmt = (capital * riskPct) / 100;
                    const rawQty = maxRiskAmt / riskPerUnit;
                    const lotSize = data.market === "india" ? (NSE_LOT_SIZES[data.symbol] || 1) : 1;
                    const qty =
                      data.market === "crypto"
                        ? Number(rawQty.toFixed(3))
                        : Math.max(1, Math.floor(rawQty));
                    const lots = lotSize > 1 ? Math.max(1, Math.round(qty / lotSize)) : null;
                    const rewardAmt = Math.abs(tp.target_1 - tp.entry) * qty;
                    return (
                      <div className="mt-3 border-t border-slate-800 pt-2.5 text-[11px]">
                        <div className="mb-1.5 flex items-center justify-between text-slate-400">
                          <span>Risk Position Sizer</span>
                          <span className="font-mono-num text-cyan-300">
                            {lots ? `${lots} Lot (${lots * lotSize} qty)` : `${qty} units`}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-[10px] text-slate-500">
                            Capital ({data.currency})
                            <input
                              type="number"
                              value={capital}
                              onChange={(e) => setCapital(Math.max(100, Number(e.target.value)))}
                              className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono-num text-xs text-white"
                            />
                          </label>
                          <label className="text-[10px] text-slate-500">
                            Risk % / Trade
                            <input
                              type="number"
                              step="0.5"
                              value={riskPct}
                              onChange={(e) => setRiskPct(Math.max(0.25, Math.min(10, Number(e.target.value))))}
                              className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono-num text-xs text-white"
                            />
                          </label>
                        </div>
                        <div className="mt-2 flex items-center justify-between font-mono-num text-[10px]">
                          <span className="text-rose-300">Max Risk: {formatPrice(maxRiskAmt, data.currency)}</span>
                          <span className="text-emerald-300">Est T1 Gain: {formatPrice(rewardAmt, data.currency)}</span>
                        </div>
                        <button
                          onClick={() => {
                            onPaperTrade({
                              symbol: data.symbol,
                              display: data.display,
                              market: data.market,
                              currency: data.currency,
                              bias: tp.bias,
                              entry: liveTick ? liveTick.price : tp.entry,
                              stop_loss: tp.stop_loss,
                              target_1: tp.target_1,
                              qty,
                            });
                            setPaperSaved(true);
                            setTimeout(() => setPaperSaved(false), 1800);
                          }}
                          className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500/20 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-inset ring-emerald-500/35 hover:bg-emerald-500/30"
                        >
                          <Briefcase className="h-3.5 w-3.5" />
                          {paperSaved ? "Logged to Paper Desk!" : "Paper Trade This Setup"}
                        </button>
                      </div>
                    );
                  })()}
                </div>

                {/* Rationale */}
                <div className="mt-4 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">AI Rationale</div>
                  {data.ai.rationale.map((r, i) => (
                    <div key={i} className="flex gap-2 text-xs text-slate-300">
                      <span className="text-cyan-400">•</span>
                      <span>{r}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Support & Resistance Levels */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                  Pivot & Volatility Levels
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs font-mono-num">
                  <div className="rounded bg-slate-950/70 p-2">
                    <span className="block text-[10px] text-slate-500">R2 / R1</span>
                    <span className="text-rose-300">
                      {data.snapshot.levels.r2} / {data.snapshot.levels.r1}
                    </span>
                  </div>
                  <div className="rounded bg-slate-950/70 p-2">
                    <span className="block text-[10px] text-slate-500">PIVOT</span>
                    <span className="text-cyan-300">{data.snapshot.levels.pivot}</span>
                  </div>
                  <div className="rounded bg-slate-950/70 p-2">
                    <span className="block text-[10px] text-slate-500">S1 / S2</span>
                    <span className="text-emerald-300">
                      {data.snapshot.levels.s1} / {data.snapshot.levels.s2}
                    </span>
                  </div>
                </div>
                <div className="mt-2 flex justify-between text-[11px] text-slate-400 font-mono-num">
                  <span>ATR(14): {data.snapshot.atr_14} ({data.snapshot.atr_pct}%)</span>
                  <span>ADX: {data.snapshot.adx_14}</span>
                  <span>HV: {data.snapshot.realized_vol_pct}%</span>
                </div>
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
}
