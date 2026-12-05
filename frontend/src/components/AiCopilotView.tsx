import { useState } from "react";
import { Bot, Send, Sparkles } from "lucide-react";
import { api } from "../api";
import type { MarketType } from "../types";

interface Message {
  role: "user" | "ai";
  text: string;
  cards?: any[];
}

interface Props {
  onSelectAsset: (symbol: string, market: MarketType) => void;
}

const PROMPTS = [
  "Best crypto picks right now",
  "Analyze NIFTY option chain and strategy",
  "Show F&O long buildup stocks",
  "Compare BTC and SOL technicals",
  "What option strategy for SPY?",
  "Top India NSE stocks to watch",
];

export function AiCopilotView({ onSelectAsset }: Props) {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "ai",
      text: "Ask me anything about Crypto, India NSE/F&O, US Equities, or Option Chains. I compute live technical indicators, Greeks, Max Pain, and multi-factor conviction scores locally with zero external LLM keys.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const send = async (q: string) => {
    const query = q.trim();
    if (!query || loading) return;
    setMessages((prev) => [...prev, { role: "user", text: query }]);
    setInput("");
    setLoading(true);
    try {
      const res = await api.askAi(query);
      setMessages((prev) => [...prev, { role: "ai", text: res.answer, cards: res.cards }]);
    } catch (err: any) {
      setMessages((prev) => [...prev, { role: "ai", text: `Error: ${err.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col rounded-2xl border border-slate-800 bg-slate-900/70">
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Bot className="h-5 w-5 text-cyan-400" />
          <div>
            <h2 className="text-sm font-bold text-white">Local Quant AI Copilot</h2>
            <p className="text-[11px] text-slate-400">Data-backed multi-market analysis, F&O & option chain insights</p>
          </div>
        </div>
        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
          100% Local Quant Engine
        </span>
      </div>

      {/* Prompt Chips */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-800/80 bg-slate-950/40 px-5 py-2.5">
        {PROMPTS.map((p) => (
          <button
            key={p}
            onClick={() => send(p)}
            className="inline-flex items-center gap-1 rounded-full border border-slate-700/80 bg-slate-900 px-3 py-1 text-[11px] text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-300"
          >
            <Sparkles className="h-3 w-3 text-cyan-400" />
            {p}
          </button>
        ))}
      </div>

      {/* Chat Log */}
      <div className="h-[460px] space-y-4 overflow-y-auto p-5">
        {messages.map((m, idx) => (
          <div key={idx} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                m.role === "user"
                  ? "bg-cyan-500 text-slate-950 font-medium"
                  : "border border-slate-800 bg-slate-950/80 text-slate-200"
              }`}
            >
              <div className="whitespace-pre-wrap">{m.text}</div>

              {m.cards && m.cards.length > 0 && (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {m.cards.map((c, ci) => (
                    <div
                      key={ci}
                      onClick={() => c.symbol && c.market && onSelectAsset(c.symbol, c.market)}
                      className={`rounded-xl border border-slate-800 bg-slate-900/90 p-3 ${
                        c.symbol ? "cursor-pointer hover:border-cyan-500/50" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">{c.title}</span>
                        <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono-num text-[10px] text-cyan-300">
                          {c.badge}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono-num text-[11px]">
                        {Object.entries(c.metrics || {}).map(([mk, mv]) => (
                          <div key={mk}>
                            <span className="text-slate-500">{mk}: </span>
                            <span className="text-slate-200">{String(mv)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/80 px-4 py-2.5 text-xs text-cyan-300">
              Computing technicals, Greeks & AI scores...
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="flex gap-2 border-t border-slate-800 p-3.5"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about any stock, crypto, F&O buildup, or option chain..."
          className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          Analyze
        </button>
      </form>
    </div>
  );
}
