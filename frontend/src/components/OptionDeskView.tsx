import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDownRight, ArrowUpRight, BrainCircuit, Layers, Radio, RefreshCw, Target } from "lucide-react";
import { api, formatPrice } from "../api";
import type { IndexMoversResponse, MarketSessions, MarketType } from "../types";

interface Props {
  activeMarket: "all" | MarketType;
  sessions: MarketSessions | null;
  onSelectAsset: (symbol: string, market: MarketType) => void;
  onOpenOptions: (symbol: string, market: MarketType) => void;
}

const INDEX_CHOICES: { symbol: string; market: MarketType; label: string; desc: string }[] = [
  { symbol: "NIFTY", market: "india", label: "NIFTY 50", desc: "India · Lot 75" },
  { symbol: "BANKNIFTY", market: "india", label: "BANK NIFTY", desc: "India · Lot 30" },
  { symbol: "SPY", market: "us", label: "SPY (S&P 500)", desc: "US · 100 sh" },
  { symbol: "QQQ", market: "us", label: "QQQ (Nasdaq)", desc: "US · 100 sh" },
];

export function OptionDeskView({ activeMarket, sessions, onSelectAsset, onOpenOptions }: Props) {
  const [indexSym, setIndexSym] = useState<string>(activeMarket === "us" ? "SPY" : "NIFTY");
  const [data, setData] = useState<IndexMoversResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastSync, setLastSync] = useState<string>("");

  useEffect(() => {
    if (activeMarket === "india") setIndexSym("NIFTY");
    else if (activeMarket === "us") setIndexSym("SPY");
  }, [activeMarket]);

  const currentMarket: MarketType = indexSym === "SPY" || indexSym === "QQQ" ? "us" : "india";
  const isExchangeOpen = Boolean(sessions?.[currentMarket]?.is_open);

  useEffect(() => {
    let active = true;
    const load = (isInitial: boolean) => {
      if (isInitial) setLoading(true);
      api
        .getIndexMovers(indexSym)
        .then((res) => {
          if (active) {
            setData(res);
            setLastSync(new Date().toLocaleTimeString());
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
  }, [indexSym, isExchangeOpen]);

  const totalAbs = data ? Math.max(1, Math.abs(data.summary.net_pull_pts) + Math.abs(data.summary.net_drag_pts)) : 1;
  const pullShare = data ? (Math.abs(data.summary.net_pull_pts) / totalAbs) * 100 : 50;

  return (
    <div className="space-y-5">
      {/* Header & Index Switcher */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <Target className="h-4 w-4 text-cyan-400" />
            Option Trading Desk — Index Pullers &amp; Draggers Analyzer
          </h2>
          <p className="text-xs text-slate-400">
            Tracks heavyweight constituent point contribution in real time alongside PCR, Max Pain &amp; Gamma Flip for high-conviction option entries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {INDEX_CHOICES.map((c) => (
            <button
              key={c.symbol}
              onClick={() => setIndexSym(c.symbol)}
              className={`rounded-xl border px-3 py-1.5 text-left transition ${
                indexSym === c.symbol
                  ? "border-cyan-400/60 bg-cyan-500/15 text-white"
                  : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700"
              }`}
            >
              <div className="text-xs font-bold">{c.label}</div>
              <div className="text-[10px] text-slate-400">{c.desc}</div>
            </button>
          ))}

          <button
            onClick={() => {
              setLoading(true);
              api
                .getIndexMovers(indexSym)
                .then((res) => {
                  setData(res);
                  setLastSync(new Date().toLocaleTimeString());
                })
                .finally(() => setLoading(false));
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-500/50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-cyan-400" : ""}`} />
            Sync
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="h-96 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />
      ) : (
        data && (
          <>
            {/* Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/50 px-4 py-2 text-xs">
              <div className="flex items-center gap-2">
                <Radio className={`h-3.5 w-3.5 ${isExchangeOpen ? "animate-pulse text-emerald-400" : "text-amber-400"}`} />
                <span className={isExchangeOpen ? "font-medium text-emerald-300" : "font-medium text-amber-300"}>
                  {isExchangeOpen
                    ? `LIVE SESSION — Auto-syncing ${data.symbol} Pullers & Draggers every 8s`
                    : `EXCHANGE CLOSED (${sessions?.[currentMarket]?.detail || "After Hours"}) — Showing last session Pullers & Draggers`}
                </span>
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                Spot: <strong className="text-white">{formatPrice(data.spot, data.currency)}</strong> · Chain: {data.data_source}
                {lastSync ? ` · ${lastSync}` : ""}
              </div>
            </div>

            {/* Tug-of-War + AI Option Trade Co-Pilot */}
            <div className="grid gap-5 lg:grid-cols-12">
              {/* Option Trade Signal Card */}
              <div
                className={`rounded-2xl border p-5 lg:col-span-5 ${
                  data.option_trade_signal.bias === "BULLISH"
                    ? "border-emerald-500/40 bg-gradient-to-br from-emerald-950/35 via-slate-900 to-slate-950"
                    : data.option_trade_signal.bias === "BEARISH"
                      ? "border-rose-500/40 bg-gradient-to-br from-rose-950/35 via-slate-900 to-slate-950"
                      : "border-amber-500/40 bg-gradient-to-br from-amber-950/25 via-slate-900 to-slate-950"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-cyan-300">
                    <BrainCircuit className="h-4 w-4" />
                    Option Trade Co-Pilot
                  </span>
                  <button
                    onClick={() => onOpenOptions(data.symbol, data.market)}
                    className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/25"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    Full Chain
                  </button>
                </div>

                <h3 className="mt-2 text-base font-extrabold text-white">{data.option_trade_signal.verdict}</h3>

                {data.option_trade_signal.suggested_trade?.instrument && (
                  <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/85 p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-cyan-300">{data.option_trade_signal.suggested_trade.instrument}</span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 font-mono-num text-[10px] text-slate-300">
                        Lot {data.option_trade_signal.suggested_trade.lot_size}
                      </span>
                    </div>

                    <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono-num text-xs">
                      <div className="rounded-lg bg-slate-900 p-2">
                        <div className="text-[9px] text-slate-500">PREMIUM</div>
                        <div className="font-bold text-white">
                          {formatPrice(data.option_trade_signal.suggested_trade.entry_premium || 0, data.currency)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900 p-2">
                        <div className="text-[9px] text-slate-500">TARGET</div>
                        <div className="font-bold text-emerald-400">
                          {formatPrice(data.option_trade_signal.suggested_trade.target_premium || 0, data.currency)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900 p-2">
                        <div className="text-[9px] text-slate-500">STOP LOSS</div>
                        <div className="font-bold text-rose-400">
                          {formatPrice(data.option_trade_signal.suggested_trade.stop_loss_premium || 0, data.currency)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono-num text-[11px] text-slate-400">
                      <span>
                        1 Lot Capital:{" "}
                        <strong className="text-slate-100">
                          {formatPrice(data.option_trade_signal.suggested_trade.capital_per_lot || 0, data.currency)}
                        </strong>
                      </span>
                      <span>
                        Δ {data.option_trade_signal.suggested_trade.delta} · Θ {data.option_trade_signal.suggested_trade.theta}
                      </span>
                    </div>
                  </div>
                )}

                <div className="mt-3 space-y-1.5">
                  {data.option_trade_signal.reasons.map((r, i) => (
                    <div key={i} className="flex gap-2 text-xs text-slate-300">
                      <span className="text-cyan-400">•</span>
                      <span>{r}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tug-of-War & Points Impact Chart */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-7">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-2.5">
                    <div className="text-[10px] uppercase text-emerald-300/80">Total Pull</div>
                    <div className="font-mono-num text-base font-bold text-emerald-400">
                      +{data.summary.net_pull_pts} pts
                    </div>
                  </div>
                  <div className="rounded-xl border border-rose-500/25 bg-rose-950/20 p-2.5">
                    <div className="text-[10px] uppercase text-rose-300/80">Total Drag</div>
                    <div className="font-mono-num text-base font-bold text-rose-400">{data.summary.net_drag_pts} pts</div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                    <div className="text-[10px] uppercase text-slate-400">Net Impact</div>
                    <div
                      className={`font-mono-num text-base font-bold ${
                        data.summary.net_impact_pts >= 0 ? "text-emerald-300" : "text-rose-300"
                      }`}
                    >
                      {data.summary.net_impact_pts >= 0 ? "+" : ""}
                      {data.summary.net_impact_pts} pts
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                    <div className="text-[10px] uppercase text-slate-400">Adv / Dec Breadth</div>
                    <div className="font-mono-num text-base font-bold text-cyan-300">
                      {data.summary.advancers} / {data.summary.decliners} ({data.summary.breadth_pct}%)
                    </div>
                  </div>
                </div>

                {/* Tug-of-War Progress Bar */}
                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-[10px] font-semibold">
                    <span className="text-emerald-400">Bulls Pull ({pullShare.toFixed(0)}%)</span>
                    <span className="text-rose-400">Bears Drag ({(100 - pullShare).toFixed(0)}%)</span>
                  </div>
                  <div className="flex h-2.5 overflow-hidden rounded-full bg-rose-500/50">
                    <div className="bg-emerald-400 transition-all" style={{ width: `${pullShare}%` }} />
                  </div>
                </div>

                {/* Constituent Index Points Waterfall */}
                <div className="mt-4 h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.all_constituents} margin={{ top: 6, right: 8, left: 0, bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="symbol" tick={{ fill: "#94a3b8", fontSize: 9 }} interval={0} angle={-28} textAnchor="end" height={45} />
                      <YAxis tick={{ fill: "#64748b", fontSize: 10 }} width={44} />
                      <ReferenceLine y={0} stroke="#64748b" />
                      <Tooltip
                        contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: "11px" }}
                        formatter={(value: any) => [`${Number(value) >= 0 ? "+" : ""}${value} pts`, "Index Impact"]}
                      />
                      <Bar dataKey="pts_impact" name="Index Points">
                        {data.all_constituents.map((entry) => (
                          <Cell key={entry.symbol} fill={entry.pts_impact >= 0 ? "#10b981" : "#f43f5e"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Pullers & Draggers Side-by-Side Tables */}
            <div className="grid gap-5 md:grid-cols-2">
              {/* Top Pullers */}
              <div className="rounded-2xl border border-emerald-500/30 bg-slate-900/60 p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-emerald-300">
                  <ArrowUpRight className="h-4 w-4" />
                  Top Index Pullers (Supporting Calls / Upside)
                </h3>
                {data.pullers.length === 0 ? (
                  <div className="rounded-xl bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                    No constituent stocks are pulling {data.symbol} up right now.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {data.pullers.map((p) => (
                      <div
                        key={p.symbol}
                        onClick={() => onSelectAsset(p.symbol, p.market)}
                        className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2.5 hover:border-emerald-500/40"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white">{p.symbol}</span>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono-num text-[10px] text-slate-400">
                              Wt {p.weight_pct}%
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">{p.name}</div>
                        </div>
                        <div className="text-right font-mono-num">
                          <div className="text-xs font-bold text-emerald-400">+{p.pts_impact} pts</div>
                          <div className="text-[11px] text-slate-300">
                            {formatPrice(p.price, data.currency)} (+{p.change_pct.toFixed(2)}%)
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Top Draggers */}
              <div className="rounded-2xl border border-rose-500/30 bg-slate-900/60 p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-rose-300">
                  <ArrowDownRight className="h-4 w-4" />
                  Top Index Draggers (Pressuring Puts / Downside)
                </h3>
                {data.draggers.length === 0 ? (
                  <div className="rounded-xl bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                    No constituent stocks are dragging {data.symbol} down right now.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {data.draggers.map((d) => (
                      <div
                        key={d.symbol}
                        onClick={() => onSelectAsset(d.symbol, d.market)}
                        className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2.5 hover:border-rose-500/40"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white">{d.symbol}</span>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono-num text-[10px] text-slate-400">
                              Wt {d.weight_pct}%
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">{d.name}</div>
                        </div>
                        <div className="text-right font-mono-num">
                          <div className="text-xs font-bold text-rose-400">{d.pts_impact} pts</div>
                          <div className="text-[11px] text-slate-300">
                            {formatPrice(d.price, data.currency)} ({d.change_pct.toFixed(2)}%)
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
}
