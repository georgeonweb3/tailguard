import { getSignatureStatus } from "../src/solana.js";

export default async function handler(req, res) {
  const sig = String(req.query.sig ?? "").trim();
  if (!sig) return res.status(400).json({ ok: false, error: "sig required" });
  try {
    const status = await getSignatureStatus(sig);
    res.status(200).json({
      ok: true,
      signature: sig,
      landed: Boolean(status),
      confirmation_status: status?.confirmationStatus ?? null,
      err: status?.err ?? null,
      explorer: `https://explorer.solana.com/tx/${sig}?cluster=devnet`,
    });
  } catch (e) {
    res.status(502).json({ ok: false, error: String(e?.message ?? e).slice(0, 300) });
  }
}
