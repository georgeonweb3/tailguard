// Solana decision ledger. Every verdict (ALLOW, ALLOW_REDUCED, BLOCK)
// is written as a memo transaction on Solana devnet, so a refusal is a
// public record with a signature anyone can look up, not a log line the
// operator can edit. The memo carries the verdict, the failed rules and
// the pool address. No funds move; the ledger is evidence, not custody.
//
// Devnet only. Mainnet ledger writes would need George's explicit go
// plus a funded wallet; the demo does not depend on it.

import { keypairFromSecret, base58Decode, sendMemoVerdict } from "./solana.js";

export function verdictMemo({ mint, poolAddress, verdict, allowedUsd, failed }) {
  return JSON.stringify({
    app: "tailguard",
    v: 1,
    mint,
    pool: poolAddress,
    verdict,
    allowed_usd: allowedUsd,
    failed_rules: failed,
    data: "Data by Coingecko API",
  });
}

export async function ledgerKeypair() {
  const secret = process.env.SOLANA_DEVNET_SECRET;
  if (!secret) return null;
  const bytes = secret.trim().startsWith("[")
    ? Buffer.from(JSON.parse(secret))
    : base58Decode(secret.trim());
  return keypairFromSecret(bytes);
}

export async function recordVerdict({ mint, poolAddress, verdict, allowedUsd, failed }) {
  const keypair = await ledgerKeypair();
  if (!keypair) return { recorded: false, reason: "SOLANA_DEVNET_SECRET not configured" };
  const memo = verdictMemo({ mint, poolAddress, verdict, allowedUsd, failed });
  const { signature, explorer } = await sendMemoVerdict({ keypair, memo });
  return { recorded: true, signature, explorer, memo };
}
