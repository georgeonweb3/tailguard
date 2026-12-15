// Solana layer, dependency-free: JSON-RPC reads, mint-authority checks,
// and devnet memo transactions signed with WebCrypto Ed25519.
//
// Why hand-rolled: the ledger write is a single-signer memo transaction,
// a small fixed wire format. Signing it with WebCrypto keeps the whole
// entry auditable with zero npm dependencies, and the same code runs in
// tests, in the eval harness, and in the hosted demo's API routes
// (Node and Cloudflare Workers both expose crypto.subtle).
//
// Writes go to devnet only. Mainnet is read-only here (mint authority,
// pool state); no mainnet transaction is ever built or sent.

export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

// Built lazily per call: on Workers, env bindings are mirrored into
// process.env inside the fetch handler, after module import, so a
// module-level list would never see HELIUS_API_KEY. Helius goes first
// when the key is configured (public no-key devnet RPCs 403/empty from
// Cloudflare egress); the key is never hardcoded, only read from env.
function devnetRpcs() {
  const rpcs = [];
  const heliusKey = globalThis.process?.env?.HELIUS_API_KEY;
  if (heliusKey) rpcs.push(`https://devnet.helius-rpc.com/?api-key=${heliusKey}`);
  rpcs.push(
    "https://solana-devnet.api.onfinality.io/public",
    "https://api.devnet.solana.com",
    "https://solana-devnet.public.blastapi.io",
  );
  return rpcs;
}
const MAINNET_RPCS = [
  "https://api.mainnet-beta.solana.com",
  "https://solana-rpc.publicnode.com",
];

// ---------- base58 ----------

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58Encode(buf) {
  const bytes = Buffer.from(buf);
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros += 1;
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = "";
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out;
    n /= 58n;
  }
  return "1".repeat(zeros) + out;
}

export function base58Decode(str) {
  let n = 0n;
  for (const ch of str) {
    const i = B58.indexOf(ch);
    if (i < 0) throw new Error(`invalid base58 character: ${ch}`);
    n = n * 58n + BigInt(i);
  }
  let zeros = 0;
  while (zeros < str.length && str[zeros] === "1") zeros += 1;
  const body = n === 0n ? Buffer.alloc(0) : Buffer.from(n.toString(16).padStart(Math.ceil(n.toString(16).length / 2) * 2, "0"), "hex");
  return Buffer.concat([Buffer.alloc(zeros), body]);
}

export function isValidMint(str) {
  if (typeof str !== "string" || str.length < 32 || str.length > 44) return false;
  try {
    return base58Decode(str).length === 32;
  } catch {
    return false;
  }
}

// ---------- Ed25519 keypair (Solana format: 64-byte secret = seed||pubkey) ----------
// Signing uses WebCrypto (globalThis.crypto.subtle), which runs the same
// in Node 19+ and in Cloudflare Workers, so the ledger code is identical
// in tests, on Vercel, and on Workers.

const PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export async function keypairFromSeed(seed32) {
  const der = Buffer.concat([PKCS8_PREFIX, Buffer.from(seed32)]);
  const priv = await crypto.subtle.importKey("pkcs8", der, { name: "Ed25519" }, true, ["sign"]);
  // WebCrypto cannot export spki from a private key; the JWK export
  // carries the public component as x (base64url).
  const jwk = await crypto.subtle.exportKey("jwk", priv);
  const pub = Buffer.from(jwk.x.replaceAll("-", "+").replaceAll("_", "/"), "base64");
  return {
    publicKey: base58Encode(pub),
    publicKeyBytes: Buffer.from(pub),
    secretKey: Buffer.concat([Buffer.from(seed32), Buffer.from(pub)]),
    sign: async (msg) => Buffer.from(await crypto.subtle.sign("Ed25519", priv, msg)),
  };
}

export async function generateKeypair() {
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  return keypairFromSeed(der.subarray(der.length - 32));
}

export async function keypairFromSecret(secret64) {
  return keypairFromSeed(Buffer.from(secret64).subarray(0, 32));
}

export async function verifySignature(pubkeyBytes, msg, sig) {
  const spki = Buffer.concat([SPKI_PREFIX, Buffer.from(pubkeyBytes)]);
  const pub = await crypto.subtle.importKey("spki", spki, { name: "Ed25519" }, false, ["verify"]);
  return crypto.subtle.verify("Ed25519", pub, sig, msg);
}

// ---------- JSON-RPC ----------

async function rpcCall(urls, method, params) {
  let lastErr;
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      const json = await res.json();
      if (json.error) throw new Error(`RPC ${method}: ${JSON.stringify(json.error).slice(0, 200)}`);
      return json.result;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr ?? new Error(`RPC ${method} failed on all endpoints`);
}

export const devnetRpc = (method, params) => rpcCall(devnetRpcs(), method, params);
export const mainnetRpc = (method, params) => rpcCall(MAINNET_RPCS, method, params);

// Mint/freeze authority from the mint account (mainnet read).
// Returns "revoked" | "active" | "unknown" for each.
export async function getMintAuthorities(mint) {
  try {
    const res = await mainnetRpc("getAccountInfo", [mint, { encoding: "jsonParsed" }]);
    const info = res?.value?.data?.parsed?.info;
    if (!info) return { mint_authority: "unknown", freeze_authority: "unknown" };
    return {
      mint_authority: info.mintAuthority ? "active" : "revoked",
      freeze_authority: info.freezeAuthority ? "active" : "revoked",
      decimals: info.decimals ?? null,
      supply: info.supply ?? null,
    };
  } catch {
    return { mint_authority: "unknown", freeze_authority: "unknown" };
  }
}

// ---------- memo transaction (legacy format, single signer) ----------

function compactU16(n) {
  const out = [];
  let v = n;
  for (;;) {
    const b = v & 0x7f;
    v >>= 7;
    if (v === 0) {
      out.push(b);
      break;
    }
    out.push(b | 0x80);
  }
  return Buffer.from(out);
}

export async function buildMemoTx({ keypair, memo, recentBlockhash }) {
  const payer = keypair.publicKeyBytes;
  const memoProgram = base58Decode(MEMO_PROGRAM_ID);
  const blockhash = base58Decode(recentBlockhash);
  const memoBytes = Buffer.from(memo, "utf8");

  const header = Buffer.from([1, 0, 1]); // 1 signer, 0 readonly signed, 1 readonly unsigned
  const accountKeys = Buffer.concat([compactU16(2), payer, memoProgram]);
  const instruction = Buffer.concat([
    Buffer.from([1]), // programIdIndex
    compactU16(0), // no accounts
    compactU16(memoBytes.length),
    memoBytes,
  ]);
  const message = Buffer.concat([
    header,
    accountKeys,
    blockhash,
    compactU16(1),
    instruction,
  ]);
  const signature = await keypair.sign(message);
  const tx = Buffer.concat([compactU16(1), signature, message]);
  return { tx, message, signature: base58Encode(signature) };
}

export async function sendMemoVerdict({ keypair, memo }) {
  const { value } = await devnetRpc("getLatestBlockhash", [{ commitment: "confirmed" }]);
  const { tx, signature } = await buildMemoTx({
    keypair,
    memo,
    recentBlockhash: value.blockhash,
  });
  const sent = await devnetRpc("sendTransaction", [
    tx.toString("base64"),
    { encoding: "base64", preflightCommitment: "confirmed" },
  ]);
  return { signature: sent || signature, explorer: `https://explorer.solana.com/tx/${sent || signature}?cluster=devnet` };
}

export async function getSignatureStatus(signature) {
  const res = await devnetRpc("getSignatureStatuses", [[signature], { searchTransactionHistory: true }]);
  return res?.value?.[0] ?? null;
}

export async function requestDevnetAirdrop(pubkey, lamports = 1_000_000_000) {
  return devnetRpc("requestAirdrop", [pubkey, lamports]);
}

export async function getDevnetBalance(pubkey) {
  const res = await devnetRpc("getBalance", [pubkey]);
  return res?.value ?? 0;
}
