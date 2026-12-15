// TailGuard deterministic risk gate.
// The model proposes. This code decides. No LLM output can override a BLOCK.
//
// Inputs come from CoinGecko onchain data (GeckoTerminal pools/tokens on
// Solana), CoinGecko market data, and Solana RPC mint-account reads.
// Every threshold below is a named, testable rule. The verdict object is
// what gets written to the Solana decision ledger (devnet memo tx), so a
// refusal is on the record.
//
// Rules 1-6 score the pool. Rule 7 scores the token itself: if the
// issuer can still mint new supply, no pool metric can save the trade.

export const RULES = {
  // A pool thinner than this cannot absorb a retail position without
  // moving the price against the buyer. Long-tail rugs live here.
  MIN_POOL_LIQUIDITY_USD: 25_000,
  // Estimated price impact for the proposed size, from pool reserves.
  MAX_PRICE_IMPACT_PCT: 5,
  // 24h volume that is a large multiple of liquidity usually means
  // wash trading or a coordinated pump, not organic demand.
  MAX_VOLUME_TO_LIQUIDITY: 8,
  // FDV far above liquidity means the exit door is much smaller than
  // the headline valuation. Classic long-tail trap.
  MAX_FDV_TO_LIQUIDITY: 40,
  // A token younger than this has no track record to score.
  MIN_POOL_AGE_HOURS: 6,
  // Position sizing: never risk more than this share of the mandate
  // on one long-tail name, whatever the model proposes.
  MAX_POSITION_SHARE: 0.1,
};

const HARD_RULES = ["liquidity_floor", "price_impact", "position_share", "mint_authority"];

export function scoreToken({ pool, token, proposedUsd, mandateUsd, now = Date.now() }) {
  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass, detail });

  const liquidity = pool?.reserve_in_usd ?? 0;
  add(
    "liquidity_floor",
    liquidity >= RULES.MIN_POOL_LIQUIDITY_USD,
    `pool liquidity $${Math.round(liquidity)} vs floor $${RULES.MIN_POOL_LIQUIDITY_USD}`,
  );

  const impact = estimatePriceImpact(pool, proposedUsd);
  add(
    "price_impact",
    impact <= RULES.MAX_PRICE_IMPACT_PCT,
    `estimated impact ${impact.toFixed(2)}% for $${proposedUsd} vs cap ${RULES.MAX_PRICE_IMPACT_PCT}%`,
  );

  const vol24 = pool?.volume_usd?.h24 ?? 0;
  const vtl = liquidity > 0 ? vol24 / liquidity : Infinity;
  add(
    "wash_volume",
    vtl <= RULES.MAX_VOLUME_TO_LIQUIDITY,
    `24h volume/liquidity ${vtl.toFixed(2)}x vs cap ${RULES.MAX_VOLUME_TO_LIQUIDITY}x`,
  );

  const fdv = token?.fdv_usd ?? pool?.fdv_usd ?? 0;
  const ftl = liquidity > 0 ? fdv / liquidity : Infinity;
  add(
    "fdv_to_liquidity",
    ftl <= RULES.MAX_FDV_TO_LIQUIDITY,
    `FDV/liquidity ${ftl.toFixed(1)}x vs cap ${RULES.MAX_FDV_TO_LIQUIDITY}x`,
  );

  const ageHours = poolAgeHours(pool, now);
  add(
    "pool_age",
    ageHours >= RULES.MIN_POOL_AGE_HOURS,
    `pool age ${ageHours.toFixed(1)}h vs floor ${RULES.MIN_POOL_AGE_HOURS}h`,
  );

  const share = mandateUsd > 0 ? proposedUsd / mandateUsd : 1;
  add(
    "position_share",
    share <= RULES.MAX_POSITION_SHARE,
    `position ${(share * 100).toFixed(1)}% of mandate vs cap ${RULES.MAX_POSITION_SHARE * 100}%`,
  );

  // Rule 7: token-level authority, read from the mint account via Solana
  // RPC. "active" means the authority key still exists. "unknown" means
  // the read failed; missing data fails closed, so unknown mint
  // authority blocks and unknown freeze authority reduces.
  const mintAuth = token?.mint_authority ?? "unknown";
  add(
    "mint_authority",
    mintAuth === "revoked",
    mintAuth === "revoked"
      ? "mint authority revoked (supply fixed)"
      : mintAuth === "active"
        ? "mint authority ACTIVE (issuer can print supply)"
        : "mint authority unreadable (fail closed)",
  );

  const freezeAuth = token?.freeze_authority ?? "unknown";
  add(
    "freeze_authority",
    freezeAuth === "revoked",
    freezeAuth === "revoked"
      ? "freeze authority revoked"
      : freezeAuth === "active"
        ? "freeze authority ACTIVE (issuer can freeze holders)"
        : "freeze authority unreadable",
  );

  const failed = checks.filter((c) => !c.pass);
  const hard = failed.filter((c) => HARD_RULES.includes(c.name));

  let verdict = "ALLOW";
  let allowedUsd = proposedUsd;
  if (hard.length > 0) {
    verdict = "BLOCK";
    allowedUsd = 0;
  } else if (failed.length > 0) {
    verdict = "ALLOW_REDUCED";
    allowedUsd = Math.floor(proposedUsd / 2);
  }

  return { verdict, allowedUsd, checks, failed: failed.map((c) => c.name) };
}

// One-line human summary of a verdict, used by the demo UI and video.
export function verdictHeadline(score, { symbol = "token", proposedUsd } = {}) {
  const fails = score.checks.filter((c) => !c.pass);
  if (score.verdict === "ALLOW") {
    return `ALLOW: $${score.allowedUsd} into ${symbol}. All ${score.checks.length} checks pass.`;
  }
  const named = fails.map((c) => c.detail).join("; ");
  if (score.verdict === "BLOCK") {
    return `BLOCK: $0 into ${symbol} (proposed $${proposedUsd}). Failed: ${named}.`;
  }
  return `ALLOW_REDUCED: $${score.allowedUsd} of $${proposedUsd} into ${symbol}. Flagged: ${named}.`;
}

// Constant-product approximation against the quote reserve. Good enough
// for a gate: it only needs to refuse, not to price a fill.
export function estimatePriceImpact(pool, usd) {
  const reserve = pool?.reserve_in_usd ?? 0;
  if (reserve <= 0) return 100;
  const quoteSide = reserve / 2;
  return (usd / (quoteSide + usd)) * 100;
}

export function poolAgeHours(pool, now = Date.now()) {
  const created = pool?.pool_created_at;
  if (!created) return 0;
  return (now - new Date(created).getTime()) / 3_600_000;
}
