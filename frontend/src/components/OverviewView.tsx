import { Activity, ArrowUpRight, BarChart3, Cpu, Flame, Layers, Radio, TrendingDown, TrendingUp } from "lucide-react";
import { formatPrice, signalStyle } from "../api";
import type { MarketSessions, MarketType, OverviewResponse, ScreenerItem } from "../types";
import { AiScoreRing } from "./AiScoreRing";

interface Props {
  data: OverviewResponse | null;
  loading: boolean;
  flashMap: Record<string, "up" | "down">;
  sessions: MarketSessions | null;
  onSelectAsset: (symbol: string, market: MarketType) => void;
  onOpenOptions: (symbol: string, market: MarketType) => void;
}

function PickCard({
  item,
  flash,
  onSelect,
  onOptions,
}: {
  item: ScreenerItem;
  flash?: "up" | "down";
  onSelect: () => void;
  onOptions: () => void;
}) {
  const pos = item.change_pct >= 0;
  const flashCls = flash === "up" ? "flash-up" : flash === "down" ? "flash-down" : "";

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-900/55 p-4 backdrop-blur-md transition duration-200 hover:-translate-y-0.5 hover:border-cyan-500/45 hover:bg-slate-900/80 hover:shadow-lg hover:shadow-cyan-500/5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-bold tracking-tight text-white">{item.display}</span>
            <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${signalStyle(item.signal)}`}>
              {item.signal}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-400">{item.name}</p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="text-right">
            <div className={`px-1 font-mono-num text-sm font-bold text-slate-100 ${flashCls}`}>
              {formatPrice(item.price, item.currency)}
            </div>
            <div className={`font-mono-num text-xs font-semibold ${pos ? "text-emerald-400" : "text-rose-400"}`}>
              {pos ? "+" : ""}
              {item.change_pct.toFixed(2)}%
            </div>
          </div>
          <AiScoreRing score={item.ai_score} size={42} />
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between text-[11px]">
        <span className="font-mono-num text-slate-400">
          RSI <span className="text-slate-200">{item.rsi_14}</span> · RVOL{" "}
          <span className="text-cyan-300">{item.rvol}x</span>
        </span>
        <span className="font-mono-num text-slate-400">
          Conf <span className="text-slate-200">{item.confidence}%</span>
        </span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl border border-slate-800/80 bg-slate-950/75 p-2 text-[11px] font-mono-num">
        <div>
          <span className="block text-[9px] uppercase text-slate-500">Entry</span>
          <span className="text-slate-200">{formatPrice(item.trade_plan.entry, item.currency)}</span>
        </div>
        <div>
          <span className="block text-[9px] uppercase text-slate-500">Target 1</span>
          <span className="text-emerald-400">{formatPrice(item.trade_plan.target_1, item.currency)}</span>
        </div>
        <div>
          <span className="block text-[9px] uppercase text-slate-500">Stop</span>
          <span className="text-rose-400">{formatPrice(item.trade_plan.stop_loss, item.currency)}</span>
        </div>
      </div>

      <div className="mt-3 flex gap-2">
        <button
          onClick={onSelect}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500/20 to-teal-500/15 px-2.5 py-1.5 text-xs font-semibold text-cyan-300 ring-1 ring-inset ring-cyan-500/30 transition hover:from-cyan-500/30 hover:to-teal-500/25"
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Deep Chart
        </button>
        <button
          onClick={onOptions}
          className="flex items-center justify-center gap-1 rounded-xl border border-slate-700/80 bg-slate-950/60 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-cyan-500/40 hover:text-white"
        >
          <Layers className="h-3.5 w-3.5" />
          Chain
        </button>
      </div>
    </div>
  );
}

export function OverviewView({ data, loading, flashMap, sessions, onSelectAsset, onOpenOptions }: Props) {
  if (loading && !data) {
    return (
      <div className="grid gap-4 md:grid-cols-3">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="h-36 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />
        ))}
      </div>
    );
  }
  if (!data) return null;

  const { regime, benchmarks, top_picks } = data;

  return (
    <div className="space-y-6">
      {/* Hero Market Regime Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-cyan-500/25 bg-gradient-to-br from-slate-900/90 via-[#091326] to-slate-950 p-5 shadow-xl shadow-cyan-950/20">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
              <Cpu className="h-4 w-4" />
              QuantPulse Multi-Market AI Engine
              {sessions && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">
                  <Radio className="h-3 w-3 animate-pulse" />
                  Crypto 24/7 Streaming · {sessions.india.is_open ? "NSE Live" : "NSE Closed"} ·{" "}
                  {sessions.us.is_open ? "US Live" : "US Closed"}
                </span>
              )}
            </div>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-white">
              Global Regime:{" "}
              <span className="bg-gradient-to-r from-cyan-300 to-emerald-300 bg-clip-text text-transparent">
                {regime.label}
              </span>
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Real-time Binance ticks + Live NSE v3 & Deribit & Yahoo Option Chains · {regime.total_tracked} tracked assets
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-2.5 backdrop-blur">
              <div className="text-[11px] text-slate-400">AI Breadth</div>
              <div className="font-mono-num text-xl font-bold text-cyan-300">{regime.breadth_score}</div>
            </div>
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/30 px-4 py-2.5 backdrop-blur">
              <div className="text-[11px] text-emerald-300/80">Bullish</div>
              <div className="font-mono-num text-xl font-bold text-emerald-400">{regime.bullish_count}</div>
            </div>
            <div className="rounded-xl border border-rose-500/25 bg-rose-950/30 px-4 py-2.5 backdrop-blur">
              <div className="text-[11px] text-rose-300/80">Bearish</div>
              <div className="font-mono-num text-xl font-bold text-rose-400">{regime.bearish_count}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Benchmarks Strip */}
      <div>
        <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <Activity className="h-3.5 w-3.5 text-cyan-400" />
          Global Benchmarks
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {benchmarks.map((b) => {
            const pos = b.change_pct >= 0;
            const flash = flashMap[b.symbol];
            const flashCls = flash === "up" ? "flash-up" : flash === "down" ? "flash-down" : "";
            return (
              <button
                key={b.symbol}
                onClick={() => onSelectAsset(b.symbol, b.market)}
                className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-3.5 text-left backdrop-blur-md transition hover:border-cyan-500/45 hover:bg-slate-900"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-200">{b.display}</span>
                  {pos ? (
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <TrendingDown className="h-3.5 w-3.5 text-rose-400" />
                  )}
                </div>
                <div className={`mt-1.5 inline-block px-1 font-mono-num text-base font-bold text-white ${flashCls}`}>
                  {formatPrice(b.price, b.currency)}
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px]">
                  <span className={`font-mono-num font-semibold ${pos ? "text-emerald-400" : "text-rose-400"}`}>
                    {pos ? "+" : ""}
                    {b.change_pct.toFixed(2)}%
                  </span>
                  <span className="font-mono-num text-cyan-400">AI {b.ai_score}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Top AI Picks across 3 markets */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-amber-300">
              <Flame className="h-4 w-4" />
              Best Crypto AI Picks
            </h3>
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              LIVE 24/7
            </span>
          </div>
          {top_picks.crypto.map((item) => (
            <PickCard
              key={item.symbol}
              item={item}
              flash={flashMap[item.symbol]}
              onSelect={() => onSelectAsset(item.symbol, item.market)}
              onOptions={() => onOpenOptions(item.symbol, item.market)}
            />
          ))}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-cyan-300">
              <ArrowUpRight className="h-4 w-4" />
              Best India NSE & F&O
            </h3>
            <span className="text-[11px] text-slate-500">NIFTY / F&O</span>
          </div>
          {top_picks.india.map((item) => (
            <PickCard
              key={item.symbol}
              item={item}
              flash={flashMap[item.symbol]}
              onSelect={() => onSelectAsset(item.symbol, item.market)}
              onOptions={() => onOpenOptions(item.symbol, item.market)}
            />
          ))}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-300">
              <TrendingUp className="h-4 w-4" />
              Best US Equities & ETFs
            </h3>
            <span className="text-[11px] text-slate-500">NASDAQ / NYSE</span>
          </div>
          {top_picks.us.map((item) => (
            <PickCard
              key={item.symbol}
              item={item}
              flash={flashMap[item.symbol]}
              onSelect={() => onSelectAsset(item.symbol, item.market)}
              onOptions={() => onOpenOptions(item.symbol, item.market)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
