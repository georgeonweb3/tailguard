import { evaluateMint } from "../src/evaluate.js";

export default async function handler(req, res) {
  const mint = String(req.query.mint ?? "").trim();
  const usd = Math.min(1000, Math.max(1, Number(req.query.usd ?? 100) || 100));
  const mandate = Math.min(100000, Math.max(usd, Number(req.query.mandate ?? 1000) || 1000));
  try {
    const result = await evaluateMint(mint, { proposedUsd: usd, mandateUsd: mandate, record: true });
    res.status(result.ok ? 200 : 400).json(result);
  } catch (e) {
    res.status(502).json({ ok: false, error: String(e?.message ?? e).slice(0, 300) });
  }
}
