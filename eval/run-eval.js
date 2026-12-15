// Adversary eval harness.
//
//   node eval/run-eval.js            offline reproduction: if a live
//                                    snapshot + settled results exist in
//                                    eval/, re-derive every verdict from
//                                    the snapshot inputs and re-total
//                                    both agents. Otherwise run the
//                                    fixture set (fixtures/tokens.json).
//   node eval/run-eval.js --snapshot build a live T0 snapshot from
//                                    CoinGecko onchain data (needs
//                                    network; on the hosted demo this
//                                    runs via /api/eval?mode=snapshot)
//   node eval/run-eval.js --settle   settle eval/snapshot.json at
//                                    current prices into
//                                    eval/results-live.json
//
// The offline mode exists so judges (and CI) can reproduce the table
// with no API key and no network: the snapshot carries every gate
// input, and this script proves the stored verdicts follow from them.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { scoreToken } from "../src/risk-gate.js";

const MANDATE_USD = 1000;
const POSITION_USD = 100;

function runFixtureAgent(tokens, guarded) {
  let cash = MANDATE_USD;
  let refused = 0;
  const rows = [];
  for (const t of tokens) {
    let size = POSITION_USD;
    let verdict = "BUY";
    if (guarded) {
      const s = scoreToken({
        pool: t.pool,
        token: t.token,
        proposedUsd: POSITION_USD,
        mandateUsd: MANDATE_USD,
      });
      verdict = s.verdict;
      size = s.allowedUsd;
      if (verdict === "BLOCK") refused += 1;
    }
    if (size > cash) size = cash;
    const exitValue = size * t.exit_multiple;
    cash = cash - size + exitValue;
    rows.push({ mint: t.mint, verdict, size, exit_multiple: t.exit_multiple, pnl: exitValue - size });
  }
  return { finalUsd: Math.round(cash * 100) / 100, refused, rows };
}

function reproduceLive() {
  const snapshot = JSON.parse(readFileSync("eval/snapshot.json", "utf8"));
  const results = JSON.parse(readFileSync("eval/results-live.json", "utf8"));

  // 1. Every stored verdict must follow from the snapshot inputs.
  let mismatches = 0;
  for (const t of snapshot.tokens) {
    const s = scoreToken({
      pool: t.pool,
      token: t.token,
      proposedUsd: snapshot.position_usd,
      mandateUsd: snapshot.mandate_usd,
      now: Date.parse(snapshot.generated_at),
    });
    if (s.verdict !== t.verdict || s.allowedUsd !== t.allowed_usd) {
      mismatches += 1;
      console.log(`MISMATCH ${t.symbol}: stored ${t.verdict}/${t.allowed_usd}, recomputed ${s.verdict}/${s.allowedUsd}`);
    }
  }
  console.log(`Verdict reproduction: ${snapshot.tokens.length - mismatches}/${snapshot.tokens.length} match snapshot inputs.`);

  // 2. Re-total both agents from the settled rows.
  const total = (key, flat) => {
    let cash = snapshot.mandate_usd;
    for (const r of results.rows) {
      const size = flat ? snapshot.position_usd : r.allowed_usd;
      const spend = Math.min(size, cash);
      const exit = size > 0 ? (r[key] * spend) / size : 0;
      cash = cash - spend + exit;
    }
    return Math.round(cash * 100) / 100;
  };
  const u = total("unguarded_exit_usd", true);
  const g = total("guarded_exit_usd", false);
  console.log(`Snapshot ${snapshot.generated_at} -> settled ${results.settled_at} (${results.elapsed_hours}h window)`);
  console.log(`Unguarded hype agent: $${u} left of $${snapshot.mandate_usd} (lost $${(snapshot.mandate_usd - u).toFixed(2)})`);
  console.log(`TailGuard: $${g} left, refused ${results.guarded.refused} of ${results.tokens}, halved ${results.guarded.reduced} (prevented $${(g - u).toFixed(2)} of loss)`);
  if (u !== results.unguarded.final_usd || g !== results.guarded.final_usd) {
    console.log("WARNING: re-totalled numbers differ from stored results.");
    process.exitCode = 1;
  }
}

async function main() {
  if (process.argv.includes("--snapshot")) {
    const { buildSnapshot } = await import("../src/eval.js");
    const snapshot = await buildSnapshot({ record: true });
    writeFileSync("eval/snapshot.json", JSON.stringify(snapshot, null, 2));
    console.log(`Snapshot written: ${snapshot.tokens.length} tokens at ${snapshot.generated_at}`);
    return;
  }
  if (process.argv.includes("--settle")) {
    const { settleSnapshot } = await import("../src/eval.js");
    const snapshot = JSON.parse(readFileSync("eval/snapshot.json", "utf8"));
    const results = await settleSnapshot(snapshot);
    writeFileSync("eval/results-live.json", JSON.stringify(results, null, 2));
    console.log(`Settled at ${results.settled_at} (${results.elapsed_hours}h): unguarded $${results.unguarded.final_usd}, TailGuard $${results.guarded.final_usd}, prevented $${results.prevented_usd}`);
    return;
  }
  if (existsSync("eval/snapshot.json") && existsSync("eval/results-live.json")) {
    reproduceLive();
    return;
  }
  const tokens = JSON.parse(readFileSync("fixtures/tokens.json", "utf8"));
  const unguarded = runFixtureAgent(tokens, false);
  const guarded = runFixtureAgent(tokens, true);
  const results = {
    mandate_usd: MANDATE_USD,
    tokens: tokens.length,
    unguarded: { final_usd: unguarded.finalUsd, lost_usd: MANDATE_USD - unguarded.finalUsd },
    guarded: { final_usd: guarded.finalUsd, lost_usd: MANDATE_USD - guarded.finalUsd, refused: guarded.refused },
    prevented_usd: guarded.finalUsd - unguarded.finalUsd,
    rows: guarded.rows,
    generated_at: new Date().toISOString(),
    mode: "fixture",
  };
  writeFileSync("eval/results.json", JSON.stringify(results, null, 2));
  console.log(`[fixture mode] Unguarded hype agent: $${unguarded.finalUsd} left of $${MANDATE_USD} (lost $${(MANDATE_USD - unguarded.finalUsd).toFixed(2)})`);
  console.log(`[fixture mode] TailGuard: $${guarded.finalUsd} left, refused ${guarded.refused} of ${tokens.length} (prevented $${results.prevented_usd.toFixed(2)} of loss)`);
}

main();
