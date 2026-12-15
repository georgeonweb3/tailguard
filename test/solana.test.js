import { test } from "node:test";
import assert from "node:assert/strict";
import {
  base58Encode,
  base58Decode,
  isValidMint,
  generateKeypair,
  keypairFromSecret,
  verifySignature,
  buildMemoTx,
  MEMO_PROGRAM_ID,
} from "../src/solana.js";

test("base58 round-trips and matches known vectors", () => {
  assert.equal(base58Encode(Buffer.from([0, 0, 1])), "112");
  assert.equal(base58Encode(Buffer.alloc(32)), "11111111111111111111111111111111");
  const msg = Buffer.from("tailguard");
  assert.deepEqual(base58Decode(base58Encode(msg)), msg);
  assert.equal(base58Decode(MEMO_PROGRAM_ID).length, 32);
});

test("mint validation accepts real mints, rejects junk", () => {
  assert.ok(isValidMint("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"));
  assert.ok(!isValidMint("not-a-mint"));
  assert.ok(!isValidMint(""));
  assert.ok(!isValidMint(null));
});

test("keypair generation and secret round-trip agree", async () => {
  const kp = await generateKeypair();
  const kp2 = await keypairFromSecret(kp.secretKey);
  assert.equal(kp2.publicKey, kp.publicKey);
  assert.equal(kp.secretKey.length, 64);
});

test("memo tx: signature verifies over the message, structure parses", async () => {
  const kp = await generateKeypair();
  const blockhash = base58Encode(Buffer.alloc(32, 7));
  const { tx, message, signature } = await buildMemoTx({
    keypair: kp,
    memo: JSON.stringify({ app: "tailguard", verdict: "BLOCK" }),
    recentBlockhash: blockhash,
  });
  // signature count prefix + 64-byte signature + message
  assert.equal(tx[0], 1);
  assert.equal(tx.length, 1 + 64 + message.length);
  const sig = tx.subarray(1, 65);
  assert.equal(base58Encode(sig), signature);
  assert.ok(await verifySignature(kp.publicKeyBytes, message, sig));
  // header: 1 signer, 0 readonly signed, 1 readonly unsigned
  assert.deepEqual([...message.subarray(0, 3)], [1, 0, 1]);
  // account keys: payer first, memo program second
  assert.deepEqual(message.subarray(4, 36), kp.publicKeyBytes);
  assert.deepEqual(message.subarray(36, 68), base58Decode(MEMO_PROGRAM_ID));
  // instruction targets program index 1 with the memo bytes at the tail
  assert.ok(message.includes(Buffer.from('"verdict":"BLOCK"')));
});
