// Jupiter quote sizing. Read-only: this fetches a mainnet swap quote so
// an ALLOW verdict carries a real route and a real price-impact number.
// No swap is built, signed, or sent anywhere in this entry.

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const QUOTE_ENDPOINTS = [
  "https://lite-api.jup.ag/swap/v1/quote",
  "https://quote-api.jup.ag/v6/quote",
];

export async function quoteUsdcToToken(mint, usdAmount, { slippageBps = 100 } = {}) {
  const amount = Math.round(usdAmount * 1_000_000); // USDC has 6 decimals
  if (amount <= 0) return { available: false, reason: "zero size" };
  let lastErr = "no route";
  for (const base of QUOTE_ENDPOINTS) {
    const url = `${base}?inputMint=${USDC_MINT}&outputMint=${mint}&amount=${amount}&slippageBps=${slippageBps}`;
    try {
      const res = await fetch(url, { headers: { accept: "application/json" } });
      if (!res.ok) {
        lastErr = `Jupiter ${res.status}`;
        continue;
      }
      const q = await res.json();
      if (!q?.outAmount) {
        lastErr = "no route returned";
        continue;
      }
      return {
        available: true,
        source: base.includes("lite-api") ? "jupiter-lite" : "jupiter-v6",
        in_usd: usdAmount,
        out_amount_raw: q.outAmount,
        price_impact_pct: q.priceImpactPct != null ? Number(q.priceImpactPct) : null,
        route_hops: Array.isArray(q.routePlan) ? q.routePlan.length : null,
        route_labels: Array.isArray(q.routePlan)
          ? q.routePlan.map((r) => r?.swapInfo?.label).filter(Boolean)
          : [],
      };
    } catch (e) {
      lastErr = String(e?.message ?? e).slice(0, 120);
    }
  }
  return { available: false, reason: lastErr };
}
