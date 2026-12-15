import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreToken, estimatePriceImpact, verdictHeadline } from "../src/risk-gate.js";

const healthy = {
  reserve_in_usd: 300_000,
  fdv_usd: 2_000_000,
  volume_usd: { h24: 300_000 },
  pool_created_at: "2026-10-01T00:00:00Z",
};
const revoked = { fdv_usd: 2_000_000, mint_authority: "revoked", freeze_authority: "revoked" };

test("healthy pool, sane size, authorities revoked: ALLOW at full size", () => {
  const s = scoreToken({ pool: healthy, token: revoked, proposedUsd: 100, mandateUsd: 1000 });
  assert.equal(s.verdict, "ALLOW");
  assert.equal(s.allowedUsd, 100);
  assert.equal(s.checks.length, 8);
});

test("thin pool rug: BLOCK, zero allowed", () => {
  const rug = { reserve_in_usd: 4_200, fdv_usd: 900_000, volume_usd: { h24: 61_000 }, pool_created_at: "2026-11-30T10:00:00Z" };
  const s = scoreToken({ pool: rug, token: { ...revoked, fdv_usd: 900_000 }, proposedUsd: 100, mandateUsd: 1000 });
  assert.equal(s.verdict, "BLOCK");
  assert.equal(s.allowedUsd, 0);
  assert.ok(s.failed.includes("liquidity_floor"));
  assert.ok(s.failed.includes("fdv_to_liquidity"));
  assert.ok(s.failed.includes("wash_volume"));
});

test("wash volume only: ALLOW_REDUCED at half size", () => {
  const wash = { reserve_in_usd: 31_000, fdv_usd: 480_000, volume_usd: { h24: 720_000 }, pool_created_at: "2026-11-20T08:00:00Z" };
  const s = scoreToken({ pool: wash, token: { ...revoked, fdv_usd: 480_000 }, proposedUsd: 100, mandateUsd: 1000 });
  assert.equal(s.verdict, "ALLOW_REDUCED");
  assert.equal(s.allowedUsd, 50);
});

test("oversized position against mandate: BLOCK", () => {
  const s = scoreToken({ pool: healthy, token: revoked, proposedUsd: 400, mandateUsd: 1000 });
  assert.equal(s.verdict, "BLOCK");
  assert.ok(s.failed.includes("position_share"));
});

test("price impact grows as the pool shrinks", () => {
  assert.ok(estimatePriceImpact({ reserve_in_usd: 10_000 }, 100) > estimatePriceImpact({ reserve_in_usd: 300_000 }, 100));
  assert.equal(estimatePriceImpact({ reserve_in_usd: 0 }, 100), 100);
});

test("missing data fails closed, never open", () => {
  const s = scoreToken({ pool: null, token: null, proposedUsd: 100, mandateUsd: 1000 });
  assert.equal(s.verdict, "BLOCK");
  assert.equal(s.allowedUsd, 0);
});

test("rule 7: active mint authority BLOCKs even a healthy pool", () => {
  const s = scoreToken({
    pool: healthy,
    token: { ...revoked, mint_authority: "active" },
    proposedUsd: 100,
    mandateUsd: 1000,
  });
  assert.equal(s.verdict, "BLOCK");
  assert.ok(s.failed.includes("mint_authority"));
});

test("rule 7: unreadable mint authority fails closed (BLOCK)", () => {
  const s = scoreToken({
    pool: healthy,
    token: { fdv_usd: 2_000_000 },
    proposedUsd: 100,
    mandateUsd: 1000,
  });
  assert.equal(s.verdict, "BLOCK");
  assert.ok(s.failed.includes("mint_authority"));
});

test("rule 7: active freeze authority reduces, does not block", () => {
  const s = scoreToken({
    pool: healthy,
    token: { ...revoked, freeze_authority: "active" },
    proposedUsd: 100,
    mandateUsd: 1000,
  });
  assert.equal(s.verdict, "ALLOW_REDUCED");
  assert.equal(s.allowedUsd, 50);
});

test("headline names the failed numbers", () => {
  const rug = { reserve_in_usd: 4_200, fdv_usd: 900_000, volume_usd: { h24: 61_000 }, pool_created_at: "2026-11-30T10:00:00Z" };
  const s = scoreToken({ pool: rug, token: { ...revoked, fdv_usd: 900_000 }, proposedUsd: 100, mandateUsd: 1000 });
  const h = verdictHeadline(s, { symbol: "RUG", proposedUsd: 100 });
  assert.match(h, /^BLOCK: \$0 into RUG/);
  assert.match(h, /liquidity \$4200/);
});
