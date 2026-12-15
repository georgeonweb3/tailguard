import { dataSource } from "../src/coingecko.js";
import { ledgerKeypair } from "../src/ledger.js";
import { getDevnetBalance } from "../src/solana.js";

export default async function handler(req, res) {
  const kp = await ledgerKeypair();
  let balance = null;
  if (kp) {
    balance = await getDevnetBalance(kp.publicKey).catch(() => null);
  }
  res.status(200).json({
    ok: true,
    app: "tailguard",
    data_source: dataSource(),
    coingecko_key_configured: Boolean(process.env.COINGECKO_API_KEY),
    ledger_pubkey: kp?.publicKey ?? null,
    ledger_balance_lamports: balance,
    attribution: "Data by Coingecko API",
  });
}
