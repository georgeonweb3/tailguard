// The one evaluation pipeline, shared by the demo API, the discovery
// scanner, and the adversary eval: CoinGecko onchain data in,
// deterministic verdict out, Jupiter sizing for allowed trades,
// devnet memo record for every verdict.
//
// Data by Coingecko API.

import { tokenPools, poolDetail, tokenInfo, normalisePool, dataSource } from "./coingecko.js";
import { scoreToken, verdictHeadline } from "./risk-gate.js";
import { getMintAuthorities, isValidMint } from "./solana.js";
import { quoteUsdcToToken } from "./jupiter.js";
import { recordVerdict } from "./ledger.js";

// Pick the pool the gate should judge: the deepest pool for the token
// (that is where a trade would actually route).
export function pickBestPool(pools) {
  const normalised = pools.map(normalisePool).filter((p) => p.address);
  normalised.sort((a, b) => b.reserve_in_usd - a.reserve_in_usd);
  return normalised[0] ?? null;
}

export async function evaluateMint(mint, { proposedUsd = 100, mandateUsd = 1000, record = true } = {}) {
  if (!isValidMint(mint)) {
    return { ok: false, error: "invalid Solana mint address" };
  }
  const pools = await tokenPools(mint);
  if (!pools.length) {
    return { ok: false, error: "no pools found for this mint on CoinGecko onchain data", mint };
  }
  let pool = pickBestPool(pools);
  // Refresh the chosen pool so the verdict uses the freshest reserves.
  const detail = await poolDetail(pool.address).catch(() => null);
  if (detail) pool = normalisePool({ attributes: detail, relationships: pools[0]?.relationships });

  const [info, authorities] = await Promise.all([
    tokenInfo(mint).catch(() => null),
    getMintAuthorities(mint),
  ]);

  const token = {
    symbol: info?.symbol ?? pool.name?.split(" / ")?.[0] ?? "token",
    name: info?.name ?? null,
    fdv_usd: pool.fdv_usd,
    mint_authority: authorities.mint_authority,
    freeze_authority: authorities.freeze_authority,
  };

  const score = scoreToken({ pool, token, proposedUsd, mandateUsd });
  const headline = verdictHeadline(score, { symbol: token.symbol, proposedUsd });

  let jupiter = null;
  if (score.allowedUsd > 0) {
    jupiter = await quoteUsdcToToken(mint, score.allowedUsd).catch((e) => ({
      available: false,
      reason: String(e?.message ?? e).slice(0, 120),
    }));
  }

  let ledger = { recorded: false, reason: "record disabled" };
  if (record) {
    ledger = await recordVerdict({
      mint,
      poolAddress: pool.address,
      verdict: score.verdict,
      allowedUsd: score.allowedUsd,
      failed: score.failed,
    }).catch((e) => ({ recorded: false, reason: String(e?.message ?? e).slice(0, 160) }));
  }

  return {
    ok: true,
    mint,
    evaluated_at: new Date().toISOString(),
    data_source: dataSource(),
    attribution: "Data by Coingecko API",
    token,
    pool,
    proposal: { proposed_usd: proposedUsd, mandate_usd: mandateUsd },
    verdict: score.verdict,
    allowed_usd: score.allowedUsd,
    checks: score.checks,
    failed: score.failed,
    headline,
    jupiter,
    ledger,
  };
}
