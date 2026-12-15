import { trendingPools, normalisePool, dataSource } from "../src/coingecko.js";
import { scoreToken } from "../src/risk-gate.js";
import { getMintAuthorities } from "../src/solana.js";

// Live discovery: the agent scans trending Solana pools and pre-scores
// every one at a $100 proposal. Full verdicts (with Jupiter sizing and
// a ledger record) come from /api/evaluate.
export default async function handler(req, res) {
  try {
    const resources = await trendingPools(1);
    const pools = resources.map(normalisePool).filter((p) => p.base_token_mint);
    const scored = [];
    for (const pool of pools.slice(0, 20)) {
      const authorities = await getMintAuthorities(pool.base_token_mint);
      const token = {
        symbol: pool.name?.split(" / ")?.[0] ?? "token",
        fdv_usd: pool.fdv_usd,
        mint_authority: authorities.mint_authority,
        freeze_authority: authorities.freeze_authority,
      };
      const score = scoreToken({ pool, token, proposedUsd: 100, mandateUsd: 1000 });
      scored.push({
        mint: pool.base_token_mint,
        symbol: token.symbol,
        pool,
        verdict: score.verdict,
        allowed_usd: score.allowedUsd,
        failed: score.failed,
      });
    }
    res.status(200).json({
      ok: true,
      scanned_at: new Date().toISOString(),
      data_source: dataSource(),
      attribution: "Data by Coingecko API",
      proposal_usd: 100,
      pools: scored,
    });
  } catch (e) {
    res.status(502).json({ ok: false, error: String(e?.message ?? e).slice(0, 300) });
  }
}
