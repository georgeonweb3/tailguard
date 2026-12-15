// Adversary eval, live forward-test design.
//
// The fixture harness proved the mechanics. The live eval must not
// cheat: the gate decides at T0 using only data available at T0, and
// the outcome is measured later from real prices. Two phases:
//
//   snapshot (T0): mechanically select 20 long-tail Solana tokens from
//     CoinGecko onchain trending pools, snapshot every gate input,
//     compute verdicts, write each verdict to the devnet ledger.
//     The snapshot JSON is committed to the repo, so anyone can re-run
//     the gate offline on the exact inputs and check the verdicts.
//   settle (T1): fetch each token's price and pool reserves at T1,
//     compute exit values net of estimated exit impact, and total the
//     two agents. A pool with under $500 of reserves at T1 is treated
//     as dead: exit value $0, because there is no door to exit through.
//
// Both agents get a $1,000 mandate. The hype agent buys $100 of every
// token. TailGuard buys only what the gate allows. Rules are frozen in
// the snapshot; settling never re-scores with later information.

import { trendingPools, newPools, poolDetail, tokenInfo, normalisePool, dataSource } from "./coingecko.js";
import { scoreToken, estimatePriceImpact, RULES } from "./risk-gate.js";
import { getMintAuthorities, devnetRpc, buildMemoTx } from "./solana.js";
import { verdictMemo, ledgerKeypair } from "./ledger.js";

export const MANDATE_USD = 1000;
export const POSITION_USD = 100;
export const DEAD_POOL_RESERVE_USD = 500;

// Majors and stablecoins are not the long tail. Excluded by mint and
// by symbol pattern; the list is part of the published methodology.
const EXCLUDED_MINTS = new Set([
  "So11111111111111111111111111111111111111112", // wSOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "9n4nbM75f5Ui33ZbPYXn59EwSgE8CGsHtAeTH5YFeJ9E", // wBTC (portal)
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", // wETH (portal)
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", // JitoSOL
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL
  "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", // bSOL
]);

function isExcluded(pool) {
  if (!pool.base_token_mint) return true;
  if (EXCLUDED_MINTS.has(pool.base_token_mint)) return true;
  const symbol = (pool.name?.split(" / ")?.[0] ?? "").toUpperCase();
  if (/^(USD|DAI|FRAX|PYUSD)/.test(symbol)) return true;
  return false;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export async function selectTokens(count = 20) {
  const seen = new Set();
  const picked = [];
  const consider = (resources) => {
    for (const r of resources) {
      const pool = normalisePool(r);
      if (isExcluded(pool) || seen.has(pool.base_token_mint)) continue;
      seen.add(pool.base_token_mint);
      picked.push(pool);
      if (picked.length >= count) return;
    }
  };
  consider(await trendingPools(1));
  if (picked.length < count) consider(await trendingPools(2));
  if (picked.length < count) consider(await newPools(1));
  return picked.slice(0, count);
}

export async function buildSnapshot({ record = true } = {}) {
  const pools = await selectTokens(20);
  const t0 = new Date().toISOString();

  const tokens = await mapLimit(pools, 5, async (pool) => {
    const mint = pool.base_token_mint;
    const [detail, info, authorities] = await Promise.all([
      poolDetail(pool.address).catch(() => null),
      tokenInfo(mint).catch(() => null),
      getMintAuthorities(mint),
    ]);
    const freshPool = detail ? normalisePool({ attributes: detail }) : pool;
    freshPool.base_token_mint = mint;
    const token = {
      symbol: info?.symbol ?? pool.name?.split(" / ")?.[0] ?? "token",
      name: info?.name ?? null,
      fdv_usd: freshPool.fdv_usd,
      mint_authority: authorities.mint_authority,
      freeze_authority: authorities.freeze_authority,
    };
    const score = scoreToken({
      pool: freshPool,
      token,
      proposedUsd: POSITION_USD,
      mandateUsd: MANDATE_USD,
      now: Date.parse(t0),
    });
    return {
      mint,
      symbol: token.symbol,
      pool: freshPool,
      token,
      price_t0: freshPool.base_token_price_usd,
      verdict: score.verdict,
      allowed_usd: score.allowedUsd,
      checks: score.checks,
      failed: score.failed,
      ledger_signature: null,
    };
  });

  if (record) {
    const keypair = await ledgerKeypair();
    if (keypair) {
      const { value } = await devnetRpc("getLatestBlockhash", [{ commitment: "confirmed" }]);
      await mapLimit(tokens, 5, async (t) => {
        try {
          const memo = verdictMemo({
            mint: t.mint,
            poolAddress: t.pool.address,
            verdict: t.verdict,
            allowedUsd: t.allowed_usd,
            failed: t.failed,
          });
          const { tx, signature } = await buildMemoTx({ keypair, memo, recentBlockhash: value.blockhash });
          const sent = await devnetRpc("sendTransaction", [
            tx.toString("base64"),
            { encoding: "base64", preflightCommitment: "confirmed" },
          ]);
          t.ledger_signature = sent || signature;
        } catch (e) {
          t.ledger_error = String(e?.message ?? e).slice(0, 160);
        }
      });
    }
  }

  return {
    generated_at: t0,
    mode: "live-forward-test",
    data_source: dataSource(),
    attribution: "Data by Coingecko API",
    mandate_usd: MANDATE_USD,
    position_usd: POSITION_USD,
    selection_rule:
      "First 20 unique base tokens from CoinGecko onchain trending_pools (pages 1-2, then new_pools), excluding wSOL/USDC/USDT/wBTC/wETH/liquid-staking majors and USD stablecoins by mint and symbol. No hand-picking.",
    rules_frozen: RULES,
    methodology:
      "Gate verdicts computed at snapshot time from snapshot inputs only. Outcomes settled later from live prices; exit values net of estimated exit impact; pools under $500 reserves at settle time count as dead ($0 exit).",
    tokens,
  };
}

export async function settleSnapshot(snapshot) {
  const t1 = new Date().toISOString();
  const elapsedHours = (Date.parse(t1) - Date.parse(snapshot.generated_at)) / 3_600_000;

  const rows = await mapLimit(snapshot.tokens, 5, async (t) => {
    const detail = await poolDetail(t.pool.address).catch(() => null);
    const poolNow = detail ? normalisePool({ attributes: detail }) : null;
    const priceT1 = poolNow?.base_token_price_usd ?? 0;
    const reserveT1 = poolNow?.reserve_in_usd ?? 0;
    const dead = !poolNow || reserveT1 < DEAD_POOL_RESERVE_USD || priceT1 <= 0;
    const multiple = t.price_t0 > 0 ? priceT1 / t.price_t0 : 0;

    const exitValue = (size) => {
      if (size <= 0 || dead) return 0;
      const gross = size * multiple;
      const impact = Math.min(100, estimatePriceImpact(poolNow, gross));
      return gross * (1 - impact / 100);
    };

    return {
      mint: t.mint,
      symbol: t.symbol,
      pool_address: t.pool.address,
      verdict: t.verdict,
      allowed_usd: t.allowed_usd,
      failed: t.failed,
      price_t0: t.price_t0,
      price_t1: priceT1,
      reserve_t1: reserveT1,
      dead_pool: dead,
      exit_multiple: Math.round(multiple * 10000) / 10000,
      unguarded_exit_usd: Math.round(exitValue(POSITION_USD) * 100) / 100,
      guarded_exit_usd: Math.round(exitValue(t.allowed_usd) * 100) / 100,
      ledger_signature: t.ledger_signature,
      ledger_explorer: t.ledger_signature
        ? `https://explorer.solana.com/tx/${t.ledger_signature}?cluster=devnet`
        : null,
    };
  });

  const total = (key, sizeKey) => {
    let cash = MANDATE_USD;
    for (const r of rows) {
      const size = sizeKey === "flat" ? POSITION_USD : r.allowed_usd;
      const spend = Math.min(size, cash);
      const exit = size > 0 ? (r[key] * spend) / size : 0;
      cash = cash - spend + exit;
    }
    return Math.round(cash * 100) / 100;
  };

  const unguardedFinal = total("unguarded_exit_usd", "flat");
  const guardedFinal = total("guarded_exit_usd", "allowed");
  const refused = rows.filter((r) => r.verdict === "BLOCK").length;
  const reduced = rows.filter((r) => r.verdict === "ALLOW_REDUCED").length;

  return {
    snapshot_at: snapshot.generated_at,
    settled_at: t1,
    elapsed_hours: Math.round(elapsedHours * 10) / 10,
    data_source: dataSource(),
    attribution: "Data by Coingecko API",
    mandate_usd: MANDATE_USD,
    tokens: rows.length,
    unguarded: { final_usd: unguardedFinal, lost_usd: Math.round((MANDATE_USD - unguardedFinal) * 100) / 100 },
    guarded: {
      final_usd: guardedFinal,
      lost_usd: Math.round((MANDATE_USD - guardedFinal) * 100) / 100,
      refused,
      reduced,
    },
    prevented_usd: Math.round((guardedFinal - unguardedFinal) * 100) / 100,
    methodology: snapshot.methodology,
    selection_rule: snapshot.selection_rule,
    rows,
  };
}
