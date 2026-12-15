# TailGuard: the Solana trading agent that cannot ape a rug

**On 8 Dec 2026 TailGuard scanned 20 live trending Solana pools from CoinGecko onchain data and refused 6 outright, halved 8 more, and fully allowed only 6. One refusal, SANTAHAT, had 24h volume 100x its pool reserves with mint and freeze authority still active. The model proposes. Deterministic code decides. That is the whole product.**

**Try it in two minutes:** https://tailguard.george-fetch.workers.dev — paste any Solana token mint, get a verdict with the numbers behind it. No wallet, no install. Data by Coingecko API. Or run the proof yourself:

```bash
npm test        # 14 gate + ledger tests
npm run eval    # reproduce the fixture adversary eval offline
```

## The worked example (live scan, 8 Dec 2026)

SANTAHAT (`4it4auVMDWy5Bf4VhvYPhfV4LERvei5sTmyeKm5fj1Ru`): pool reserves $31,915, FDV $176,507, 24h volume about $3.19M, which is 100x reserves.

- wash volume: 100x vs 8x cap — **fail**
- mint authority: still active — **fail, hard block**
- freeze authority: still active — **fail**
- verdict: **BLOCK, $0 allowed**

A hype agent reading the volume and momentum buys that. TailGuard reads the same CoinGecko data and refuses.

## The adversary eval (fixture, labelled as fixture)

The committed eval harness runs a hype agent and TailGuard over the same 20-token fixture set (`fixtures/tokens.json`, reproducible offline, no key):

| Agent | Final value of $1,000 | Refused | Loss prevented |
|---|---|---|---|
| Unguarded hype agent | $259 | 0 of 20 | — |
| TailGuard | $931.50 | 7 of 20 (+7 reduced) | $672.50 |

Honest scope: this table is a fixture simulation of the gate mechanics, not a live forward test. The live evidence is the deployed demo itself: real CoinGecko trending-pool discovery, real verdicts on real mints, and the 8 Dec 2026 scan above (6 BLOCK / 8 ALLOW_REDUCED / 6 ALLOW across 20 pools). A settled live forward test was not completed inside the hackathon window and is not claimed.

## How it works

1. **Discover.** CoinGecko onchain data surfaces trending and new Solana pools: `GET /onchain/networks/solana/trending_pools`, `/new_pools`.
2. **Propose.** The agent reads CoinGecko market and onchain data and proposes trades with sizes. The model only proposes.
3. **Decide.** Deterministic code (`src/risk-gate.js`) scores every proposal against seven named rules. Verdicts: `ALLOW`, `ALLOW_REDUCED` (half size), `BLOCK` ($0). Missing data fails closed. No model output can override a BLOCK.
4. **Record.** Every verdict is written to Solana as a memo transaction (devnet). A refusal is a public signature anyone can look up, not a log line.
5. **Act.** Allowed trades are sized against live Jupiter quotes; the gate's cap is enforced before any swap could be built.

| Rule | Cap / floor | Input (CoinGecko onchain field) |
|---|---|---|
| Liquidity floor | ≥ $25,000 | `reserve_in_usd` |
| Price-impact cap | ≤ 5% | constant-product estimate from reserves |
| Wash-volume cap | ≤ 8x | `volume_usd.h24 / reserve_in_usd` |
| FDV-to-liquidity cap | ≤ 40x | `fdv_usd / reserve_in_usd` |
| Pool-age floor | ≥ 6h | `pool_created_at` |
| Position-share cap | ≤ 10% of mandate | proposal size |
| Mint/freeze authority | mint active = BLOCK, freeze active = half size | Solana RPC `getAccountInfo` (jsonParsed) |

CoinGecko is the mechanism, not a logo: remove the onchain pool data and the gate has nothing to score.

## How CoinGecko API is used

Server-side calls to the CoinGecko API v3 pro host (Analyst plan key in a server environment variable; the key never reaches the browser or this repo):

- `GET /onchain/networks/solana/trending_pools`, `/new_pools` — discovery and eval sampling
- `GET /onchain/networks/solana/tokens/{mint}/pools` — pool set for a pasted mint
- `GET /onchain/networks/solana/pools/{pool}` — fresh reserves before each verdict
- `GET /onchain/networks/solana/tokens/{mint}` — token identity
- `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour` — outcome measurement

If no key is configured, the same code falls back to the public GeckoTerminal API (CoinGecko's onchain data product, same resources) and labels responses with the serving source. Every screen showing the data carries "Data by Coingecko API".

## How Solana is used

- **Decision ledger (devnet):** one memo transaction per verdict from the agent's ledger wallet (`CasgnkzscA3eyBrKvBprnXuhG2QiuRtgMF4HdpDJKaRk`), carrying mint, pool, verdict, allowed size, and failed rules. The memo builder and signer are unit-tested; live recording is pending devnet faucet funding (the RPC faucet is closed) and is not claimed as live.
- **Mint/freeze authority (mainnet reads):** Rule 7 reads the mint account via JSON-RPC. Reads only; no mainnet transaction is ever built or sent.
- **Jupiter quote sizing (mainnet quotes, read-only):** allowed sizes are quoted USDC→token on Jupiter and the quote's price impact is displayed. No swap is executed in this entry.

## Setup

```bash
npm test                 # gate + ledger tests, no network needed
npm run eval             # offline reproduction of the eval table
npm run snapshot         # build a fresh live snapshot (needs network + key)
npm run settle           # settle the snapshot at current prices
```

Copy `.env.example` to `.env` and fill in your own values for live runs:

- `COINGECKO_API_KEY` — CoinGecko Analyst (or any pro) key. Optional: without it the public GeckoTerminal route serves the same onchain data.
- `SOLANA_DEVNET_SECRET` — base58 secret of a devnet-only wallet with faucet SOL, used to sign ledger memos. Optional: without it, verdicts still compute; they just are not recorded.

The hosted demo is a static page plus serverless API routes (`api/`), deployable to any Node host: set the two environment variables and deploy. No build step, no npm dependencies.

## What is real and what is not

| Layer | Status |
|---|---|
| Risk gate | Real. Deterministic code, 14 tests green (`npm test`). |
| CoinGecko data | Real. Live onchain pool/token data, server-side key, provenance labelled per response. |
| Solana ledger | Memo code built and unit-tested (signature + structure verified in `npm test`); hosted ledger wallet `CasgnkzscA3eyBrKvBprnXuhG2QiuRtgMF4HdpDJKaRk` is unfunded because the devnet RPC faucet is closed, so live memo recording is not claimed. No custody, no mainnet funds. |
| Authority checks | Real mainnet RPC reads of mint accounts. |
| Jupiter sizing | Real mainnet quotes, read-only. No swap is built or sent. |
| Trade execution | Not in this entry. The gate's output is a size cap and a verdict; execution wiring is future work and is not claimed. |
| The eval | Fixture adversary simulation, reproducible offline (`npm run eval`). Live evidence is the deployed demo and dated live scans; no settled live forward test is claimed. |

**Known weakness, stated plainly:** the gate scores pool-level signals plus mint/freeze authority. It cannot see holder concentration or bundled-wallet distribution, so a well-funded rug with deep initial liquidity and revoked authorities can pass. Mitigation path: add holder-concentration checks (top-10 holder share via RPC `getTokenLargestAccounts`) as an eighth rule; the gate's rule list is built to extend without changing verdict semantics.

## Cost

One verdict costs 3 CoinGecko calls (token pools, pool detail, token info) plus one Solana RPC read. On the Analyst plan that is a rounding error against 500 calls/minute. The gate itself is free: about 120 lines of arithmetic.

## Built for Long Tail (CoinGecko API × Superteam, AI agents track)

- AI agents track verbs: research (discovery scan), monitor (live pre-scores on trending pools), decide (the gate), act (Jupiter sizing; ledger write coded, pending faucet funding).
- No API keys in the repo or the browser. Server-side only.
- X: @buildingwg

Data by Coingecko API.
