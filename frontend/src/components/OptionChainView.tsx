import { useEffect, useMemo, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BrainCircuit, Flame, Layers, Radio, RefreshCw, Search, Sliders, Trash2, Zap } from "lucide-react";
import { api, formatPrice } from "../api";
import { simulateStrategy } from "../bsm";
import type { LiveTick, MarketSessions, MarketType, OptionChainResponse, StrategyLeg } from "../types";

interface Props {
  symbol: string;
  market: MarketType;
  liveTick?: LiveTick;
  flash?: "up" | "down";
  sessions?: MarketSessions | null;
  onChangeTarget: (symbol: string, market: MarketType) => void;
}

const OPTION_GROUPS: { market: MarketType; label: string; items: { symbol: string; label: string }[] }[] = [
  {
    market: "india",
    label: "India NSE F&O",
    items: [
      { symbol: "NIFTY", label: "NIFTY" },
      { symbol: "BANKNIFTY", label: "BANKNIFTY" },
      { symbol: "RELIANCE", label: "RELIANCE" },
      { symbol: "HDFCBANK", label: "HDFCBANK" },
    ],
  },
  {
    market: "us",
    label: "US Options",
    items: [
      { symbol: "SPY", label: "SPY" },
      { symbol: "QQQ", label: "QQQ" },
      { symbol: "NVDA", label: "NVDA" },
      { symbol: "TSLA", label: "TSLA" },
      { symbol: "AAPL", label: "AAPL" },
    ],
  },
  {
    market: "crypto",
    label: "Crypto Options",
    items: [
      { symbol: "BTCUSDT", label: "BTC" },
      { symbol: "ETHUSDT", label: "ETH" },
    ],
  },
];

export function OptionChainView({ symbol, market, liveTick, flash, sessions, onChangeTarget }: Props) {
  const [expiry, setExpiry] = useState<string | undefined>(undefined);
  const [showGreeks, setShowGreeks] = useState(true);
  const [customTicker, setCustomTicker] = useState("");
  const [customMarket, setCustomMarket] = useState<MarketType>(market);
  const [data, setData] = useState<OptionChainResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastChainSync, setLastChainSync] = useState<string>("");

  // Interactive Sandbox state
  const [sandboxLegs, setSandboxLegs] = useState<StrategyLeg[]>([]);
  const [ivShockPct, setIvShockPct] = useState(0);
  const [daysElapsed, setDaysElapsed] = useState(0);

  const isExchangeOpen = market === "crypto" || Boolean(sessions?.[market]?.is_open);

  useEffect(() => {
    setExpiry(undefined);
    setSandboxLegs([]);
    setIvShockPct(0);
    setDaysElapsed(0);
  }, [symbol, market]);

  useEffect(() => {
    let active = true;
    const load = (isInitial: boolean) => {
      if (isInitial) setLoading(true);
      api
        .getOptionChain(symbol, market, expiry)
        .then((res) => {
          if (active) {
            setData(res);
            setLastChainSync(new Date().toLocaleTimeString());
            if (isInitial && res.ai_strategy?.legs?.length) {
              setSandboxLegs(
                res.ai_strategy.legs.map((l) => ({
                  ...l,
                  qty: 1,
                  iv: res.metrics.atm_iv,
                })),
              );
            }
          }
        })
        .finally(() => {
          if (active && isInitial) setLoading(false);
        });
    };

    load(true);
    if (!isExchangeOpen) {
      return () => {
        active = false;
      };
    }
    const timer = setInterval(() => load(false), 8000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [symbol, market, expiry, isExchangeOpen]);

  const handleCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTicker.trim()) return;
    onChangeTarget(customTicker.trim().toUpperCase(), customMarket);
    setCustomTicker("");
  };

  const addLeg = (action: "BUY" | "SELL", type: "CALL" | "PUT", strike: number, premium: number, iv: number) => {
    setSandboxLegs((prev) => [...prev, { action, type, strike, premium, iv, qty: 1 }]);
  };

  const loadAiStrategy = () => {
    if (!data?.ai_strategy?.legs) return;
    setSandboxLegs(data.ai_strategy.legs.map((l) => ({ ...l, qty: 1, iv: data.metrics.atm_iv })));
    setIvShockPct(0);
    setDaysElapsed(0);
  };

  const sim = useMemo(() => {
    if (!data || sandboxLegs.length === 0) return null;
    const spot = liveTick ? liveTick.price : data.metrics.spot;
    return simulateStrategy(
      sandboxLegs,
      spot,
      data.metrics.atm_iv,
      data.metrics.dte_days,
      daysElapsed,
      ivShockPct,
      data.chain.map((c) => c.strike),
    );
  }, [data, sandboxLegs, liveTick, daysElapsed, ivShockPct]);

  const maxOi = data ? Math.max(1, ...data.chain.map((r) => Math.max(r.call_oi, r.put_oi))) : 1;

  return (
    <div className="space-y-5">
      {/* Selector Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          {OPTION_GROUPS.map((grp) => (
            <div key={grp.market} className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800/80 bg-slate-950/60 px-2 py-1">
              <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{grp.label}:</span>
              {grp.items.map((p) => (
                <button
                  key={p.symbol}
                  onClick={() => onChangeTarget(p.symbol, grp.market)}
                  className={`rounded-md px-2 py-0.5 text-xs font-semibold transition ${
                    symbol === p.symbol
                      ? "bg-cyan-500 text-slate-950"
                      : "text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          ))}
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
                placeholder="Ticker..."
                className="w-28 rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <button type="submit" className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-cyan-300">
              Load
            </button>
          </form>

          {data && data.expiries.length > 0 && (
            <select
              value={data.selected_expiry}
              onChange={(e) => setExpiry(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono-num text-cyan-300"
            >
              {data.expiries.map((exp) => (
                <option key={exp} value={exp}>
                  Exp: {exp}
                </option>
              ))}
            </select>
          )}

          <button
            onClick={() => setShowGreeks(!showGreeks)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
              showGreeks
                ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-300"
                : "border-slate-700 bg-slate-900 text-slate-400"
            }`}
          >
            {showGreeks ? "Greeks: ON" : "Greeks: OFF"}
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="h-96 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />
      ) : (
        data && (
          <>
            {/* Live / Exchange Status Banner */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-900/50 px-3.5 py-2 text-xs">
              <div className="flex items-center gap-2">
                <Radio className={`h-3.5 w-3.5 ${isExchangeOpen ? "animate-pulse text-emerald-400" : "text-amber-400"}`} />
                {isExchangeOpen ? (
                  <span className="font-medium text-emerald-300">
                    LIVE MARKET — Auto-syncing {data.symbol} option premiums & OI every 8s
                  </span>
                ) : (
                  <span className="font-medium text-amber-300">
                    EXCHANGE CLOSED ({sessions?.[market]?.detail || "Weekend / After Hours"}) — Showing last closing premiums & OI
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 font-mono-num text-[11px] text-slate-400">
                <span>Feed: {data.data_source}</span>
                {lastChainSync && <span>· Synced {lastChainSync}</span>}
                <button
                  onClick={() => {
                    setLoading(true);
                    api
                      .getOptionChain(symbol, market, expiry)
                      .then((res) => {
                        setData(res);
                        setLastChainSync(new Date().toLocaleTimeString());
                      })
                      .finally(() => setLoading(false));
                  }}
                  className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-0.5 text-slate-300 hover:border-cyan-500/50 hover:text-white"
                >
                  <RefreshCw className="h-3 w-3" />
                  Sync
                </button>
              </div>
            </div>

            {/* Key Option Pro Metrics */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 lg:grid-cols-10">
              {[
                [
                  "Spot Price",
                  formatPrice(liveTick ? liveTick.price : data.metrics.spot, data.currency),
                  `text-white ${flash === "up" ? "flash-up" : flash === "down" ? "flash-down" : ""}`,
                ],
                ["PCR (OI)", `${data.metrics.pcr_oi}`, data.metrics.pcr_oi >= 1 ? "text-emerald-400" : "text-rose-400"],
                ["Max Pain", `${data.metrics.max_pain}`, "text-amber-300"],
                ["Gamma Flip", `${data.metrics.gamma_flip ?? data.metrics.atm_strike}`, "text-sky-300"],
                ["ATM Straddle", formatPrice(data.metrics.atm_straddle ?? 0, data.currency), "text-cyan-300"],
                ["ATM IV / Skew", `${data.metrics.atm_iv}% (${(data.metrics.iv_skew ?? 0) >= 0 ? "+" : ""}${data.metrics.iv_skew ?? 0})`, "text-indigo-300"],
                ["Put Wall", `${data.metrics.put_wall_support}`, "text-emerald-300"],
                ["Call Wall", `${data.metrics.call_wall_resistance}`, "text-rose-300"],
                ["Exp. Move", `±${data.metrics.expected_move_pct}%`, "text-purple-300"],
                ["DTE / IVR", `${data.metrics.dte_days}d · R${data.metrics.iv_rank}`, "text-slate-300"],
              ].map(([label, val, cls]) => (
                <div key={label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
                  <div className="text-[9px] uppercase tracking-wider text-slate-400">{label}</div>
                  <div className={`mt-1 truncate font-mono-num text-xs font-bold ${cls}`}>{val}</div>
                </div>
              ))}
            </div>

            {/* Unusual Options Activity (UOA) Radar */}
            {data.uoa_alerts && data.uoa_alerts.length > 0 && (
              <div className="rounded-2xl border border-amber-500/25 bg-gradient-to-r from-amber-950/20 via-slate-900/70 to-slate-900/70 p-3.5">
                <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <Zap className="h-3.5 w-3.5" />
                  Unusual Options Activity (Vol / OI Sweep Radar)
                </div>
                <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  {data.uoa_alerts.map((u, i) => (
                    <div
                      key={i}
                      onClick={() => addLeg("BUY", u.side, u.strike, u.ltp, u.iv)}
                      className="cursor-pointer rounded-xl border border-slate-800 bg-slate-950/80 p-2.5 text-xs transition hover:border-amber-500/50"
                      title="Click to add to Strategy Sandbox"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono-num font-bold text-white">
                          {u.strike} {u.side === "CALL" ? "CE" : "PE"}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                            u.side === "CALL" ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {u.tag}
                        </span>
                      </div>
                      <div className="mt-1 flex justify-between font-mono-num text-[10px] text-slate-400">
                        <span>Vol/OI {u.vol_oi_ratio}x</span>
                        <span>LTP {u.ltp}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Interactive Strategy Sandbox + OI/GEX/Skew Charts */}
            <div className="grid gap-5 lg:grid-cols-12">
              {/* Click-to-Build Strategy Sandbox */}
              <div className="rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-slate-900 to-[#0a1529] p-4 lg:col-span-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-cyan-400">
                    <BrainCircuit className="h-4 w-4" />
                    Interactive Strategy Sandbox
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={loadAiStrategy}
                      className="rounded-lg bg-cyan-500/15 px-2 py-1 text-[10px] font-semibold text-cyan-300 hover:bg-cyan-500/25"
                    >
                      AI Preset
                    </button>
                    <button
                      onClick={() => setSandboxLegs([])}
                      className="rounded-lg border border-slate-700 px-2 py-1 text-[10px] text-slate-400 hover:text-rose-300"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {data.ai_strategy?.name && (
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    <strong className="text-slate-200">{data.ai_strategy.name}:</strong> {data.ai_strategy.thesis}
                  </p>
                )}

                {/* Legs List */}
                <div className="mt-3 max-h-36 space-y-1.5 overflow-y-auto pr-1">
                  {sandboxLegs.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-700 p-3 text-center text-xs text-slate-400">
                      Click <strong>+B</strong> or <strong>-S</strong> on any strike in the chain below to build a custom spread.
                    </div>
                  ) : (
                    sandboxLegs.map((leg, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between rounded-lg bg-slate-950/80 px-2.5 py-1.5 text-xs font-mono-num"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              leg.action === "BUY" ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                            }`}
                          >
                            {leg.action}
                          </span>
                          <span className="text-slate-100">
                            {leg.strike} {leg.type}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400">@{leg.premium}</span>
                          <button
                            onClick={() => setSandboxLegs((prev) => prev.filter((_, idx) => idx !== i))}
                            className="text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* What-If Sliders */}
                {sim && (
                  <>
                    <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-[11px]">
                      <div>
                        <div className="flex justify-between text-slate-400">
                          <span className="flex items-center gap-1">
                            <Sliders className="h-3 w-3 text-cyan-400" />
                            IV Shock
                          </span>
                          <span className="font-mono-num text-cyan-300">
                            {ivShockPct >= 0 ? "+" : ""}
                            {ivShockPct}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-30}
                          max={50}
                          step={2}
                          value={ivShockPct}
                          onChange={(e) => setIvShockPct(Number(e.target.value))}
                          className="mt-1 w-full accent-cyan-400"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-slate-400">
                          <span>Days Forward</span>
                          <span className="font-mono-num text-amber-300">
                            +{daysElapsed}d / {data.metrics.dte_days}d
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(1, Math.floor(data.metrics.dte_days))}
                          step={0.5}
                          value={daysElapsed}
                          onChange={(e) => setDaysElapsed(Number(e.target.value))}
                          className="mt-1 w-full accent-amber-400"
                        />
                      </div>
                    </div>

                    {/* Portfolio Greeks & POP */}
                    <div className="mt-3 grid grid-cols-4 gap-1.5 text-center font-mono-num text-[10px]">
                      <div className="rounded bg-slate-950/70 p-1.5">
                        <div className="text-slate-500">POP</div>
                        <div className="font-bold text-emerald-300">{sim.popPct}%</div>
                      </div>
                      <div className="rounded bg-slate-950/70 p-1.5">
                        <div className="text-slate-500">NET Δ / Θ</div>
                        <div className="font-bold text-cyan-300">
                          {sim.netDelta} / {sim.netTheta}
                        </div>
                      </div>
                      <div className="rounded bg-slate-950/70 p-1.5">
                        <div className="text-slate-500">MAX PROF</div>
                        <div className="font-bold text-emerald-400">{sim.maxProfit}</div>
                      </div>
                      <div className="rounded bg-slate-950/70 p-1.5">
                        <div className="text-slate-500">MAX LOSS</div>
                        <div className="font-bold text-rose-400">{sim.maxLoss}</div>
                      </div>
                    </div>

                    {/* Dual T+0 vs Expiry Payoff Curve */}
                    <div className="mt-3 h-40 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={sim.curve}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis dataKey="price" tick={{ fill: "#64748b", fontSize: 10 }} />
                          <YAxis tick={{ fill: "#64748b", fontSize: 10 }} width={44} />
                          <ReferenceLine y={0} stroke="#475569" />
                          <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: "11px" }} />
                          <Area
                            type="monotone"
                            dataKey="expiryPnl"
                            name="At Expiry P&L"
                            stroke="#22d3ee"
                            fill="#06b6d4"
                            fillOpacity={0.18}
                          />
                          <Line
                            type="monotone"
                            dataKey="tPlusPnl"
                            name={`T+${daysElapsed}d P&L`}
                            stroke="#fbbf24"
                            dot={false}
                            strokeWidth={1.8}
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </>
                )}
              </div>

              {/* OI Walls + GEX + IV Skew Smile */}
              <div className="grid gap-4 lg:col-span-7">
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                  <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-300">
                    <span className="flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5 text-cyan-400" />
                      Call OI vs Put OI Walls by Strike
                    </span>
                    <span className="font-mono-num text-[11px] text-slate-400">
                      ATM: {data.metrics.atm_strike} | Max Pain: {data.metrics.max_pain}
                    </span>
                  </div>
                  <div className="h-40">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.chain}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="strike" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                        <YAxis tick={{ fill: "#64748b", fontSize: 10 }} width={48} />
                        <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: "11px" }} />
                        <Bar dataKey="call_oi" name="Call OI" fill="#f43f5e" radius={[2, 2, 0, 0]} />
                        <Bar dataKey="put_oi" name="Put OI" fill="#10b981" radius={[2, 2, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                    <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-300">
                      <span>Net Gamma Exposure (GEX)</span>
                      <span className="font-mono-num text-[10px] text-sky-300">Flip: {data.metrics.gamma_flip}</span>
                    </div>
                    <div className="h-32">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.chain}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis dataKey="strike" tick={{ fill: "#94a3b8", fontSize: 9 }} />
                          <YAxis tick={{ fill: "#64748b", fontSize: 9 }} width={40} />
                          <ReferenceLine y={0} stroke="#475569" />
                          <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: "11px" }} />
                          <Bar dataKey="net_gex" name="Net GEX" fill="#38bdf8" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                    <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-300">
                      <span className="flex items-center gap-1">
                        <Flame className="h-3.5 w-3.5 text-purple-400" />
                        Volatility Skew Smile (IV%)
                      </span>
                    </div>
                    <div className="h-32">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={data.chain}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis dataKey="strike" tick={{ fill: "#94a3b8", fontSize: 9 }} />
                          <YAxis tick={{ fill: "#64748b", fontSize: 9 }} width={34} domain={["auto", "auto"]} />
                          <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: "11px" }} />
                          <Line type="monotone" dataKey="call_iv" name="Call IV%" stroke="#34d399" dot={false} strokeWidth={1.6} />
                          <Line type="monotone" dataKey="put_iv" name="Put IV%" stroke="#fb7185" dot={false} strokeWidth={1.6} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Split Option Chain Table with Click-to-Add Legs */}
            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
              <table className="w-full min-w-[1060px] border-collapse text-right font-mono-num text-[11px]">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/90 text-[10px] uppercase tracking-wider text-slate-400">
                    <th colSpan={showGreeks ? 8 : 5} className="border-r border-slate-800 py-2 text-center text-emerald-400">
                      CALLS (CE) — Click +B / -S to Add Leg
                    </th>
                    <th className="bg-slate-900 py-2 text-center text-cyan-300">STRIKE</th>
                    <th colSpan={showGreeks ? 8 : 5} className="border-l border-slate-800 py-2 text-center text-rose-400">
                      PUTS (PE) — Click +B / -S to Add Leg
                    </th>
                  </tr>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-[10px] text-slate-400">
                    <th className="px-2 py-2 text-left">Trade</th>
                    {showGreeks && <th className="px-2 py-2">Theta</th>}
                    {showGreeks && <th className="px-2 py-2">Vega</th>}
                    {showGreeks && <th className="px-2 py-2">Delta</th>}
                    <th className="px-2 py-2">OI</th>
                    <th className="px-2 py-2">Chg OI</th>
                    <th className="px-2 py-2">IV%</th>
                    <th className="border-r border-slate-800 px-2.5 py-2 text-slate-200">LTP</th>

                    <th className="bg-slate-900/90 px-3 py-2 text-center text-cyan-300">Strike</th>

                    <th className="border-l border-slate-800 px-2.5 py-2 text-slate-200">LTP</th>
                    <th className="px-2 py-2">IV%</th>
                    <th className="px-2 py-2">Chg OI</th>
                    <th className="px-2 py-2">OI</th>
                    {showGreeks && <th className="px-2 py-2">Delta</th>}
                    {showGreeks && <th className="px-2 py-2">Vega</th>}
                    {showGreeks && <th className="px-2 py-2">Theta</th>}
                    <th className="px-2 py-2 text-right">Trade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {data.chain.map((r) => {
                    const itmCall = r.strike < data.metrics.spot;
                    const itmPut = r.strike > data.metrics.spot;
                    return (
                      <tr
                        key={r.strike}
                        className={`${r.is_atm ? "bg-cyan-500/10 ring-1 ring-inset ring-cyan-500/40" : "hover:bg-slate-800/35"}`}
                      >
                        <td className="px-2 py-1.5 text-left">
                          <div className="inline-flex gap-1">
                            <button
                              onClick={() => addLeg("BUY", "CALL", r.strike, r.call_ltp, r.call_iv)}
                              className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                            >
                              +B
                            </button>
                            <button
                              onClick={() => addLeg("SELL", "CALL", r.strike, r.call_ltp, r.call_iv)}
                              className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-bold text-rose-300 hover:bg-rose-500/30"
                            >
                              -S
                            </button>
                          </div>
                        </td>
                        {showGreeks && <td className="px-2 py-1.5 text-slate-400">{r.call_theta}</td>}
                        {showGreeks && <td className="px-2 py-1.5 text-slate-400">{r.call_vega}</td>}
                        {showGreeks && <td className="px-2 py-1.5 text-emerald-300">{r.call_delta.toFixed(2)}</td>}
                        <td className={`relative px-2 py-1.5 ${itmCall ? "bg-emerald-950/15" : ""}`}>
                          <div
                            className="absolute inset-y-1 right-0 bg-rose-500/15"
                            style={{ width: `${Math.min(100, (r.call_oi / maxOi) * 100)}%` }}
                          />
                          <span className="relative text-slate-200">{r.call_oi.toLocaleString()}</span>
                        </td>
                        <td className={`px-2 py-1.5 ${r.call_chg_oi >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                          {data.data_source === "live_nse"
                            ? `${r.call_chg_oi >= 0 ? "+" : ""}${r.call_chg_oi.toLocaleString()}`
                            : "—"}
                        </td>
                        <td className="px-2 py-1.5 text-slate-400">{r.call_iv.toFixed(1)}%</td>
                        <td className="border-r border-slate-800 px-2.5 py-1.5 font-semibold text-white">
                          {r.call_ltp.toFixed(2)}
                        </td>

                        <td className="bg-slate-900/90 px-3 py-1.5 text-center font-bold text-cyan-300">
                          {r.strike}
                          {r.is_atm && <span className="ml-1 rounded bg-cyan-500/20 px-1 text-[9px]">ATM</span>}
                        </td>

                        <td className="border-l border-slate-800 px-2.5 py-1.5 font-semibold text-white">
                          {r.put_ltp.toFixed(2)}
                        </td>
                        <td className="px-2 py-1.5 text-slate-400">{r.put_iv.toFixed(1)}%</td>
                        <td className={`px-2 py-1.5 ${r.put_chg_oi >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                          {data.data_source === "live_nse"
                            ? `${r.put_chg_oi >= 0 ? "+" : ""}${r.put_chg_oi.toLocaleString()}`
                            : "—"}
                        </td>
                        <td className={`relative px-2 py-1.5 ${itmPut ? "bg-rose-950/15" : ""}`}>
                          <div
                            className="absolute inset-y-1 left-0 bg-emerald-500/15"
                            style={{ width: `${Math.min(100, (r.put_oi / maxOi) * 100)}%` }}
                          />
                          <span className="relative text-slate-200">{r.put_oi.toLocaleString()}</span>
                        </td>
                        {showGreeks && <td className="px-2 py-1.5 text-rose-300">{r.put_delta.toFixed(2)}</td>}
                        {showGreeks && <td className="px-2 py-1.5 text-slate-400">{r.put_vega}</td>}
                        {showGreeks && <td className="px-2 py-1.5 text-slate-400">{r.put_theta}</td>}
                        <td className="px-2 py-1.5 text-right">
                          <div className="inline-flex gap-1">
                            <button
                              onClick={() => addLeg("BUY", "PUT", r.strike, r.put_ltp, r.put_iv)}
                              className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                            >
                              +B
                            </button>
                            <button
                              onClick={() => addLeg("SELL", "PUT", r.strike, r.put_ltp, r.put_iv)}
                              className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-bold text-rose-300 hover:bg-rose-500/30"
                            >
                              -S
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )
      )}
    </div>
  );
}
