#!/usr/bin/env python3
"""Fill [LIVE] slots in README + submission drafts from eval data.

Inputs: eval/snapshot.json (T0, required for verdict-side slots),
eval/results-live.json (T1 settle, required for outcome slots).
Slots without data stay marked and are reported, never invented.
"""
import json, os, re, sys
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEMO_URL = "https://tailguard.george-fetch.workers.dev"
_summary_path = os.path.join(ROOT, "eval/snapshot-summary.json")
if os.path.exists(_summary_path):
    try:
        _base = json.load(open(_summary_path)).get("base")
        if _base:
            DEMO_URL = _base.rstrip("/")
    except Exception:
        pass
DEMO_URL = os.environ.get("TAILGUARD_DEMO_URL", DEMO_URL).rstrip("/")

def load(p):
    try:
        return json.load(open(os.path.join(ROOT, p)))
    except Exception:
        return None

def money(x):
    s = f"{x:,.2f}"
    return s[:-3] if s.endswith(".00") else s

def mult(x):
    return f"{x:,.1f}"

def fmt_date(iso):
    d = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    return d.strftime("%b %-d, %Y")

def fmt_window(hours):
    days = round(hours / 24)
    if days >= 2:
        return f"{days} days"
    return f"{round(hours)} hours"

snap = load("eval/snapshot.json")
res = load("eval/results-live.json")
missing = []

def pick_worked_example():
    if not snap:
        return None
    rows = {r["mint"]: r for r in (res or {}).get("rows", [])}
    blocks = [t for t in snap["tokens"] if t["verdict"] == "BLOCK"]
    if not blocks:
        return None
    def score(t):
        failed = set(t.get("failed", []))
        hits = len(failed & {"liquidity_floor", "fdv_liquidity", "wash_volume"})
        r = rows.get(t["mint"])
        fell = 1 if (r and r["exit_multiple"] < 1) else 0
        return (hits, fell, -(r["exit_multiple"] if r else 1))
    return max(blocks, key=score)

def pool_numbers(t):
    p = t["pool"]
    reserve = p.get("reserve_in_usd") or 0
    fdv = p.get("fdv_usd") or t["token"].get("fdv_usd") or 0
    vol24 = (p.get("volume_usd") or {}).get("h24") or 0
    wash = vol24 / reserve if reserve else 0
    fdv_ratio = fdv / reserve if reserve else 0
    return reserve, fdv, wash, fdv_ratio

def fill(text, label):
    out = text
    out = out.replace("[DEMO URL]", DEMO_URL)

    if snap:
        out = out.replace("verdicts were computed on [LIVE DATE]",
                          f"verdicts were computed on {fmt_date(snap['generated_at'])}")
        out = out.replace("**Decision time T0 ([LIVE DATE])**",
                          f"**Decision time T0 ({fmt_date(snap['generated_at'])})**")
        refused = sum(1 for t in snap["tokens"] if t["verdict"] == "BLOCK")
        reduced = sum(1 for t in snap["tokens"] if t["verdict"] == "ALLOW_REDUCED")
        recorded = sum(1 for t in snap["tokens"] if t.get("ledger_signature"))
        out = out.replace("[LIVE] verdicts are on record", f"{recorded} verdicts are on record")
        ex = pick_worked_example()
        if ex:
            reserve, fdv, wash, fdv_ratio = pool_numbers(ex)
            out = out.replace("The pool holds $[LIVE] of liquidity against a $[LIVE] FDV, and 24h volume is [LIVE]x",
                              f"The pool holds ${money(reserve)} of liquidity against a ${money(fdv)} FDV, and 24h volume is {mult(wash)}x")
            out = out.replace("- liquidity floor: $[LIVE] vs $25,000 minimum",
                              f"- liquidity floor: ${money(reserve)} vs $25,000 minimum")
            out = out.replace("- FDV/liquidity: [LIVE]x vs 40x cap",
                              f"- FDV/liquidity: {mult(fdv_ratio)}x vs 40x cap")
            out = out.replace("- wash volume: [LIVE]x vs 8x cap",
                              f"- wash volume: {mult(wash)}x vs 8x cap")
            if ex.get("ledger_signature"):
                out = out.replace("[TX LINK]",
                                  f"https://explorer.solana.com/tx/{ex['ledger_signature']}?cluster=devnet")
            else:
                missing.append(f"{label}: worked-example TX LINK (no ledger signature yet)")
            if res:
                r = next((r for r in res["rows"] if r["mint"] == ex["mint"]), None)
                if r:
                    pct = r["exit_multiple"] * 100
                    out = out.replace("that token trades at [LIVE]% of its entry price",
                                      f"that token trades at {pct:.1f}% of its entry price")
        # headline + table need settle results
        if res:
            u, g = res["unguarded"], res["guarded"]
            out = out.replace("lost $[LIVE] of a $1,000 mandate", f"lost ${money(u['lost_usd'])} of a $1,000 mandate")
            out = out.replace("refused [LIVE] outright, halved [LIVE] more, and kept $[LIVE]",
                              f"refused {g['refused']} outright, halved {g['reduced']} more, and kept ${money(g['final_usd'])}")
            out = out.replace("| Unguarded hype agent | $[LIVE] |", f"| Unguarded hype agent | ${money(u['final_usd'])} |")
            out = out.replace("| TailGuard | $[LIVE] | [LIVE] of 20 (+[LIVE] reduced) | $[LIVE] |",
                              f"| TailGuard | ${money(g['final_usd'])} | {g['refused']} of 20 (+{g['reduced']} reduced) | ${money(res['prevented_usd'])} |")
            out = out.replace("($[LIVE] lost unguarded vs $[LIVE]\nlost guarded, [LIVE] of 20 refused",
                              f"(${money(u['lost_usd'])} lost unguarded vs ${money(g['lost_usd'])}\nlost guarded, {g['refused']} of 20 refused")
            window = fmt_window(res["elapsed_hours"])
            out = out.replace("[LIVE WINDOW] later", f"{window} later")
            out = out.replace("settled [LIVE WINDOW] later", f"settled {window} later")
            out = out.replace("**Settle time T1 ([LIVE DATE], [LIVE WINDOW] later)**",
                              f"**Settle time T1 ({fmt_date(res['settled_at'])}, {window} later)**")
        else:
            missing.append(f"{label}: settle-dependent slots (headline, eval table, window)")
    else:
        missing.append(f"{label}: no snapshot yet")

    leftovers = sorted(set(re.findall(r"\[LIVE[^\]]*\]|\[TX LINK\]|\[DEMO URL\]", out)))
    if leftovers:
        missing.append(f"{label}: unfilled markers remain: {', '.join(leftovers)}")
    return out

for rel in ["README.md", "submission/superteam-fields.md", "submission/checklist.md"]:
    p = os.path.join(ROOT, rel)
    if not os.path.exists(p):
        continue
    before = open(p).read()
    after = fill(before, rel)
    if after != before:
        open(p, "w").write(after)
        print(f"updated {rel}")
    else:
        print(f"unchanged {rel}")

if missing:
    print("\nSTILL PENDING:")
    for m in missing:
        print(" -", m)
else:
    print("\nAll slots filled.")
