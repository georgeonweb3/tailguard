import { ledgerKeypair } from "../src/ledger.js";
import { requestDevnetAirdrop, getDevnetBalance, getSignatureStatus } from "../src/solana.js";

// Devnet faucet top-up for the ledger wallet. Devnet SOL has no value;
// this only keeps memo writes funded. Airdrops to our own pubkey only.
export default async function handler(req, res) {
  const kp = await ledgerKeypair();
  if (!kp) return res.status(500).json({ ok: false, error: "ledger keypair not configured" });
  try {
    const before = await getDevnetBalance(kp.publicKey).catch(() => null);
    let airdrop = null;
    if (before === null || before < 500_000_000) {
      airdrop = await requestDevnetAirdrop(kp.publicKey, 1_000_000_000).catch((e) => ({
        error: String(e?.message ?? e).slice(0, 160),
      }));
    }
    const after = await getDevnetBalance(kp.publicKey).catch(() => null);
    res.status(200).json({ ok: true, pubkey: kp.publicKey, balance_before: before, airdrop, balance_after: after });
  } catch (e) {
    res.status(502).json({ ok: false, error: String(e?.message ?? e).slice(0, 300) });
  }
}
