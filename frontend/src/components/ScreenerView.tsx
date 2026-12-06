import { useMemo, useState } from "react";
import { ArrowUpDown, BarChart3, Layers, Search } from "lucide-react";
import { formatPrice, signalStyle } from "../api";
import type { MarketType, ScreenerItem } from "../types";

interface Props {
  items: ScreenerItem[];
  loading: boolean;
  flashMap: Record<string, "up" | "down">;
  marketFilter: "all" | MarketType;
  onMarketFilterChange: (m: "all" | MarketType) => void;
  onSelectAsset: (symbol: string, market: MarketType) => void;
  onOpenOptions: (symbol: string, market: MarketType) => void;
}

type SortKey = "ai_score" | "change_pct" | "rsi_14" | "rvol";

export function ScreenerView({
  items,
  loading,
  flashMap,
  marketFilter,
  onMarketFilterChange,
  onSelectAsset,
  onOpenOptions,
}: Props) {
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("ai_score");
  const [sortDesc, setSortDesc] = useState(true);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((x) => (marketFilter === "all" ? true : x.market === marketFilter))
      .filter(
        (x) =>
          !q ||
          x.symbol.toLowerCase().includes(q) ||
          x.display.toLowerCase().includes(q) ||
          x.name.toLowerCase().includes(q),
      )
      .sort((a, b) => {
        const diff = (a[sortKey] as number) - (b[sortKey] as number);
        return sortDesc ? -diff : diff;
      });
  }, [items, marketFilter, search, sortKey, sortDesc]);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) {
      setSortDesc(!sortDesc);
    } else {
      setSortKey(k);
      setSortDesc(true);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "All Markets"],
              ["crypto", "Crypto"],
              ["india", "India NSE / F&O"],
              ["us", "US Equities"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              onClick={() => onMarketFilterChange(val)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                marketFilter === val
                  ? "bg-cyan-500 text-slate-950"
                  : "bg-slate-800/80 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter symbol or company..."
            className="w-full rounded-lg border border-slate-700/80 bg-slate-950 py-1.5 pl-9 pr-3 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/50">
        <table className="w-full min-w-[920px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="px-4 py-3">Asset</th>
              <th className="px-3 py-3">Market / Trading Type</th>
              <th className="px-3 py-3 text-right">Price</th>
              <th className="px-3 py-3 text-right">
                <button onClick={() => toggleSort("change_pct")} className="inline-flex items-center gap-1 hover:text-white">
                  24h % <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 text-right">
                <button onClick={() => toggleSort("ai_score")} className="inline-flex items-center gap-1 hover:text-white">
                  AI Score <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3">Signal</th>
              <th className="px-3 py-3 text-right">
                <button onClick={() => toggleSort("rsi_14")} className="inline-flex items-center gap-1 hover:text-white">
                  RSI(14) <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 text-right">
                <button onClick={() => toggleSort("rvol")} className="inline-flex items-center gap-1 hover:text-white">
                  RVOL <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3">Derivatives / Flow</th>
              <th className="px-3 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {loading && filtered.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                  Scanning Crypto, India F&O & US Equities...
                </td>
              </tr>
            ) : (
              filtered.map((row) => {
                const pos = row.change_pct >= 0;
                const buildup = row.derivatives?.buildup;
                const funding = row.derivatives?.funding_rate_pct;
                return (
                  <tr
                    key={`${row.market}-${row.symbol}`}
                    onClick={() => onSelectAsset(row.symbol, row.market)}
                    className="cursor-pointer transition hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-100">{row.display}</div>
                      <div className="text-[11px] text-slate-400">{row.name}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-200">
                          {row.market === "india" ? "INDIA NSE" : row.market === "us" ? "US" : "CRYPTO"}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {row.market === "india" ? "Cash · F&O" : row.market === "us" ? "Eq · Opt" : "Spot · Perp"}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num font-semibold text-slate-100">
                      <span
                        className={`px-1 ${
                          flashMap[row.symbol] === "up"
                            ? "flash-up"
                            : flashMap[row.symbol] === "down"
                              ? "flash-down"
                              : ""
                        }`}
                      >
                        {formatPrice(row.price, row.currency)}
                      </span>
                    </td>
                    <td className={`px-3 py-3 text-right font-mono-num font-medium ${pos ? "text-emerald-400" : "text-rose-400"}`}>
                      {pos ? "+" : ""}
                      {row.change_pct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <div className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full ${row.ai_score >= 65 ? "bg-emerald-400" : row.ai_score <= 38 ? "bg-rose-400" : "bg-cyan-400"}`}
                            style={{ width: `${row.ai_score}%` }}
                          />
                        </div>
                        <span className="font-mono-num font-bold text-cyan-300">{row.ai_score}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${signalStyle(row.signal)}`}>
                        {row.signal}
                      </span>
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono-num ${
                        row.rsi_14 >= 70 ? "text-amber-300" : row.rsi_14 <= 32 ? "text-emerald-300" : "text-slate-300"
                      }`}
                    >
                      {row.rsi_14.toFixed(1)}
                    </td>
                    <td className={`px-3 py-3 text-right font-mono-num ${row.rvol >= 1.35 ? "text-cyan-300 font-semibold" : "text-slate-400"}`}>
                      {row.rvol.toFixed(2)}x
                    </td>
                    <td className="px-3 py-3">
                      {buildup ? (
                        <span className="rounded bg-slate-800/90 px-2 py-0.5 text-[11px] text-slate-300">
                          {buildup}
                        </span>
                      ) : funding !== undefined ? (
                        <span className="font-mono-num text-[11px] text-amber-300">
                          Fund {funding >= 0 ? "+" : ""}
                          {funding.toFixed(4)}%
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex gap-1.5">
                        <button
                          onClick={() => onSelectAsset(row.symbol, row.market)}
                          className="rounded bg-cyan-500/15 p-1.5 text-cyan-300 hover:bg-cyan-500/25"
                          title="Analyze Chart"
                        >
                          <BarChart3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => onOpenOptions(row.symbol, row.market)}
                          className="rounded border border-slate-700 p-1.5 text-slate-300 hover:border-slate-500 hover:text-white"
                          title="Option Chain"
                        >
                          <Layers className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
