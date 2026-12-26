export type MarketType = "crypto" | "india" | "us";

export interface TradePlan {
  bias: "LONG" | "SHORT";
  entry: number;
  stop_loss: number;
  target_1: number;
  target_2: number;
  risk_reward: string;
}

export interface ScreenerItem {
  symbol: string;
  display: string;
  name: string;
  market: MarketType;
  currency: "USD" | "INR";
  data_source: string;
  price: number;
  change_pct: number;
  rsi_14: number;
  rvol: number;
  vol_zscore: number;
  adx_14: number;
  realized_vol_pct: number;
  supertrend_dir: number;
  ai_score: number;
  signal: "STRONG BUY" | "BUY" | "NEUTRAL" | "SELL" | "STRONG SELL";
  confidence: number;
  trade_plan: TradePlan;
  rationale: string[];
  derivatives?: {
    funding_rate_pct?: number;
    funding_apr_pct?: number;
    basis_pct?: number;
    open_interest?: number;
    oi_change_pct?: number;
    buildup?: string;
    oi_source?: string;
    whale_ls_ratio?: number;
    whale_long_pct?: number;
    taker_buy_sell_ratio?: number;
  };
}

export interface NseIndexMetric {
  name: string;
  last: number;
  change_pct: number;
}

export interface OverviewResponse {
  updated_at: string;
  regime: {
    label: string;
    breadth_score: number;
    bullish_count: number;
    bearish_count: number;
    total_tracked: number;
  };
  india_vix?: NseIndexMetric | null;
  sectors?: NseIndexMetric[];
  benchmarks: ScreenerItem[];
  top_picks: {
    crypto: ScreenerItem[];
    india: ScreenerItem[];
    us: ScreenerItem[];
  };
}

export interface OhlcvPoint {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ema_9: number;
  ema_21: number;
  ema_50: number;
  bb_upper: number;
  bb_lower: number;
  supertrend: number;
  rsi_14: number;
  macd: number;
  macd_signal: number;
  macd_hist: number;
}

export interface AssetAnalysisResponse {
  symbol: string;
  display: string;
  name: string;
  market: MarketType;
  currency: "USD" | "INR";
  timeframe: string;
  data_source: string;
  snapshot: {
    price: number;
    prev_close: number;
    change_pct: number;
    ema_9: number;
    ema_21: number;
    ema_50: number;
    ema_200: number;
    rsi_14: number;
    macd: number;
    macd_signal: number;
    macd_hist: number;
    bb_upper: number;
    bb_lower: number;
    bb_pct_b: number;
    bb_width: number;
    atr_14: number;
    atr_pct: number;
    supertrend_dir: number;
    supertrend: number;
    adx_14: number;
    rvol: number;
    vol_zscore: number;
    realized_vol_pct: number;
    levels: {
      pivot: number;
      r1: number;
      r2: number;
      s1: number;
      s2: number;
      swing_high_20: number;
      swing_low_20: number;
    };
  };
  derivatives: Record<string, any>;
  ai: {
    symbol: string;
    ai_score: number;
    signal: string;
    confidence: number;
    factor_scores: {
      trend: number;
      momentum: number;
      volume: number;
      structure: number;
      derivatives: number;
    };
    trade_plan: TradePlan;
    rationale: string[];
  };
  series: OhlcvPoint[];
}

export interface OptionChainRow {
  strike: number;
  is_atm: boolean;
  call_oi: number;
  call_chg_oi: number;
  call_volume: number;
  call_iv: number;
  call_ltp: number;
  call_delta: number;
  call_gamma: number;
  call_theta: number;
  call_vega: number;
  put_oi: number;
  put_chg_oi: number;
  put_volume: number;
  put_iv: number;
  put_ltp: number;
  put_delta: number;
  put_gamma: number;
  put_theta: number;
  put_vega: number;
  net_gex: number;
}

export interface UoaAlert {
  strike: number;
  side: "CALL" | "PUT";
  tag: string;
  volume: number;
  oi: number;
  vol_oi_ratio: number;
  ltp: number;
  iv: number;
}

export interface StrategyLeg {
  action: "BUY" | "SELL";
  type: "CALL" | "PUT";
  strike: number;
  premium: number;
  iv?: number;
  qty?: number;
  delta?: number;
}

export interface OptionChainResponse {
  symbol: string;
  name: string;
  market: MarketType;
  currency: "USD" | "INR";
  data_source: string;
  selected_expiry: string;
  expiries: string[];
  metrics: {
    spot: number;
    atm_strike: number;
    atm_straddle?: number;
    atm_iv: number;
    iv_skew?: number;
    iv_rank: number;
    pcr_oi: number;
    pcr_volume: number;
    max_pain: number;
    gamma_flip?: number;
    call_wall_resistance: number;
    put_wall_support: number;
    expected_move_pts: number;
    expected_move_pct: number;
    total_call_oi: number;
    total_put_oi: number;
    dte_days: number;
  };
  chain: OptionChainRow[];
  uoa_alerts?: UoaAlert[];
  ai_strategy: {
    symbol: string;
    name: string;
    thesis: string;
    net_credit_debit: number;
    max_profit: number;
    max_loss: number;
    legs: StrategyLeg[];
    payoff_curve: { price: number; pnl: number }[];
  };
}

export interface FnoOverviewResponse {
  updated_at: string;
  india_vix?: NseIndexMetric | null;
  sectors?: NseIndexMetric[];
  buildup_matrix: Record<string, ScreenerItem[]>;
  india_fno: ScreenerItem[];
  crypto_perps: ScreenerItem[];
  us_derivatives: ScreenerItem[];
}

export interface BacktestResponse {
  symbol: string;
  display: string;
  name: string;
  market: MarketType;
  currency: "USD" | "INR";
  data_source: string;
  strategy: string;
  bars_tested: number;
  metrics: {
    strategy_return_pct: number;
    buy_hold_return_pct: number;
    alpha_pct: number;
    win_rate_pct: number;
    profit_factor: number;
    sharpe_ratio: number;
    max_drawdown_pct: number;
    total_trades: number;
  };
  equity_curve: { time: string; strategy: number; buy_hold: number }[];
  trades: {
    entry_time: string;
    exit_time: string;
    entry_price: number;
    exit_price: number;
    return_pct: number;
  }[];
}

export interface MarketSessionInfo {
  is_open: boolean;
  label: string;
  detail: string;
}

export type MarketSessions = Record<MarketType, MarketSessionInfo>;

export interface LiveTick {
  symbol: string;
  market: MarketType;
  price: number;
  change_pct: number;
  high_24h?: number;
  low_24h?: number;
  volume_quote?: number;
}

export interface PaperTrade {
  id: string;
  symbol: string;
  display: string;
  market: MarketType;
  currency: "USD" | "INR";
  bias: "LONG" | "SHORT";
  entry: number;
  stop_loss: number;
  target_1: number;
  qty: number;
  opened_at: string;
}

export interface PriceAlert {
  id: string;
  symbol: string;
  display: string;
  market: MarketType;
  condition: "ABOVE" | "BELOW";
  price: number;
  triggered: boolean;
  created_at: string;
}

export interface IndexConstituentMover {
  symbol: string;
  name: string;
  market: MarketType;
  weight_pct: number;
  price: number;
  prev_close: number;
  change_pct: number;
  rvol: number;
  pts_impact: number;
}

export interface IndexMoversResponse {
  symbol: string;
  name: string;
  market: MarketType;
  currency: "USD" | "INR";
  lot_size: number;
  updated_at: string;
  spot: number;
  data_source: string;
  summary: {
    net_pull_pts: number;
    net_drag_pts: number;
    net_impact_pts: number;
    advancers: number;
    decliners: number;
    breadth_pct: number;
    divergent: boolean;
  };
  pullers: IndexConstituentMover[];
  draggers: IndexConstituentMover[];
  all_constituents: IndexConstituentMover[];
  option_metrics: OptionChainResponse["metrics"];
  option_trade_signal: {
    verdict: string;
    bias: "BULLISH" | "BEARISH" | "NEUTRAL";
    reasons: string[];
    suggested_trade: {
      instrument?: string;
      action?: string;
      strike?: number;
      option_type?: string;
      entry_premium?: number;
      stop_loss_premium?: number;
      target_premium?: number;
      delta?: number;
      theta?: number;
      lot_size?: number;
      capital_per_lot?: number;
    };
  };
}
