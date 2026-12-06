import { Activity, ArrowRight, ArrowUpRight, BarChart3, Cpu, Flame, Layers, Radio, TrendingDown, TrendingUp } from "lucide-react";
import type { TabId } from "../App";
import { formatPrice, signalStyle } from "../api";
import type { MarketSessions, MarketType, OverviewResponse, ScreenerItem } from "../types";
import { AiScoreRing } from "./AiScoreRing";

interface Props {
  data: OverviewResponse | null;
  allItems: ScreenerItem[];
  activeMarket: "all" | MarketType;
  loading: boolean;
  flashMap: Record<string, "up" | "down">;
  sessions: MarketSessions | null;
  onSelectMarket: (m: "all" | MarketType) => void;
  onSelectAsset: (symbol: string, market: MarketType) => void;
  onOpenOptions: (symbol: string, market: MarketType) => void;
  onNavigateTab: (tab: TabId) => void;
}

const MARKET_CARD_META: Record<
  MarketType,
  { title: string; subtitle: string; badge: string; accent: string; defaultSym: string }
> = {
  india: {
    title: "India NSE & F&O",
    subtitle: "NIFTY · BANKNIFTY · F&O Equities · INR ₹",
    badge: "NSE Cash + F&O",
    accent: "border-cyan-500/35 from-cyan-950/30 to-slate-900/70",
    defaultSym: "NIFTY",
  },
  us: {
    title: "US Equities & Options",
    subtitle: "SPY · QQQ · Tech Leaders · USD $",
    badge: "NYSE / NASDAQ",
    accent: "border-emerald-500/35 from-emerald-950/30 to-slate-900/70",
    defaultSym: "SPY",
  },
  crypto: {
    title: "Crypto Spot, Perps & Options",
    subtitle: "BTC · ETH · SOL · Altcoins · USD $",
    badge: "24/7 LIVE",
    accent: "border-amber-500/35 from-amber-950/30 to-slate-900/70",
    defaultSym: "BTCUSDT",
  },
};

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
  const tradingTypeLabel =
    item.market === "crypto" ? "SPOT · PERP" : item.market === "india" ? "NSE · F&O" : "EQUITY · OPT";

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-900/55 p-4 backdrop-blur-md transition duration-200 hover:-translate-y-0.5 hover:border-cyan-500/45 hover:bg-slate-900/80 hover:shadow-lg hover:shadow-cyan-500/5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold tracking-tight text-white">{item.display}</span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-400">
              {tradingTypeLabel}
            </span>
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
          Chart & Setup
        </button>
        <button
          onClick={onOptions}
          className="flex items-center justify-center gap-1 rounded-xl border border-slate-700/80 bg-slate-950/60 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-cyan-500/40 hover:text-white"
        >
          <Layers className="h-3.5 w-3.5" />
          Option Chain
        </button>
      </div>
    </div>
  );
}

export function OverviewView({
  data,
  allItems,
  activeMarket,
  loading,
  flashMap,
  sessions,
  onSelectMarket,
  onSelectAsset,
  onOpenOptions,
  onNavigateTab,
}: Props) {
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

  const scopedItems = activeMarket === "all" ? allItems : allItems.filter((x) => x.market === activeMarket);
  const scopedAvg =
    scopedItems.length > 0
      ? Number((scopedItems.reduce((s, x) => s + x.ai_score, 0) / scopedItems.length).toFixed(1))
      : regime.breadth_score;
  const scopedBull = scopedItems.filter((x) => x.signal.includes("BUY")).length;
  const scopedBear = scopedItems.filter((x) => x.signal.includes("SELL")).length;

  const visibleBenchmarks =
    activeMarket === "all" ? benchmarks : benchmarks.filter((b) => b.market === activeMarket);

  return (
    <div className="space-y-6">
      {/* Hero Market Regime Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-cyan-500/25 bg-gradient-to-br from-slate-900/90 via-[#091326] to-slate-950 p-5 shadow-xl shadow-cyan-950/20">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
              <Cpu className="h-4 w-4" />
              {activeMarket === "all" ? "Global Multi-Market AI Engine" : `${MARKET_CARD_META[activeMarket].title} Desk`}
              {sessions && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">
                  <Radio className="h-3 w-3 animate-pulse" />
                  Crypto 24/7 · {sessions.india.is_open ? "NSE Live" : "NSE Closed"} ·{" "}
                  {sessions.us.is_open ? "US Live" : "US Closed"}
                </span>
              )}
            </div>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-white">
              {activeMarket === "all" ? "Global Regime: " : "Market Regime: "}
              <span className="bg-gradient-to-r from-cyan-300 to-emerald-300 bg-clip-text text-transparent">
                {scopedAvg >= 58 ? "Risk-On Bullish" : scopedAvg <= 42 ? "Risk-Off Bearish" : regime.label}
              </span>
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {activeMarket === "all"
                ? "Select a Market Desk above or explore Spot, Futures/Perps, and Option Chains below."
                : `Focused on ${MARKET_CARD_META[activeMarket].subtitle} — tracking ${scopedItems.length} instruments.`}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-2.5">
              <div className="text-[11px] text-slate-400">AI Breadth</div>
              <div className="font-mono-num text-xl font-bold text-cyan-300">{scopedAvg}</div>
            </div>
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/30 px-4 py-2.5">
              <div className="text-[11px] text-emerald-300/80">Bullish</div>
              <div className="font-mono-num text-xl font-bold text-emerald-400">{scopedBull}</div>
            </div>
            <div className="rounded-xl border border-rose-500/25 bg-rose-950/30 px-4 py-2.5">
              <div className="text-[11px] text-rose-300/80">Bearish</div>
              <div className="font-mono-num text-xl font-bold text-rose-400">{scopedBear}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Market & Trading-Type Hub Cards (shown on All Markets view) */}
      {activeMarket === "all" ? (
        <div className="grid gap-4 md:grid-cols-3">
          {(["india", "us", "crypto"] as const).map((mkt) => {
            const meta = MARKET_CARD_META[mkt];
            const sess = sessions?.[mkt];
            const mItems = allItems.filter((x) => x.market === mkt);
            const avg = mItems.length ? (mItems.reduce((a, b) => a + b.ai_score, 0) / mItems.length).toFixed(1) : "—";
            return (
              <div key={mkt} className={`rounded-2xl border bg-gradient-to-br p-4 ${meta.accent}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-white">{meta.title}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{meta.subtitle}</div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      sess?.is_open ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {sess?.label || meta.badge}
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs font-mono-num text-slate-300">
                  <span>{mItems.length} Instruments</span>
                  <span className="text-cyan-300">Avg AI {avg}</span>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-1.5 text-[11px]">
                  <button
                    onClick={() => {
                      onSelectMarket(mkt);
                      onNavigateTab("screener");
                    }}
                    className="rounded-lg bg-slate-950/75 px-2 py-1.5 font-semibold text-slate-200 hover:text-cyan-300"
                  >
                    Spot Screener
                  </button>
                  <button
                    onClick={() => {
                      onSelectMarket(mkt);
                      onNavigateTab("fno");
                    }}
                    className="rounded-lg bg-slate-950/75 px-2 py-1.5 font-semibold text-slate-200 hover:text-cyan-300"
                  >
                    {mkt === "crypto" ? "Perps & Whale" : mkt === "india" ? "F&O Matrix" : "Derivatives"}
                  </button>
                  <button
                    onClick={() => {
                      onSelectMarket(mkt);
                      onOpenOptions(meta.defaultSym, mkt);
                    }}
                    className="rounded-lg bg-slate-950/75 px-2 py-1.5 font-semibold text-cyan-300 hover:bg-slate-900"
                  >
                    Option Chain
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Quick Trading-Type Switcher when inside a focused single market */
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5">
          <div className="text-xs font-semibold text-slate-300">
            Jump to <span className="text-cyan-300">{MARKET_CARD_META[activeMarket].title}</span> Trading Types:
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <button
              onClick={() => onNavigateTab("screener")}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 font-semibold text-slate-200 hover:text-cyan-300"
            >
              Spot Screener <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => onNavigateTab("fno")}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 font-semibold text-slate-200 hover:text-cyan-300"
            >
              {activeMarket === "crypto" ? "Crypto Perpetuals" : activeMarket === "india" ? "India F&O & Sectors" : "US Derivatives"}{" "}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => onOpenOptions(MARKET_CARD_META[activeMarket].defaultSym, activeMarket)}
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-3 py-1.5 font-semibold text-cyan-300 ring-1 ring-cyan-500/35"
            >
              Option Chain Lab <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Benchmarks Strip */}
      <div>
        <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <Activity className="h-3.5 w-3.5 text-cyan-400" />
          {activeMarket === "all" ? "Global Benchmarks" : `${MARKET_CARD_META[activeMarket].title} Benchmarks`}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {visibleBenchmarks.map((b) => {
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

      {/* Top AI Picks — All 3 markets OR focused single-market grid */}
      {activeMarket === "all" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-cyan-300">
                <ArrowUpRight className="h-4 w-4" />
                India NSE & F&O Picks
              </h3>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">INR ₹</span>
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
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                <TrendingUp className="h-4 w-4" />
                US Equities & Options Picks
              </h3>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">USD $</span>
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

          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-amber-300">
                <Flame className="h-4 w-4" />
                Crypto Spot & Perps Picks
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
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <h3 className="text-sm font-bold text-white">
              All Ranked {MARKET_CARD_META[activeMarket].title} Setups ({scopedItems.length})
            </h3>
            <span className="text-xs text-slate-400">Sorted by Multi-Factor AI Conviction</span>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {scopedItems.map((item) => (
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
      )}
    </div>
  );
}
