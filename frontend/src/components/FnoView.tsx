import { Activity, ArrowDownRight, ArrowUpRight, Compass, Flame, Layers } from "lucide-react";
import { formatPrice, signalStyle } from "../api";
import type { FnoOverviewResponse, MarketType, ScreenerItem } from "../types";

interface Props {
  data: FnoOverviewResponse | null;
  loading: boolean;
  onSelectAsset: (symbol: string, market: MarketType) => void;
  onOpenOptions: (symbol: string, market: MarketType) => void;
}

const QUADRANT_META: Record<string, { color: string; desc: string }> = {
  "Long Buildup": {
    color: "border-emerald-500/40 bg-emerald-950/20 text-emerald-300",
    desc: "Price Up + OI Up — Fresh institutional long positioning",
  },
  "Short Covering": {
    color: "border-cyan-500/40 bg-cyan-950/20 text-cyan-300",
    desc: "Price Up + OI Down — Shorts forced to cover",
  },
  "Short Buildup": {
    color: "border-rose-500/40 bg-rose-950/20 text-rose-300",
    desc: "Price Down + OI Up — Aggressive bearish shorting",
  },
  "Long Unwinding": {
    color: "border-amber-500/40 bg-amber-950/20 text-amber-300",
    desc: "Price Down + OI Down — Long profit-taking / exit",
  },
};

function BuildupRow({
  item,
  onSelect,
  onOptions,
}: {
  item: ScreenerItem;
  onSelect: () => void;
  onOptions: () => void;
}) {
  const pos = item.change_pct >= 0;
  return (
    <div
      onClick={onSelect}
      className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2 transition hover:border-cyan-500/40"
    >
      <div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-100">{item.display}</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] uppercase text-slate-400">{item.market}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 font-mono-num text-[11px] text-slate-400">
          <span>
            {formatPrice(item.price, item.currency)} · AI <span className="text-cyan-300">{item.ai_score}</span>
          </span>
          <span className="rounded bg-slate-800/80 px-1 py-0.5 text-[9px] text-slate-400">
            {item.derivatives?.oi_source === "live_nse_oi_spurts" ? "Live NSE OI" : "RVOL Proxy"}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="text-right font-mono-num">
          <div className={`text-xs font-semibold ${pos ? "text-emerald-400" : "text-rose-400"}`}>
            {pos ? "+" : ""}
            {item.change_pct.toFixed(2)}%
          </div>
          <div className="text-[10px] text-slate-400">
            OI Δ {(item.derivatives?.oi_change_pct ?? 0) >= 0 ? "+" : ""}
            {item.derivatives?.oi_change_pct ?? 0}%
          </div>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onOptions();
          }}
          className="rounded border border-slate-700 p-1.5 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300"
          title="Open Option Chain"
        >
          <Layers className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function FnoView({ data, loading, onSelectAsset, onOpenOptions }: Props) {
  if (loading && !data) {
    return <div className="h-96 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />;
  }
  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* India VIX + NSE Sector Rotation Heatmap */}
      {(data.india_vix || (data.sectors && data.sectors.length > 0)) && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-cyan-300">
              <Compass className="h-4 w-4" />
              India NSE Sector Rotation & Volatility Pulse
            </h3>
            {data.india_vix && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-950/25 px-3 py-1 font-mono-num text-xs">
                <span className="text-slate-400">INDIA VIX:</span>
                <span className="font-bold text-amber-300">{data.india_vix.last}</span>
                <span className={data.india_vix.change_pct >= 0 ? "text-rose-400" : "text-emerald-400"}>
                  ({data.india_vix.change_pct >= 0 ? "+" : ""}
                  {data.india_vix.change_pct}%)
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
            {(data.sectors || []).map((s) => {
              const pos = s.change_pct >= 0;
              return (
                <div
                  key={s.name}
                  className={`rounded-xl border p-2.5 ${
                    pos
                      ? "border-emerald-500/30 bg-emerald-950/20"
                      : "border-rose-500/30 bg-rose-950/20"
                  }`}
                >
                  <div className="truncate text-[10px] font-semibold text-slate-300">{s.name.replace("NIFTY ", "")}</div>
                  <div className="mt-1 font-mono-num text-xs font-bold text-white">{s.last.toLocaleString()}</div>
                  <div className={`font-mono-num text-[11px] font-semibold ${pos ? "text-emerald-400" : "text-rose-400"}`}>
                    {pos ? "+" : ""}
                    {s.change_pct.toFixed(2)}%
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* F&O Buildup Quadrant Matrix */}
      <div>
        <div className="mb-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <Activity className="h-4 w-4 text-cyan-400" />
            F&O Open Interest Buildup Matrix (India NSE + US Derivatives)
          </h2>
          <p className="text-xs text-slate-400">
            Classifies price vs open-interest regimes into Long Buildup, Short Covering, Short Buildup, and Long Unwinding.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {Object.entries(QUADRANT_META).map(([title, meta]) => {
            const list = data.buildup_matrix[title] || [];
            return (
              <div key={title} className={`rounded-2xl border p-4 ${meta.color}`}>
                <div className="mb-2 flex items-center justify-between">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-sm font-bold">
                      {title.includes("Long") && !title.includes("Unwind") ? (
                        <ArrowUpRight className="h-4 w-4" />
                      ) : title.includes("Short Buildup") ? (
                        <ArrowDownRight className="h-4 w-4" />
                      ) : null}
                      {title}
                    </h3>
                    <p className="text-[11px] opacity-80">{meta.desc}</p>
                  </div>
                  <span className="rounded-full bg-slate-950/60 px-2.5 py-0.5 font-mono-num text-xs font-bold">
                    {list.length}
                  </span>
                </div>

                <div className="mt-3 space-y-2">
                  {list.length === 0 ? (
                    <div className="rounded-lg bg-slate-950/40 p-3 text-center text-xs text-slate-400">
                      No contracts currently in this quadrant.
                    </div>
                  ) : (
                    list.slice(0, 6).map((item) => (
                      <BuildupRow
                        key={`${item.market}-${item.symbol}`}
                        item={item}
                        onSelect={() => onSelectAsset(item.symbol, item.market)}
                        onOptions={() => onOpenOptions(item.symbol, item.market)}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Crypto Perpetuals Whale Orderflow, Funding APR & Basis */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-amber-300">
            <Flame className="h-4 w-4" />
            Crypto Perpetuals — Whale Long/Short Ratio, Taker Flow, Funding APR & Basis
          </h3>
          <p className="text-xs text-slate-400">
            Live Binance Futures Top-Trader positioning, aggressive Taker Buy/Sell volume ratio, annualized funding carry, and perp basis.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[940px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                <th className="px-3 py-2.5">Perp Pair</th>
                <th className="px-3 py-2.5 text-right">Spot</th>
                <th className="px-3 py-2.5 text-right">24h %</th>
                <th className="px-3 py-2.5 text-right">Funding (8h / APR)</th>
                <th className="px-3 py-2.5 text-right">Basis %</th>
                <th className="px-3 py-2.5 text-right">Whale L/S</th>
                <th className="px-3 py-2.5 text-right">Taker B/S</th>
                <th className="px-3 py-2.5 text-right">24h OI Δ</th>
                <th className="px-3 py-2.5 text-right">AI</th>
                <th className="px-3 py-2.5">Signal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {data.crypto_perps.map((c) => {
                const d = c.derivatives || {};
                const fund = d.funding_rate_pct;
                const apr = d.funding_apr_pct;
                const pos = c.change_pct >= 0;
                return (
                  <tr
                    key={c.symbol}
                    onClick={() => onSelectAsset(c.symbol, "crypto")}
                    className="cursor-pointer hover:bg-slate-800/40"
                  >
                    <td className="px-3 py-2.5 font-semibold text-slate-100">{c.display}</td>
                    <td className="px-3 py-2.5 text-right font-mono-num">{formatPrice(c.price, "USD")}</td>
                    <td className={`px-3 py-2.5 text-right font-mono-num ${pos ? "text-emerald-400" : "text-rose-400"}`}>
                      {pos ? "+" : ""}
                      {c.change_pct.toFixed(2)}%
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono-num ${
                        fund !== undefined && fund < 0
                          ? "text-emerald-300"
                          : fund !== undefined && fund > 0.04
                            ? "text-rose-300"
                            : "text-amber-300"
                      }`}
                    >
                      {fund !== undefined ? `${fund >= 0 ? "+" : ""}${fund.toFixed(4)}% (${apr ?? 0}%)` : "—"}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono-num ${
                        (d.basis_pct ?? 0) >= 0 ? "text-emerald-300" : "text-rose-300"
                      }`}
                    >
                      {d.basis_pct !== undefined ? `${d.basis_pct >= 0 ? "+" : ""}${d.basis_pct.toFixed(3)}%` : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num">
                      {d.whale_ls_ratio !== undefined ? (
                        <span className={d.whale_ls_ratio >= 1.2 ? "text-emerald-300" : "text-slate-300"}>
                          {d.whale_ls_ratio}x ({d.whale_long_pct}%L)
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono-num ${
                        (d.taker_buy_sell_ratio ?? 1) >= 1 ? "text-emerald-300" : "text-rose-300"
                      }`}
                    >
                      {d.taker_buy_sell_ratio !== undefined ? `${d.taker_buy_sell_ratio}x` : "—"}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono-num ${
                        (d.oi_change_pct ?? 0) >= 0 ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {d.oi_change_pct !== undefined
                        ? `${d.oi_change_pct >= 0 ? "+" : ""}${d.oi_change_pct.toFixed(2)}%`
                        : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num font-bold text-cyan-300">{c.ai_score}</td>
                    <td className="px-3 py-2.5">
                      <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${signalStyle(c.signal)}`}>
                        {c.signal}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
