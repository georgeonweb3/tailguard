# Superteam Earn submission — TailGuard (Long Tail, AI agents track) — FINAL Dec 15, 2026

Listing: https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data/
Close: Dec 15, 2026 23:59 UTC (Dec 16 00:59 WAT)
Sign-in: saved login exists for superteam.fun (credentials.list verified Dec 15) — saved-login form FIRST, Google only as fallback, do NOT surface a secure-entry card; if saved login is rejected, stop and report exactly what the site showed. Emailed codes via protected Gmail code flow (Muse fetches; never ask George for a code). Phone 2-Step: report exact prompt/number for George's tap.

Fill ONLY these two slots at submit time: [REPO URL] after repo creation+push, [VIDEO URL] after video upload. Everything else is paste-ready and honest.

## Project name
TailGuard

## One-liner
The Solana trading agent that cannot ape a rug: CoinGecko onchain data in, a deterministic risk gate decides, every refusal is a number, not a vibe.

## Description (paste)
On 8 Dec 2026 TailGuard scanned 20 live trending Solana pools from CoinGecko onchain data and refused 6 outright, halved 8 more, and fully allowed only 6. One refusal, SANTAHAT, had 24h volume 100x its pool reserves ($3.19M volume on $31,915 reserves) with mint and freeze authority still active. A hype agent buys that. TailGuard reads the same data and says BLOCK, $0.

TailGuard is an AI trading agent for Solana's long tail with a hard rule: the model proposes, deterministic code decides. It discovers trending and new Solana pools from CoinGecko onchain data, proposes trades, and scores every proposal against seven named rules computed from live pool data: liquidity floor ($25,000), price-impact cap (5%), wash-volume cap (8x), FDV-to-liquidity cap (40x), pool-age floor (6h), position-share cap (10% of mandate), and mint/freeze authority read from the mint account via Solana RPC. Verdicts are ALLOW, ALLOW_REDUCED (half size), or BLOCK ($0). Missing data fails closed. No model output can override a BLOCK.

Proof, labelled honestly: the repo's adversary eval (`npm run eval`, offline, no key) runs a hype agent and TailGuard over the same 20-token fixture set. Unguarded: $259 left of $1,000. TailGuard: $931.50 left, 7 refused, 7 halved, $672.50 of loss prevented. That table is a fixture simulation of the gate mechanics. The live evidence is the deployed demo: real CoinGecko discovery, real verdicts on real mints, 14/14 tests green (`npm test`). A settled live forward test was not completed in the window and is not claimed.

Try it: https://tailguard.george-fetch.workers.dev — paste any Solana mint, get a verdict with the numbers behind it in under two minutes. No wallet, no install. Data by Coingecko API.

Known weakness, stated plainly: the gate scores pool-level signals plus mint/freeze authority; it cannot see holder concentration, so a well-funded rug with deep initial liquidity and revoked authorities can pass. Next rule planned: top-10 holder share via getTokenLargestAccounts.

Built fresh from 2 Dec 2026 for Long Tail.

## How CoinGecko API is used (paste)
CoinGecko onchain data is the gate's only market input; remove it and the gate has nothing to score. Server-side calls to the CoinGecko API v3 pro host (Analyst key in a server env var, never in the browser or repo):
- GET /onchain/networks/solana/trending_pools and /new_pools — discovery: the candidate set the agent scans.
- GET /onchain/networks/solana/tokens/{mint}/pools — every pool for a pasted mint; the gate judges the deepest.
- GET /onchain/networks/solana/pools/{pool} — fresh reserves before each verdict.
- GET /onchain/networks/solana/tokens/{mint} — token identity.
- GET /onchain/networks/solana/pools/{pool}/ohlcv/hour — outcome measurement.
The six pool rules are computed from reserve_in_usd, fdv_usd, volume_usd.h24 and pool_created_at. Every screen showing the data carries "Data by Coingecko API". Without a key the same code falls back to the public GeckoTerminal API and labels the serving source per response.

## How Solana is used (paste)
- Mint/freeze authority (mainnet reads): Rule 7 reads the mint account via Solana JSON-RPC getAccountInfo (jsonParsed). Active mint authority = BLOCK; active freeze authority = half size. Reads only; no mainnet transaction is built or sent.
- Decision ledger (devnet): verdicts are written as memo transactions from the agent ledger wallet CasgnkzscA3eyBrKvBprnXuhG2QiuRtgMF4HdpDJKaRk, carrying mint, pool, verdict, allowed size and failed rules. The memo builder/signer is unit-tested; live recording is pending devnet faucet funding (the RPC faucet is closed) and is not claimed as live.
- Jupiter quote sizing (mainnet quotes, read-only): allowed trades are sized against live Jupiter USDC-to-token quotes and price impact is shown next to the gate estimate. No swap is built or sent; execution is deliberately out of scope.

## Links
- Live demo: https://tailguard.george-fetch.workers.dev
- GitHub repo: [REPO URL]
- Demo video: [VIDEO URL]
- Team X: @buildingwg

## Track
AI agents
