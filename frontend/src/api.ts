import type {
  AssetAnalysisResponse,
  BacktestResponse,
  FnoOverviewResponse,
  IndexMoversResponse,
  MarketType,
  OptionChainResponse,
  OverviewResponse,
  ScreenerItem,
} from "./types";

const BASE = "/api";

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getBootstrap: () =>
    fetchJson<{
      overview: OverviewResponse;
      screener: { market: string; count: number; updated_at: string; items: ScreenerItem[] };
      fno: FnoOverviewResponse;
      sessions: Record<MarketType, { is_open: boolean; label: string; detail: string }>;
    }>(`${BASE}/bootstrap`),
  getOverview: () => fetchJson<OverviewResponse>(`${BASE}/overview`),
  getScreener: (market: "all" | MarketType = "all", limit = 30) =>
    fetchJson<{ market: string; count: number; updated_at: string; items: ScreenerItem[] }>(
      `${BASE}/screener?market=${market}&limit=${limit}`,
    ),
  analyzeAsset: (symbol: string, market?: MarketType, timeframe = "1d") => {
    const params = new URLSearchParams({ timeframe });
    if (market) params.set("market", market);
    return fetchJson<AssetAnalysisResponse>(`${BASE}/analyze/${encodeURIComponent(symbol)}?${params.toString()}`);
  },
  getFnoOverview: () => fetchJson<FnoOverviewResponse>(`${BASE}/fno/overview`),
  getOptionChain: (symbol: string, market?: MarketType, expiry?: string) => {
    const params = new URLSearchParams();
    if (market) params.set("market", market);
    if (expiry) params.set("expiry", expiry);
    const qs = params.toString();
    return fetchJson<OptionChainResponse>(`${BASE}/options/${encodeURIComponent(symbol)}${qs ? `?${qs}` : ""}`);
  },
  getBacktest: (symbol: string, market?: MarketType, strategy = "ai_composite") => {
    const params = new URLSearchParams({ strategy });
    if (market) params.set("market", market);
    return fetchJson<BacktestResponse>(`${BASE}/backtest/${encodeURIComponent(symbol)}?${params.toString()}`);
  },
  getIndexMovers: (indexSymbol = "NIFTY") =>
    fetchJson<IndexMoversResponse>(`${BASE}/movers/${encodeURIComponent(indexSymbol)}`),
  askAi: (question: string) =>
    fetchJson<{ answer: string; cards: any[] }>(`${BASE}/ai/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    }),
};

export function formatPrice(val: number, currency: "USD" | "INR" = "USD"): string {
  const sym = currency === "INR" ? "₹" : "$";
  if (val >= 1000) {
    return `${sym}${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (val >= 1) {
    return `${sym}${val.toFixed(2)}`;
  }
  return `${sym}${val.toFixed(4)}`;
}

export function signalStyle(signal: string): string {
  if (signal.includes("STRONG BUY")) return "bg-emerald-500/20 text-emerald-300 border-emerald-500/40";
  if (signal.includes("BUY")) return "bg-teal-500/15 text-teal-300 border-teal-500/35";
  if (signal.includes("STRONG SELL")) return "bg-rose-500/20 text-rose-300 border-rose-500/40";
  if (signal.includes("SELL")) return "bg-orange-500/15 text-orange-300 border-orange-500/35";
  return "bg-slate-700/40 text-slate-300 border-slate-600/50";
}
