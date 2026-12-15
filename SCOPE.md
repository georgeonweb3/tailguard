# Long Tail (CoinGecko API × Superteam) — winner-first scope

Scoped 2026-12-02. George: "enter them all" (Dec 2 10:31 WAT). Registration handled separately in the browser. This file is the Step 0 record per ~/workspace/submission-standard.md: no build without the thesis, the winners comparison, and the memorable moment.

## 1. The brief (verified Dec 2)

Sources: Superteam Earn listing (fetched Dec 2 09:27 UTC), Solana Compass coverage (crawled Dec 2 09:36 UTC), solanahub summary of the page data + forms.

- **Window:** build Dec 1–15, submissions close **Dec 15 23:59 UTC**, results Dec 22 12:00 UTC.
- **Prizes:** $25,000 USDC + one-year CoinGecko API plans valued at $84,240. 20 winners, 5 per track. Each track carries $27,310 in combined value, i.e. **$6,250 USDC cash per track** shared by 5 winners (per-place split not published in sources read; confirm on the listing FAQ in the live browser).
- **Tracks:** (1) Analytics, data and media — dashboards, research, publishing tools. (2) **AI agents** — agents that research, monitor, decide and act on live CoinGecko data. (3) Consumer apps — apps, wallets, widgets, payment flows. (4) Trading and financial markets — bots, backtesters, position-sizing tools.
- **Submission (Superteam Earn):** public GitHub repo, demo video ≤ 3 minutes, project name, the role of the CoinGecko API, how the project uses Solana, team X handles.
- **Rules that bite:** working product that uses Solana; "Data by Coingecko API" on every screen showing the data; a leaked API key disqualifies; a Builder Kit recipe with a new skin "will not be considered for prizes" (recipes lean on tokenized-stock screeners — avoid that shape entirely).
- **API access:** every registered builder gets the Analyst plan free to Dec 31 (normally $129/mo), REST + WebSocket, no webhooks; 20% off plans for participants. CoinGecko also ships an MCP server + agent skill in the Builder Kit, and an x402 pay-per-use path at $0.01 USDC/request (Base and Solana, no key).
- **Judging:** no weighted rubric published in sources read. Bobby Ong (CoinGecko co-founder) framed it as "Surprise us with what you can build." Treat as panel-judged on working product + genuine CoinGecko depth + Solana use. FAQ fine print (eligibility, multiple-track entries, prior work) sits behind JS on the listing and **must be read in the live browser before the build commits** — Blocker B2 below.
- **Eligibility:** open globally per coverage; no Nigeria exclusion found. Superteam payouts are USDC to the Earn wallet (KYC/payment form may apply at payout).

## 2. CoinGecko API: what we already have

- Connector `custom.coingecko` exists and was verified live Dec 1: grant from Brian Lee at CoinGecko for this hackathon, plan "Other", **500 requests/minute, 500,000 monthly credits, access to Dec 31, 2026**. Helper: `~/workspace/custom-connectors/custom.coingecko/bin/coingecko.py` (ping, key-usage, price, trending, markets, generic `get`).
- **Reachability retest Dec 2 (this scope): FAILED from the VM shell.** Python helper and curl both timed out (proxy tunnel timeout, HTTP 000) on ping/price/markets. The key is not the problem; VM egress to CoinGecko hosts is. This is Blocker B1: the demo must call CoinGecko from its deployed host (server-side), and the live eval must run from a host that can reach pro-api.coingecko.com. Fallbacks if egress stays blocked: keyless public tier from the deployed host (10–30 calls/min shared), x402 $0.01/request paid in USDC on Solana (agent-native, no key), or a scheduled retest of the VM route (egress faults on this VM have recovered before).
- Endpoints in scope for the build (pro host, `/api/v3`): `/onchain/networks/solana/trending_pools`, `/onchain/networks/solana/new_pools`, `/onchain/networks/solana/tokens/{mint}/pools`, `/onchain/networks/solana/pools/{pool}`, `/onchain/networks/solana/pools/{pool}/ohlcv/hour`, `/simple/token_price/solana`, `/coins/markets`. Onchain (GeckoTerminal) data is the differentiator: most entrants will use `/simple/price` and `/coins/markets` only.

## 3. Winner study (Step 0, item 2)

No prior Long Tail edition exists. Closest comparable sets:

- **Superteam/Colosseum Solana winners** (Superteam hackathon hub): TapeDrive ($50k, storage), Ore ($50k grand prize, novel PoW mining), Reflect ($50k grand prize, hedge-backed stablecoin FX). The pattern: a real mechanism with a number attached, shipped as a working product, not a dashboard skin. SuperteamNG's 2025 record (22 global hackathon wins; products like Ribh Finance $10.5M volume, Verxio 100+ installs in 24h) says Nigerian builders win Solana panels with working products and traction-shaped proof.
- **Winners library (~/workspace/winners-library/PLAYBOOK.md), patterns that transfer here:** Pattern 1 adversary demo with a quoted attacker number (5/5 sets); Pattern 2 one checkable number; Pattern 3 worked example above the fold; Pattern 5 sponsor tech as mechanism (CoinGecko onchain data must be load-bearing); Pattern 6 two-minute stranger test; Pattern 7 deterministic code owns the safety decision; Pattern 10 one provable loop.
- **What the field will build:** price dashboards, Telegram alert bots, tokenized-stock screeners (the printed recipes — explicitly ineligible if reskinned), LLM chatbots over `/simple/price`. The AI agents track will fill with "agent that researches tokens and tweets/buys." Almost none will show what their agent loses when it is wrong.
- **Same-angle risk:** another team may build a "safe trading agent." Homeward-vs-Clearsheet rule applies: same angle wins on deeper eval. Our eval (20 tokens, unguarded twin, dated, reproducible offline) is the depth. Name the comparator in the README: the unguarded hype agent is the named baseline, with its loss quoted.

## 4. Win thesis (Step 0, item 1)

**TailGuard is the only AI-agent entry that shows what its unguarded twin lost — $741 of a $1,000 mandate across 20 long-tail Solana tokens — and the deterministic refusal that prevented $708.50 of it, written to Solana where anyone can check it.**

(Fixture-mode numbers from the scaffold eval run Dec 2; the live CoinGecko run replaces them with dated real-token numbers before submission. The thesis survives any honest live number as long as the gap is large, which long-tail base rates guarantee.)

**Favorite test:** a judge picking a winner from the strongest plausible AI-agents field picks TailGuard because it is the only agent whose pitch is a refusal with a number — the adversary table ($741 lost unguarded vs $32.50 lost guarded, 6 of 20 refused) — instead of a feature list. Passes, conditional on the live eval landing.

**Memorable moment (Step 0, item 3):** the agent tries to ape a $4,200-liquidity pool at 214x FDV/liquidity; the gate BLOCKS it on screen with the three failed numbers, and the refusal lands as a Solana transaction. Video opens on that refusal.

## 5. Build pick: TailGuard (AI agents track; Trading track secondary if FAQ allows)

One loop: **discover → propose → deterministic gate decides → verdict written to Solana → allowed trades sized via Jupiter quotes.**

- **Discover:** CoinGecko onchain trending/new Solana pools.
- **Propose:** the agent reads CoinGecko market + onchain data and proposes buys with sizes. Model proposes only.
- **Gate:** six named deterministic rules over pool data (liquidity floor $25k, price-impact cap 5%, wash-volume cap 8x, FDV/liquidity cap 40x, pool-age floor 6h, position-share cap 10%). Verdicts ALLOW / ALLOW_REDUCED / BLOCK. Missing data fails closed. Rule 7 (mint/freeze authority via Solana RPC) closes the stated weakness.
- **Ledger:** every verdict as a Solana devnet memo tx. Refusals are public records (Pattern 7).
- **Demo:** hosted page — paste a mint, see the verdict and the numbers in under two minutes, no wallet. "Data by Coingecko API" on screen. Server-side API proxy; key never in the browser.
- **Proof:** adversary eval harness (`eval/run-eval.js`): hype agent vs TailGuard, same 20 tokens, same $1,000. Offline fixture mode reproduces the table with no key; `--live` regenerates from CoinGecko OHLCV.
- **Why George wins this lane:** the guard pattern is his proven asset (Aegis, tgp-guard, Bankr pre-trade gate with its $990-vs-$160 adversary eval, CapMarkets 15/15 refusals). This is that asset rebuilt natively on CoinGecko onchain data + Solana, tailored per gate 6, not a recycled Aegis pitch: the data source, the chain, and the eval are all new.
- **Explicitly not building:** tokenized-stock screener (recipe), price dashboard (crowded, no adversary number), mainnet auto-trading (needs George's go and real money; devnet ledger + Jupiter quotes carry the demo).

## 6. Blockers first (gate 2)

- **B1 — CoinGecko egress from the VM is down (verified Dec 2, timeouts on all calls).** The key itself is verified (Dec 1: 500/min, 500k credits). Plan: run all live calls from the deployed demo host; retest the VM route daily; x402 $0.01/req on Solana is the keyless fallback and is itself a nice agent-native story. Kill criterion: if no route reaches CoinGecko by Dec 6, ship the fixture-mode eval + keyless-tier demo and say so in the real-vs-simulated table.
- **B2 — FAQ fine print unread (JS-blocked).** Must confirm in the live browser: multiple-track entry allowed? prior-work rules (Bankr gate code reuse — build fresh, cite lineage only)? per-place cash split? Registration is handled separately; fold the FAQ read into that browser session. Needed before Dec 4.
- **B3 — Solana devnet payer.** Needs a devnet keypair + faucet SOL for memo txs. George's Phantom wallets are authorised for Solana work under the standing guardrails; a fresh devnet-only keypair in a chmod-600 file is cleaner. No mainnet spend without George's explicit go.
- **B4 — Analyst plan claim.** The tally.so claim form is the access route for registered builders; our connector key (Brian Lee grant) already works per Dec 1 verification. Confirm they are the same grant or claim the Analyst plan during registration so the demo host has its own key.
- **B5 — Attribution + key hygiene.** "Data by Coingecko API" on every data screen; server-side proxy only; leaked key = disqualified. Enforced in the scaffold layout.
- **B6 — Calendar collision.** CapMarkets submits Dec 5, Celo Dec 6-7, Aevum Dec 11, Deck the Pixels Dec 7. Long Tail's heavy build sits Dec 5-11; the eval harness (the proof) is front-loaded to Dec 5-7 so a slip costs polish, not the number.

## 7. Plan to Dec 15

| Dates | Work | Exit criterion |
|---|---|---|
| Dec 2-3 | Blockers: FAQ read (browser, with registration), CoinGecko route retest + deployed-host smoke test, devnet keypair + faucet | B1 route proven from deploy host; B2 answered in writing |
| Dec 3-5 | Data layer live: trending/new pools → pool detail → normalised gate inputs; Rule 7 (mint/freeze authority) | `eval:live` pulls a real 20-token set |
| Dec 5-7 | **Adversary eval, live run.** 20 long-tail tokens, 7-day OHLCV window, hype agent vs gate | Dated results.json with the headline number; README table updated |
| Dec 7-9 | Agent loop + devnet ledger wiring (memo send), Jupiter quote sizing | One BLOCK verdict visible on Solana Explorer from the demo path |
| Dec 9-11 | Demo UI: paste-mint verdict page, hosted deploy, two-minute path, attribution | Stranger test: mint → refusal moment < 2 min, no wallet |
| Dec 11-13 | Video ≤3 min (opens on the refusal), README final (hook, worked example, eval table, real-vs-simulated, criterion rows), humanizer + unslop pass recorded | Gate 1-14 checklist all green |
| Dec 13-14 | Submit on Superteam Earn with buffer; verify submission state live | Submitted Dec 14, one day early |
| Dec 15 23:59 UTC | Hard close | — |

## 8. Submission checklist (gates 1-14)

- [ ] Public GitHub repo (description set, README opens with hook + eval number + demo link)
- [ ] Live demo URL, two-minute stranger test passed, "Data by Coingecko API" on data screens
- [ ] Demo video ≤ 3 min, opens on the refusal, adversary number on screen
- [ ] Superteam Earn fields: project name, CoinGecko API role, Solana use, X handles (@georgebuilding2)
- [ ] Eval table dated, token list named, reproducible offline (`npm run eval`)
- [ ] Real-vs-simulated table + one named weakness with mitigation (Rule 7)
- [ ] Criterion rows: AI agents track (research/monitor/decide/act — map each verb to a feature); Trading track row if multi-track allowed
- [ ] No keys in repo or client bundle (grep before submit)
- [ ] Humanizer + unslop pass on README + submission text, recorded with date + file
- [ ] Submission verified live on Superteam Earn before Dec 15 23:59 UTC (target Dec 14)

## 9. Honest odds

20 winners across 4 tracks softens the field: top-5 in the AI agents track is a realistic target, not a coin flip against one grand prize. The track will be crowded (agents are the fashionable lane and CoinGecko shipped an MCP server + skill to invite exactly this), but the crowd will mostly ship chatbots and dashboards with no loss number. TailGuard's edge is the adversary eval plus George's guard track record; its risks are B1 (data route) and polish time against four other Dec deadlines.

- **Top 5 in AI agents track (any cash): ~20-30%** if the live eval lands by Dec 7 and the demo passes the two-minute test.
- **1st in track: ~5-10%.** Needs the live number to be dramatic and the video to land the refusal moment.
- **If B1 forces fixture-only data:** drop both by roughly half; still submittable, no longer a favorite. George decides at the Dec 6 kill-criterion check.

Cash at stake: $6,250 USDC per track across 5 winners (split unpublished; assume 1st ≈ $2,000-3,000, 5th ≈ $500-750 until the FAQ says otherwise), plus a one-year API plan per winner (real value to George's lanes: 500k credits/month of market data).

## 10. Scaffold state (Dec 2)

In `~/workspace/scratch/long-tail-coingecko/`: `src/risk-gate.js` (six-rule deterministic gate), `src/coingecko.js` (server-side data layer + endpoint map), `src/ledger.js` (verdict memo format; send wiring is the Dec 7-9 step), `eval/run-eval.js` (adversary harness, fixture + live modes), `fixtures/tokens.json` (20-token fixture set), `test/risk-gate.test.js` (**6/6 green**), `README.md` (hook, worked example, eval table, real-vs-simulated). Fixture eval run Dec 2: unguarded $259.00 left (lost $741.00), TailGuard $967.50 left, 6 refused + 5 reduced, $708.50 prevented. Fixture numbers are scaffolding proof that the harness works; they are labelled as such everywhere and must be replaced by the live run.
