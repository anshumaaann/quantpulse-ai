import { useState } from "react";
import { Bell, Briefcase, Plus, Star, Trash2, TrendingUp } from "lucide-react";
import { formatPrice, signalStyle } from "../api";
import type { LiveTick, MarketType, PaperTrade, PriceAlert, ScreenerItem } from "../types";

interface Props {
  screenerItems: ScreenerItem[];
  liveTicks: Record<string, LiveTick>;
  watchlist: string[];
  alerts: PriceAlert[];
  paperTrades: PaperTrade[];
  onToggleWatchlist: (sym: string) => void;
  onAddAlert: (alert: Omit<PriceAlert, "id" | "triggered" | "created_at">) => void;
  onDeleteAlert: (id: string) => void;
  onDeletePaperTrade: (id: string) => void;
  onSelectAsset: (sym: string, mkt: MarketType) => void;
}

export function DeskView({
  screenerItems,
  liveTicks,
  watchlist,
  alerts,
  paperTrades,
  onToggleWatchlist,
  onAddAlert,
  onDeleteAlert,
  onDeletePaperTrade,
  onSelectAsset,
}: Props) {
  const [alertSym, setAlertSym] = useState("BTCUSDT");
  const [alertCond, setAlertCond] = useState<"ABOVE" | "BELOW">("ABOVE");
  const [alertPx, setAlertPx] = useState("");

  const watchedItems = screenerItems.filter((x) => watchlist.includes(x.symbol));

  const getCurrentPrice = (sym: string, fallback: number) => {
    const tick = liveTicks[sym];
    if (tick) return tick.price;
    const item = screenerItems.find((x) => x.symbol === sym);
    return item ? item.price : fallback;
  };

  const totalPaperPnl = paperTrades.reduce((acc, t) => {
    const px = getCurrentPrice(t.symbol, t.entry);
    const diff = t.bias === "LONG" ? px - t.entry : t.entry - px;
    return acc + diff * t.qty;
  }, 0);

  const handleCreateAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const px = parseFloat(alertPx);
    if (!px || px <= 0) return;
    const found = screenerItems.find((x) => x.symbol === alertSym);
    onAddAlert({
      symbol: alertSym,
      display: found?.display || alertSym,
      market: found?.market || "crypto",
      condition: alertCond,
      price: px,
    });
    setAlertPx("");
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Watchlist */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-amber-300">
              <Star className="h-4 w-4 fill-amber-400" />
              Pinned Watchlist ({watchedItems.length})
            </h2>
            <span className="text-[11px] text-slate-400">Star assets in Analyzer</span>
          </div>

          {watchedItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
              No assets pinned yet. Open any asset in Deep Analyzer and click <strong>Watchlist</strong>.
            </div>
          ) : (
            <div className="space-y-2">
              {watchedItems.map((w) => {
                const pos = w.change_pct >= 0;
                return (
                  <div
                    key={w.symbol}
                    onClick={() => onSelectAsset(w.symbol, w.market)}
                    className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2.5 hover:border-cyan-500/40"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">{w.display}</span>
                        <span className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${signalStyle(w.signal)}`}>
                          {w.signal}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono-num text-[11px] text-slate-400">AI {w.ai_score} · RSI {w.rsi_14}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right font-mono-num">
                        <div className="text-xs font-bold text-white">{formatPrice(w.price, w.currency)}</div>
                        <div className={`text-[11px] ${pos ? "text-emerald-400" : "text-rose-400"}`}>
                          {pos ? "+" : ""}
                          {w.change_pct.toFixed(2)}%
                        </div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatchlist(w.symbol);
                        }}
                        className="text-slate-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Live WebSocket Price Alerts */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-cyan-300">
              <Bell className="h-4 w-4" />
              Live Price Alert Rules
            </h2>
            <span className="text-[11px] text-slate-400">Evaluated live on every WebSocket tick</span>
          </div>

          <form onSubmit={handleCreateAlert} className="mb-4 flex flex-wrap gap-2">
            <select
              value={alertSym}
              onChange={(e) => setAlertSym(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
            >
              {screenerItems.map((x) => (
                <option key={x.symbol} value={x.symbol}>
                  {x.display} ({formatPrice(x.price, x.currency)})
                </option>
              ))}
            </select>
            <select
              value={alertCond}
              onChange={(e) => setAlertCond(e.target.value as "ABOVE" | "BELOW")}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="ABOVE">Crosses Above</option>
              <option value="BELOW">Drops Below</option>
            </select>
            <input
              type="number"
              step="any"
              value={alertPx}
              onChange={(e) => setAlertPx(e.target.value)}
              placeholder="Target price..."
              className="w-36 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono-num text-xs text-white focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Alert
            </button>
          </form>

          <div className="space-y-2">
            {alerts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-400">
                No active alerts. Create one above to monitor live breakouts.
              </div>
            ) : (
              alerts.map((a) => (
                <div
                  key={a.id}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                    a.triggered
                      ? "border-emerald-500/50 bg-emerald-950/30"
                      : "border-slate-800 bg-slate-950/70"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">{a.display}</span>
                    <span className="text-slate-400">{a.condition === "ABOVE" ? "≥" : "≤"}</span>
                    <span className="font-mono-num font-bold text-cyan-300">{a.price}</span>
                    {a.triggered && (
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        TRIGGERED
                      </span>
                    )}
                  </div>
                  <button onClick={() => onDeleteAlert(a.id)} className="text-slate-500 hover:text-rose-400">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Paper Trading Desk */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-emerald-300">
            <Briefcase className="h-4 w-4" />
            Paper Trading Desk (Live Mark-to-Market P&L)
          </h2>
          <div className="flex items-center gap-2 font-mono-num text-xs">
            <TrendingUp className="h-3.5 w-3.5 text-cyan-400" />
            <span className="text-slate-400">Net Unrealized P&L (Mixed Units):</span>
            <span className={`font-bold ${totalPaperPnl >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
              {totalPaperPnl >= 0 ? "+" : ""}
              {totalPaperPnl.toFixed(2)}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left font-mono-num text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                <th className="px-3 py-2">Asset</th>
                <th className="px-3 py-2">Side</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-right">Entry</th>
                <th className="px-3 py-2 text-right">Live Price</th>
                <th className="px-3 py-2 text-right">Stop / Target 1</th>
                <th className="px-3 py-2 text-right">Unrealized P&L</th>
                <th className="px-3 py-2 text-right">Close</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {paperTrades.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center font-sans text-xs text-slate-400">
                    No open paper trades. Click <strong>Paper Trade Setup</strong> inside Deep Analyzer to log an AI setup.
                  </td>
                </tr>
              ) : (
                paperTrades.map((t) => {
                  const livePx = getCurrentPrice(t.symbol, t.entry);
                  const pnl = (t.bias === "LONG" ? livePx - t.entry : t.entry - livePx) * t.qty;
                  const pct = t.entry > 0 ? ((t.bias === "LONG" ? livePx - t.entry : t.entry - livePx) / t.entry) * 100 : 0;
                  return (
                    <tr key={t.id} className="hover:bg-slate-800/35">
                      <td className="px-3 py-2.5 font-sans font-bold text-white">{t.display}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            t.bias === "LONG" ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {t.bias}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-300">{t.qty}</td>
                      <td className="px-3 py-2.5 text-right text-slate-200">{formatPrice(t.entry, t.currency)}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-cyan-300">{formatPrice(livePx, t.currency)}</td>
                      <td className="px-3 py-2.5 text-right text-[11px] text-slate-400">
                        {formatPrice(t.stop_loss, t.currency)} / {formatPrice(t.target_1, t.currency)}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-bold ${pnl >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        {pnl >= 0 ? "+" : ""}
                        {formatPrice(pnl, t.currency)} ({pct >= 0 ? "+" : ""}
                        {pct.toFixed(2)}%)
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button onClick={() => onDeletePaperTrade(t.id)} className="text-slate-500 hover:text-rose-400">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
