import type { StrategyLeg } from "./types";

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-ax * ax));
  return sign * y;
}

export function normCdf(x: number): number {
  return 0.5 * (1 + erf(x / Math.SQRT2));
}

function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

export function bsmGreeks(
  spot: number,
  strike: number,
  tYears: number,
  rate: number,
  ivDec: number,
  type: "CALL" | "PUT",
) {
  const t = Math.max(tYears, 1e-5);
  const sigma = Math.max(ivDec, 0.02);
  const s = Math.max(spot, 1e-6);
  const k = Math.max(strike, 1e-6);
  const sqrtT = Math.sqrt(t);
  const d1 = (Math.log(s / k) + (rate + 0.5 * sigma * sigma) * t) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const disc = Math.exp(-rate * t);
  const pdf = normPdf(d1);

  if (type === "CALL") {
    const nd1 = normCdf(d1);
    const nd2 = normCdf(d2);
    return {
      price: Math.max(0, s * nd1 - k * disc * nd2),
      delta: nd1,
      gamma: pdf / (s * sigma * sqrtT),
      theta: (-(s * pdf * sigma) / (2 * sqrtT) - rate * k * disc * nd2) / 365,
      vega: (s * pdf * sqrtT) / 100,
    };
  }
  const nNegD1 = normCdf(-d1);
  const nNegD2 = normCdf(-d2);
  return {
    price: Math.max(0, k * disc * nNegD2 - s * nNegD1),
    delta: normCdf(d1) - 1,
    gamma: pdf / (s * sigma * sqrtT),
    theta: (-(s * pdf * sigma) / (2 * sqrtT) + rate * k * disc * nNegD2) / 365,
    vega: (s * pdf * sqrtT) / 100,
  };
}

export interface PortfolioSimulation {
  netPremium: number;
  netDelta: number;
  netGamma: number;
  netTheta: number;
  netVega: number;
  maxProfit: number;
  maxLoss: number;
  popPct: number;
  breakevens: number[];
  curve: { price: number; expiryPnl: number; tPlusPnl: number }[];
}

export function simulateStrategy(
  legs: StrategyLeg[],
  spot: number,
  atmIvPct: number,
  dteDays: number,
  daysElapsed: number,
  ivShockPct: number,
  strikesRange: number[],
): PortfolioSimulation {
  if (legs.length === 0 || strikesRange.length === 0) {
    return {
      netPremium: 0,
      netDelta: 0,
      netGamma: 0,
      netTheta: 0,
      netVega: 0,
      maxProfit: 0,
      maxLoss: 0,
      popPct: 0,
      breakevens: [],
      curve: [],
    };
  }

  const rate = 0.06;
  const remDays = Math.max(0.1, dteDays - daysElapsed);
  const remYears = remDays / 365;
  const baseYears = Math.max(dteDays / 365, 1 / 365);

  let netPremium = 0;
  let netDelta = 0;
  let netGamma = 0;
  let netTheta = 0;
  let netVega = 0;

  for (const leg of legs) {
    const q = leg.qty || 1;
    const sign = leg.action === "BUY" ? 1 : -1;
    netPremium += (leg.action === "SELL" ? 1 : -1) * leg.premium * q;
    const ivDec = Math.max(0.05, ((leg.iv ?? atmIvPct) + ivShockPct) / 100);
    const g = bsmGreeks(spot, leg.strike, remYears, rate, ivDec, leg.type);
    netDelta += sign * q * g.delta;
    netGamma += sign * q * g.gamma;
    netTheta += sign * q * g.theta;
    netVega += sign * q * g.vega;
  }

  const minK = Math.min(...strikesRange, ...legs.map((l) => l.strike)) * 0.94;
  const maxK = Math.max(...strikesRange, ...legs.map((l) => l.strike)) * 1.06;
  const steps = 36;
  const step = Math.max((maxK - minK) / steps, 1e-4);

  const curve: { price: number; expiryPnl: number; tPlusPnl: number }[] = [];
  let maxProfit = -Infinity;
  let maxLoss = Infinity;
  const breakevens: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const px = minK + i * step;
    let expiryPnl = 0;
    let tPlusPnl = 0;

    for (const leg of legs) {
      const q = leg.qty || 1;
      const intrinsic = leg.type === "CALL" ? Math.max(0, px - leg.strike) : Math.max(0, leg.strike - px);
      const legExp = leg.action === "BUY" ? intrinsic - leg.premium : leg.premium - intrinsic;
      expiryPnl += q * legExp;

      const ivDec = Math.max(0.05, ((leg.iv ?? atmIvPct) + ivShockPct) / 100);
      const theo = bsmGreeks(px, leg.strike, remYears, rate, ivDec, leg.type).price;
      const legT = leg.action === "BUY" ? theo - leg.premium : leg.premium - theo;
      tPlusPnl += q * legT;
    }

    expiryPnl = Number(expiryPnl.toFixed(2));
    tPlusPnl = Number(tPlusPnl.toFixed(2));
    maxProfit = Math.max(maxProfit, expiryPnl);
    maxLoss = Math.min(maxLoss, expiryPnl);
    curve.push({ price: Number(px.toFixed(2)), expiryPnl, tPlusPnl });

    if (i > 0) {
      const prev = curve[i - 1];
      if ((prev.expiryPnl < 0 && expiryPnl >= 0) || (prev.expiryPnl > 0 && expiryPnl <= 0)) {
        breakevens.push(Number(((prev.price + px) / 2).toFixed(2)));
      }
    }
  }

  // Approximate log-normal Probability of Profit using ATM IV
  const sigma = Math.max(0.05, atmIvPct / 100);
  let profitableWeight = 0;
  let totalWeight = 0;
  for (const pt of curve) {
    const z = Math.log(pt.price / Math.max(spot, 1e-6)) / (sigma * Math.sqrt(baseYears));
    const w = normPdf(z);
    totalWeight += w;
    if (pt.expiryPnl > 0) profitableWeight += w;
  }
  const popPct = totalWeight > 0 ? Number(((profitableWeight / totalWeight) * 100).toFixed(1)) : 50;

  return {
    netPremium: Number(netPremium.toFixed(2)),
    netDelta: Number(netDelta.toFixed(3)),
    netGamma: Number(netGamma.toFixed(5)),
    netTheta: Number(netTheta.toFixed(2)),
    netVega: Number(netVega.toFixed(2)),
    maxProfit: Number(maxProfit.toFixed(2)),
    maxLoss: Number(maxLoss.toFixed(2)),
    popPct,
    breakevens,
    curve,
  };
}
