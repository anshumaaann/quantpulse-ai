import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Briefcase,
  Compass,
  Flame,
  FlaskConical,
  Globe,
  Layers,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Target,
} from "lucide-react";
import { api, formatPrice } from "./api";
import { AiCopilotView } from "./components/AiCopilotView";
import { AnalyzerView } from "./components/AnalyzerView";
import { BacktestView } from "./components/BacktestView";
import { DeskView } from "./components/DeskView";
import { FnoView } from "./components/FnoView";
import { OptionChainView } from "./components/OptionChainView";
import { OptionDeskView } from "./components/OptionDeskView";
import { OverviewView } from "./components/OverviewView";
import { ScreenerView } from "./components/ScreenerView";
import type {
  FnoOverviewResponse,
  LiveTick,
  MarketSessions,
  MarketType,
  OverviewResponse,
  PaperTrade,
  PriceAlert,
  ScreenerItem,
} from "./types";

export type TabId =
  | "overview"
  | "screener"
  | "analyzer"
  | "fno"
  | "optiondesk"
  | "options"
  | "backtest"
  | "desk"
  | "copilot";

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const DEFAULT_SYMBOL_BY_MARKET: Record<MarketType, string> = {
  india: "NIFTY",
  us: "SPY",
  crypto: "BTCUSDT",
};

export function App() {
  const [tab, setTab] = useState<TabId>("overview");
  const [activeMarket, setActiveMarket] = useState<"all" | MarketType>("all");
  const [selectedSymbol, setSelectedSymbol] = useState("NIFTY");
  const [selectedMarket, setSelectedMarket] = useState<MarketType>("india");

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [screenerItems, setScreenerItems] = useState<ScreenerItem[]>([]);
  const [fnoData, setFnoData] = useState<FnoOverviewResponse | null>(null);
  const [sessions, setSessions] = useState<MarketSessions | null>(null);
  const [liveTicks, setLiveTicks] = useState<Record<string, LiveTick>>({});
  const [flashMap, setFlashMap] = useState<Record<string, "up" | "down">>({});
  const [wsConnected, setWsConnected] = useState(false);
  const [livePaused, setLivePaused] = useState(false);
  const [lastTickAt, setLastTickAt] = useState<string>("");

  const [watchlist, setWatchlist] = useState<string[]>(() => loadJson("qp_watchlist", ["BTCUSDT", "NIFTY", "NVDA"]));
  const [alerts, setAlerts] = useState<PriceAlert[]>(() => loadJson("qp_alerts", []));
  const [paperTrades, setPaperTrades] = useState<PaperTrade[]>(() => loadJson("qp_paper_trades", []));
  const [alertBanner, setAlertBanner] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const prevPricesRef = useRef<Record<string, number>>({});

  useEffect(() => {
    localStorage.setItem("qp_watchlist", JSON.stringify(watchlist));
  }, [watchlist]);

  useEffect(() => {
    localStorage.setItem("qp_alerts", JSON.stringify(alerts));
  }, [alerts]);

  useEffect(() => {
    localStorage.setItem("qp_paper_trades", JSON.stringify(paperTrades));
  }, [paperTrades]);

  const loadGlobalData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getBootstrap();
      setOverview(data.overview);
      setScreenerItems(data.screener.items);
      setFnoData(data.fno);
      if (data.sessions) setSessions(data.sessions);
    } catch (err: any) {
      setError(err.message || "Unable to connect to QuantPulse backend on port 8000");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGlobalData();
  }, [loadGlobalData]);

  useEffect(() => {
    if (livePaused) return;
    const timer = setInterval(() => {
      loadGlobalData();
    }, 90000);
    return () => clearInterval(timer);
  }, [livePaused, loadGlobalData]);

  // Real-time WebSocket ticker stream (1.5s live ticks)
  useEffect(() => {
    if (livePaused) {
      setWsConnected(false);
      return;
    }

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closedByUser = false;

    const connect = () => {
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      ws = new WebSocket(`${proto}//${window.location.host}/ws/ticker`);

      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByUser) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
      ws.onerror = () => ws?.close();

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.sessions) setSessions(msg.sessions);
          if (msg.ts) setLastTickAt(new Date(msg.ts).toLocaleTimeString());

          const ticks: LiveTick[] = msg.ticks || [];
          if (ticks.length === 0) return;

          const tickBySym: Record<string, LiveTick> = {};
          const nextFlash: Record<string, "up" | "down"> = {};
          for (const t of ticks) {
            tickBySym[t.symbol] = t;
            const prev = prevPricesRef.current[t.symbol];
            if (prev !== undefined && t.price !== prev) {
              nextFlash[t.symbol] = t.price > prev ? "up" : "down";
            }
            prevPricesRef.current[t.symbol] = t.price;
          }

          setAlerts((prevAlerts) => {
            let changed = false;
            const updated = prevAlerts.map((a) => {
              if (a.triggered) return a;
              const tick = tickBySym[a.symbol];
              if (!tick) return a;
              const hit =
                (a.condition === "ABOVE" && tick.price >= a.price) ||
                (a.condition === "BELOW" && tick.price <= a.price);
              if (hit) {
                changed = true;
                setAlertBanner(
                  `ALERT TRIGGERED: ${a.display} ${a.condition === "ABOVE" ? "crossed above" : "dropped below"} ${a.price} (Live: ${tick.price})`,
                );
                return { ...a, triggered: true };
              }
              return a;
            });
            return changed ? updated : prevAlerts;
          });

          setLiveTicks((prev) => ({ ...prev, ...tickBySym }));
          if (Object.keys(nextFlash).length > 0) {
            setFlashMap((prev) => ({ ...prev, ...nextFlash }));
            setTimeout(() => {
              setFlashMap((prev) => {
                const copy = { ...prev };
                for (const k of Object.keys(nextFlash)) delete copy[k];
                return copy;
              });
            }, 900);
          }

          const patchList = (list: ScreenerItem[]) =>
            list.map((item) => {
              const t = tickBySym[item.symbol];
              return t ? { ...item, price: t.price, change_pct: t.change_pct } : item;
            });

          setScreenerItems((prev) => patchList(prev));
          setOverview((prev) =>
            prev
              ? {
                  ...prev,
                  benchmarks: patchList(prev.benchmarks),
                  top_picks: {
                    crypto: patchList(prev.top_picks.crypto),
                    india: patchList(prev.top_picks.india),
                    us: patchList(prev.top_picks.us),
                  },
                }
              : prev,
          );
          setFnoData((prev) =>
            prev
              ? {
                  ...prev,
                  crypto_perps: patchList(prev.crypto_perps),
                }
              : prev,
          );
        } catch {
          // ignore malformed tick
        }
      };
    };

    connect();
    return () => {
      closedByUser = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [livePaused]);

  const handleMarketSelect = (mkt: "all" | MarketType) => {
    setActiveMarket(mkt);
    if (mkt !== "all" && selectedMarket !== mkt) {
      setSelectedMarket(mkt);
      setSelectedSymbol(DEFAULT_SYMBOL_BY_MARKET[mkt]);
    }
  };

  const toggleWatchlist = (sym: string) => {
    setWatchlist((prev) => (prev.includes(sym) ? prev.filter((x) => x !== sym) : [...prev, sym]));
  };

  const addPaperTrade = (trade: Omit<PaperTrade, "id" | "opened_at">) => {
    setPaperTrades((prev) => [{ ...trade, id: `${Date.now()}`, opened_at: new Date().toISOString() }, ...prev]);
  };

  const addAlert = (alert: Omit<PriceAlert, "id" | "triggered" | "created_at">) => {
    setAlerts((prev) => [{ ...alert, id: `${Date.now()}`, triggered: false, created_at: new Date().toISOString() }, ...prev]);
  };

  const openAsset = (symbol: string, market: MarketType) => {
    setSelectedSymbol(symbol);
    setSelectedMarket(market);
    setTab("analyzer");
  };

  const openOptions = (symbol: string, market: MarketType) => {
    setSelectedSymbol(symbol);
    setSelectedMarket(market);
    setTab("options");
  };

  const openBacktest = (symbol: string, market: MarketType) => {
    setSelectedSymbol(symbol);
    setSelectedMarket(market);
    setTab("backtest");
  };

  const navGroups: {
    group: string;
    items: { id: TabId; label: string; badge?: string; icon: React.ReactNode }[];
  }[] = [
    {
      group: "Spot & Technicals",
      items: [
        { id: "overview", label: "Market Pulse", icon: <Compass className="h-3.5 w-3.5" /> },
        { id: "screener", label: "Spot Screener", icon: <Flame className="h-3.5 w-3.5" /> },
        { id: "analyzer", label: "Chart & Setup", icon: <BarChart3 className="h-3.5 w-3.5" /> },
      ],
    },
    {
      group: "Derivatives (F&O / Options)",
      items: [
        { id: "optiondesk", label: "Pullers & Draggers", icon: <Target className="h-3.5 w-3.5" /> },
        { id: "options", label: "Option Chain Lab", icon: <Layers className="h-3.5 w-3.5" /> },
        { id: "fno", label: "Futures & Perps", icon: <Activity className="h-3.5 w-3.5" /> },
      ],
    },
    {
      group: "Quant & Desk",
      items: [
        { id: "backtest", label: "1Y Backtester", icon: <FlaskConical className="h-3.5 w-3.5" /> },
        {
          id: "desk",
          label: `My Desk${paperTrades.length > 0 ? ` (${paperTrades.length})` : ""}`,
          icon: <Briefcase className="h-3.5 w-3.5" />,
        },
        { id: "copilot", label: "AI Copilot", icon: <Bot className="h-3.5 w-3.5" /> },
      ],
    },
  ];

  const marketTabs: {
    id: "all" | MarketType;
    label: string;
    sub: string;
    dot?: "live" | "closed";
  }[] = [
    { id: "all", label: "All Markets", sub: "Global" },
    {
      id: "india",
      label: "India (NSE / F&O)",
      sub: "INR ₹",
      dot: sessions?.india?.is_open ? "live" : "closed",
    },
    {
      id: "us",
      label: "US (NYSE / NASDAQ)",
      sub: "USD $",
      dot: sessions?.us?.is_open ? "live" : "closed",
    },
    {
      id: "crypto",
      label: "Crypto (Spot & Perps)",
      sub: "24/7",
      dot: "live",
    },
  ];

  const tapePool =
    activeMarket === "all" ? screenerItems : screenerItems.filter((x) => x.market === activeMarket);
  const tapeItems = tapePool.slice(0, 14);

  return (
    <div className="terminal-bg min-h-screen text-slate-100">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#050811]/90 backdrop-blur-xl">
        {/* Tier 1: Brand + Market Context Selector + Stream Controls */}
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 via-teal-400 to-emerald-400 text-sm font-black text-slate-950 shadow-lg shadow-cyan-500/25">
              QP
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-white">
                  QuantPulse <span className="text-cyan-400">AI</span>
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    wsConnected && !livePaused
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      : "border-slate-700 bg-slate-900 text-slate-400"
                  }`}
                >
                  <Radio className={`h-2.5 w-2.5 ${wsConnected && !livePaused ? "animate-pulse text-emerald-400" : ""}`} />
                  {wsConnected && !livePaused ? `LIVE ${lastTickAt || "1.5s"}` : "PAUSED"}
                </span>
              </div>
              <p className="text-[10px] text-slate-400">Multi-Market Spot · Futures & Perps · Option Chains</p>
            </div>
          </div>

          {/* Tier 1 Market Bifurcation Switcher */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/90 p-1">
            {marketTabs.map((m) => {
              const active = activeMarket === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => handleMarketSelect(m.id)}
                  className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-slate-800 text-white ring-1 ring-cyan-500/50 shadow-sm"
                      : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                  }`}
                >
                  {m.id === "all" && <Globe className="h-3.5 w-3.5 text-cyan-400" />}
                  {m.dot && (
                    <span
                      className={`h-2 w-2 rounded-full ${
                        m.dot === "live" ? "animate-pulse bg-emerald-400" : "bg-amber-400/80"
                      }`}
                      title={m.dot === "live" ? "Market Open / 24x7 Live" : "Exchange Closed (Last Close)"}
                    />
                  )}
                  <span>{m.label}</span>
                  <span className="rounded bg-slate-900/90 px-1.5 py-0.5 font-mono-num text-[9px] text-slate-400">
                    {m.sub}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setLivePaused(!livePaused)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-cyan-500/50 hover:text-white"
            >
              {livePaused ? <Play className="h-3.5 w-3.5 text-emerald-400" /> : <Pause className="h-3.5 w-3.5 text-amber-300" />}
              {livePaused ? "Resume" : "Live"}
            </button>
            <button
              onClick={loadGlobalData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-cyan-500/50 hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-cyan-400" : ""}`} />
              Sync
            </button>
          </div>
        </div>

        {/* Tier 2: Trading Type & Workflow Navigation */}
        <div className="border-t border-slate-800/70 bg-slate-950/60">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2">
            <div className="flex flex-wrap items-center gap-3">
              {navGroups.map((grp, gIdx) => (
                <div key={grp.group} className="flex flex-wrap items-center gap-1">
                  {gIdx > 0 && <span className="mr-2 hidden h-5 w-px bg-slate-800 lg:inline-block" />}
                  <span className="mr-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {grp.group}:
                  </span>
                  {grp.items.map((n) => (
                    <button
                      key={n.id}
                      onClick={() => setTab(n.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                        tab === n.id
                          ? "bg-gradient-to-r from-cyan-400 to-teal-400 text-slate-950 shadow-sm shadow-cyan-500/25"
                          : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                      }`}
                    >
                      {n.icon}
                      {n.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Live Scrolling Market Ticker Tape */}
        {tapeItems.length > 0 && (
          <div className="overflow-hidden border-t border-slate-800/60 bg-[#04070f] py-1.5">
            <div className="ticker-track">
              {[...tapeItems, ...tapeItems].map((item, idx) => {
                const pos = item.change_pct >= 0;
                const flash = flashMap[item.symbol];
                const flashCls = flash === "up" ? "flash-up" : flash === "down" ? "flash-down" : "";
                return (
                  <button
                    key={`${item.symbol}-${idx}`}
                    onClick={() => openAsset(item.symbol, item.market)}
                    className="mx-3 inline-flex items-center gap-2 rounded-md px-2 py-0.5 text-[11px] transition hover:bg-slate-800/70"
                  >
                    <span className="rounded bg-slate-800/90 px-1 py-0.5 text-[9px] uppercase text-slate-400">
                      {item.market}
                    </span>
                    <span className="font-bold text-slate-200">{item.display}</span>
                    <span className={`px-1 font-mono-num text-white ${flashCls}`}>
                      {formatPrice(item.price, item.currency)}
                    </span>
                    <span className={`font-mono-num font-semibold ${pos ? "text-emerald-400" : "text-rose-400"}`}>
                      {pos ? "+" : ""}
                      {item.change_pct.toFixed(2)}%
                    </span>
                    <span className="font-mono-num text-[10px] text-cyan-400">AI {item.ai_score}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] px-4 py-6">
        {alertBanner && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-500/50 bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-200">
            <span className="flex items-center gap-2 font-semibold">
              <Bell className="h-4 w-4 animate-bounce text-emerald-400" />
              {alertBanner}
            </span>
            <button onClick={() => setAlertBanner(null)} className="text-emerald-300 hover:text-white">
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="mb-5 rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
            <strong>Backend Connection Notice:</strong> {error}
          </div>
        )}

        {tab === "overview" && (
          <OverviewView
            data={overview}
            allItems={screenerItems}
            activeMarket={activeMarket}
            loading={loading}
            flashMap={flashMap}
            sessions={sessions}
            onSelectMarket={handleMarketSelect}
            onSelectAsset={openAsset}
            onOpenOptions={openOptions}
            onNavigateTab={setTab}
          />
        )}

        {tab === "screener" && (
          <ScreenerView
            items={screenerItems}
            loading={loading}
            flashMap={flashMap}
            marketFilter={activeMarket}
            onMarketFilterChange={handleMarketSelect}
            onSelectAsset={openAsset}
            onOpenOptions={openOptions}
          />
        )}

        {tab === "analyzer" && (
          <AnalyzerView
            symbol={selectedSymbol}
            market={selectedMarket}
            liveTick={liveTicks[selectedSymbol]}
            flash={flashMap[selectedSymbol]}
            isWatched={watchlist.includes(selectedSymbol)}
            onToggleWatchlist={toggleWatchlist}
            onPaperTrade={addPaperTrade}
            onChangeTarget={(s, m) => {
              setSelectedSymbol(s);
              setSelectedMarket(m);
            }}
            onOpenOptions={openOptions}
            onOpenBacktest={openBacktest}
          />
        )}

        {tab === "fno" && (
          <FnoView
            data={fnoData}
            activeMarket={activeMarket}
            loading={loading}
            onSelectAsset={openAsset}
            onOpenOptions={openOptions}
          />
        )}

        {tab === "optiondesk" && (
          <OptionDeskView
            activeMarket={activeMarket}
            sessions={sessions}
            onSelectAsset={openAsset}
            onOpenOptions={openOptions}
          />
        )}

        {tab === "options" && (
          <OptionChainView
            symbol={selectedSymbol}
            market={selectedMarket}
            liveTick={liveTicks[selectedSymbol]}
            flash={flashMap[selectedSymbol]}
            sessions={sessions}
            onChangeTarget={(s, m) => {
              setSelectedSymbol(s);
              setSelectedMarket(m);
            }}
          />
        )}

        {tab === "backtest" && (
          <BacktestView
            symbol={selectedSymbol}
            market={selectedMarket}
            onChangeTarget={(s, m) => {
              setSelectedSymbol(s);
              setSelectedMarket(m);
            }}
          />
        )}

        {tab === "desk" && (
          <DeskView
            screenerItems={screenerItems}
            liveTicks={liveTicks}
            watchlist={watchlist}
            alerts={alerts}
            paperTrades={paperTrades}
            onToggleWatchlist={toggleWatchlist}
            onAddAlert={addAlert}
            onDeleteAlert={(id) => setAlerts((prev) => prev.filter((a) => a.id !== id))}
            onDeletePaperTrade={(id) => setPaperTrades((prev) => prev.filter((t) => t.id !== id))}
            onSelectAsset={openAsset}
          />
        )}

        {tab === "copilot" && <AiCopilotView onSelectAsset={openAsset} />}
      </main>
    </div>
  );
}

export default App;
