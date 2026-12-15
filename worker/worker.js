// TailGuard Cloudflare Worker entry. Same lib code as the Vercel build
// (src/*.js); this entry only adapts routing to the fetch API and
// serves the static demo assets. Env bindings are mirrored into
// process.env so the shared lib reads COINGECKO_API_KEY and
// SOLANA_DEVNET_SECRET the same way on both hosts.
//
// Data by Coingecko API.

import { evaluateMint } from "./src/evaluate.js";
import { trendingPools, normalisePool, dataSource } from "./src/coingecko.js";
import { scoreToken } from "./src/risk-gate.js";
import { getMintAuthorities, getDevnetBalance, getSignatureStatus, requestDevnetAirdrop, devnetRpc, buildMemoTx } from "./src/solana.js";
import { buildSnapshot, settleSnapshot } from "./src/eval.js";
import { ledgerKeypair, verdictMemo } from "./src/ledger.js";
import { INDEX_HTML, STYLES_CSS, APP_JS } from "./assets.js";
import { SNAPSHOT, RESULTS } from "./data.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function handleHealth() {
  const kp = await ledgerKeypair();
  const balance = kp ? await getDevnetBalance(kp.publicKey).catch(() => null) : null;
  return json({
    ok: true,
    app: "tailguard",
    data_source: dataSource(),
    coingecko_key_configured: Boolean(process.env.COINGECKO_API_KEY),
    ledger_pubkey: kp?.publicKey ?? null,
    ledger_balance_lamports: balance,
    attribution: "Data by Coingecko API",
  });
}

async function handleDiscover() {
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
  return json({
    ok: true,
    scanned_at: new Date().toISOString(),
    data_source: dataSource(),
    attribution: "Data by Coingecko API",
    proposal_usd: 100,
    pools: scored,
  });
}

async function handleEvaluate(url) {
  const mint = (url.searchParams.get("mint") ?? "").trim();
  const usd = Math.min(1000, Math.max(1, Number(url.searchParams.get("usd") ?? 100) || 100));
  const mandate = Math.min(100000, Math.max(usd, Number(url.searchParams.get("mandate") ?? 1000) || 1000));
  const result = await evaluateMint(mint, { proposedUsd: usd, mandateUsd: mandate, record: true });
  return json(result, result.ok ? 200 : 400);
}

async function handleEval(url) {
  const mode = url.searchParams.get("mode") ?? "status";
  if (mode === "snapshot") {
    const snapshot = await buildSnapshot({ record: true });
    return json({ ok: true, snapshot });
  }
  if (mode === "record") {
    if (!SNAPSHOT) return json({ ok: false, error: "no snapshot bundled yet" }, 404);
    const keypair = await ledgerKeypair();
    if (!keypair) return json({ ok: false, error: "ledger keypair not configured" }, 500);
    const { value } = await devnetRpc("getLatestBlockhash", [{ commitment: "confirmed" }]);
    const signatures = {};
    for (const t of SNAPSHOT.tokens) {
      if (t.ledger_signature) continue;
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
      signatures[t.mint] = sent || signature;
    }
    return json({ ok: true, signatures });
  }
  if (mode === "settle") {
    if (!SNAPSHOT) return json({ ok: false, error: "no snapshot bundled yet" }, 404);
    const results = await settleSnapshot(SNAPSHOT);
    return json({ ok: true, results });
  }
  return json({ ok: true, snapshot: SNAPSHOT, results: RESULTS });
}

async function handleFaucet() {
  const kp = await ledgerKeypair();
  if (!kp) return json({ ok: false, error: "ledger keypair not configured" }, 500);
  const before = await getDevnetBalance(kp.publicKey).catch(() => null);
  let airdrop = null;
  if (before === null || before < 500_000_000) {
    airdrop = await requestDevnetAirdrop(kp.publicKey, 1_000_000_000).catch((e) => ({
      error: String(e?.message ?? e).slice(0, 160),
    }));
  }
  const after = await getDevnetBalance(kp.publicKey).catch(() => null);
  return json({ ok: true, pubkey: kp.publicKey, balance_before: before, airdrop, balance_after: after });
}

async function handleTx(url) {
  const sig = (url.searchParams.get("sig") ?? "").trim();
  if (!sig) return json({ ok: false, error: "sig required" }, 400);
  const status = await getSignatureStatus(sig);
  return json({
    ok: true,
    signature: sig,
    landed: Boolean(status),
    confirmation_status: status?.confirmationStatus ?? null,
    err: status?.err ?? null,
    explorer: `https://explorer.solana.com/tx/${sig}?cluster=devnet`,
  });
}

export default {
  async fetch(request, env) {
    // Mirror string bindings into process.env for the shared lib code.
    globalThis.process = globalThis.process ?? {};
    process.env = process.env ?? {};
    for (const [k, v] of Object.entries(env ?? {})) {
      if (typeof v === "string") process.env[k] = v;
    }
    const url = new URL(request.url);
    try {
      switch (url.pathname) {
        case "/":
        case "/index.html":
          return new Response(INDEX_HTML, { headers: { "content-type": "text/html; charset=utf-8" } });
        case "/styles.css":
          return new Response(STYLES_CSS, { headers: { "content-type": "text/css; charset=utf-8" } });
        case "/app.js":
          return new Response(APP_JS, { headers: { "content-type": "text/javascript; charset=utf-8" } });
        case "/api/health":
          return await handleHealth();
        case "/api/discover":
          return await handleDiscover();
        case "/api/evaluate":
          return await handleEvaluate(url);
        case "/api/eval":
          return await handleEval(url);
        case "/api/faucet":
          return await handleFaucet();
        case "/api/tx":
          return await handleTx(url);
        default:
          return json({ ok: false, error: "not found" }, 404);
      }
    } catch (e) {
      return json({ ok: false, error: String(e?.message ?? e).slice(0, 300) }, 502);
    }
  },
};
