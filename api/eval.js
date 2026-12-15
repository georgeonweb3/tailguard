import { readFile } from "node:fs/promises";
import { buildSnapshot, settleSnapshot } from "../src/eval.js";
import { verdictMemo, ledgerKeypair } from "../src/ledger.js";
import { devnetRpc, buildMemoTx } from "../src/solana.js";

// Eval control:
//   ?mode=snapshot  build the T0 snapshot (20 tokens, verdicts, memos)
//   ?mode=record    write devnet memos for the bundled snapshot's
//                   verdicts (used when the snapshot predates the
//                   ledger key being configured)
//   ?mode=settle    settle the bundled snapshot at current prices
//   ?mode=status    bundled snapshot + latest settled results, if any
//
// The snapshot and results JSON are committed to the repo under eval/
// and mirrored to public/ at deploy time, so the numbers the demo
// shows are the same files a judge can inspect in the repo.
async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  const mode = String(req.query.mode ?? "status");
  try {
    if (mode === "snapshot") {
      const snapshot = await buildSnapshot({ record: true });
      return res.status(200).json({ ok: true, snapshot });
    }
    if (mode === "record") {
      const snapshot =
        (await readJson(new URL("../eval/snapshot.json", import.meta.url))) ??
        (await readJson(new URL("../public/eval-snapshot.json", import.meta.url)));
      if (!snapshot) return res.status(404).json({ ok: false, error: "no snapshot bundled yet" });
      const keypair = await ledgerKeypair();
      if (!keypair) return res.status(500).json({ ok: false, error: "ledger keypair not configured" });
      const { value } = await devnetRpc("getLatestBlockhash", [{ commitment: "confirmed" }]);
      const signatures = {};
      for (const t of snapshot.tokens) {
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
      return res.status(200).json({ ok: true, signatures });
    }
    if (mode === "settle") {
      const snapshot =
        (await readJson(new URL("../eval/snapshot.json", import.meta.url))) ??
        (await readJson(new URL("../public/eval-snapshot.json", import.meta.url)));
      if (!snapshot) return res.status(404).json({ ok: false, error: "no snapshot bundled yet" });
      const results = await settleSnapshot(snapshot);
      return res.status(200).json({ ok: true, results });
    }
    const snapshot =
      (await readJson(new URL("../eval/snapshot.json", import.meta.url))) ??
      (await readJson(new URL("../public/eval-snapshot.json", import.meta.url)));
    const results =
      (await readJson(new URL("../eval/results-live.json", import.meta.url))) ??
      (await readJson(new URL("../public/eval-results.json", import.meta.url)));
    return res.status(200).json({ ok: true, snapshot, results });
  } catch (e) {
    return res.status(502).json({ ok: false, error: String(e?.message ?? e).slice(0, 300) });
  }
}
