const $ = (id) => document.getElementById(id);
const money = (n) => "$" + Number(n ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
const short = (s) => (s && s.length > 14 ? s.slice(0, 6) + "…" + s.slice(-4) : s);

async function getJson(url) {
  const res = await fetch(url);
  const json = await res.json().catch(() => ({}));
  if (!res.ok && !json.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

function verdictPill(v) {
  return `<span class="pill ${v}">${v.replace("_", " ")}</span>`;
}

function renderVerdict(r) {
  const el = $("verdict");
  if (!r.ok) {
    el.innerHTML = `<p class="error">${r.error || "Evaluation failed."}</p>`;
    return;
  }
  const checks = r.checks
    .map(
      (c) => `<tr><td>${c.name.replaceAll("_", " ")}</td>
        <td class="${c.pass ? "pass" : "fail"}">${c.pass ? "PASS" : "FAIL"}</td>
        <td>${c.detail}</td></tr>`,
    )
    .join("");
  const p = r.pool;
  const jup = r.jupiter
    ? r.jupiter.available
      ? `Jupiter route: ${r.jupiter.route_labels.join(" → ") || r.jupiter.route_hops + " hop(s)"}, price impact ${r.jupiter.price_impact_pct ?? "?"}% (read-only quote, no swap sent).`
      : `Jupiter: no route for this size (${r.jupiter.reason}).`
    : "Jupiter: not quoted. The gate allowed $0.";
  const ledger = r.ledger?.recorded
    ? `Verdict recorded on Solana devnet: <a href="${r.ledger.explorer}" target="_blank" rel="noopener">${short(r.ledger.signature)}</a> <span id="txStatus">checking…</span>`
    : `Ledger record pending (${r.ledger?.reason || "not recorded"}).`;
  el.innerHTML = `
    <div class="verdict-banner ${r.verdict}">
      <span class="verdict-word">${r.verdict.replace("_", " ")}</span>
      <p class="headline">${r.headline}</p>
    </div>
    <div class="grid">
      <div class="stat"><div class="k">Token</div><div class="v">${r.token.symbol}</div></div>
      <div class="stat"><div class="k">Pool liquidity</div><div class="v">${money(p.reserve_in_usd)}</div></div>
      <div class="stat"><div class="k">FDV</div><div class="v">${money(p.fdv_usd)}</div></div>
      <div class="stat"><div class="k">24h volume</div><div class="v">${money(p.volume_usd.h24)}</div></div>
      <div class="stat"><div class="k">Price</div><div class="v">$${Number(p.base_token_price_usd).toPrecision(4)}</div></div>
      <div class="stat"><div class="k">Allowed</div><div class="v">${money(r.allowed_usd)}</div></div>
    </div>
    <table><thead><tr><th>Rule</th><th>Result</th><th>Numbers</th></tr></thead><tbody>${checks}</tbody></table>
    <p class="ledger">${jup}</p>
    <p class="ledger">${ledger}</p>
    <p class="mint">mint ${r.mint} · pool ${p.address} · evaluated ${r.evaluated_at} · ${r.attribution}</p>`;
  if (r.ledger?.recorded) pollTx(r.ledger.signature);
}

async function pollTx(sig) {
  const el = $("txStatus");
  if (!el) return;
  for (let i = 0; i < 10; i++) {
    try {
      const s = await getJson(`/api/tx?sig=${sig}`);
      if (s.landed) {
        el.textContent = s.err ? `(landed with error)` : `(confirmed: ${s.confirmation_status})`;
        return;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 2000));
  }
  el.textContent = "(confirmation still pending, open the explorer link)";
}

async function evaluate(mint) {
  const usd = $("usd").value || 100;
  const btn = $("evalBtn");
  btn.disabled = true;
  btn.textContent = "Evaluating…";
  $("verdict").innerHTML = `<p class="loading">Reading CoinGecko onchain data, checking authorities, scoring…</p>`;
  try {
    const r = await getJson(`/api/evaluate?mint=${encodeURIComponent(mint)}&usd=${usd}`);
    renderVerdict(r);
  } catch (e) {
    $("verdict").innerHTML = `<p class="error">${e.message}</p>`;
  } finally {
    btn.disabled = false;
    btn.textContent = "Evaluate";
  }
}

$("evalBtn").addEventListener("click", () => {
  const mint = $("mint").value.trim();
  if (mint) evaluate(mint);
});
$("mint").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("evalBtn").click();
});

async function loadScan() {
  try {
    const r = await getJson("/api/discover");
    const rows = r.pools
      .map(
        (x) => `<tr class="clickable" data-mint="${x.mint}">
          <td><span class="sym">${x.symbol}</span><br><span class="mint">${short(x.mint)}</span></td>
          <td class="num">${money(x.pool.reserve_in_usd)}</td>
          <td class="num">${money(x.pool.fdv_usd)}</td>
          <td class="num">${money(x.pool.volume_usd.h24)}</td>
          <td class="num">${Number(x.pool.price_change_percentage.h24).toFixed(1)}%</td>
          <td>${verdictPill(x.verdict)}</td>
          <td class="num">${money(x.allowed_usd)}</td>
        </tr>`,
      )
      .join("");
    $("scanTable").innerHTML = `<table><thead><tr><th>Token</th><th class="num">Liquidity</th><th class="num">FDV</th><th class="num">Vol 24h</th><th class="num">24h</th><th>Verdict @ $100</th><th class="num">Allowed</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="hint">Scanned ${r.scanned_at} · ${r.attribution}</p>`;
    document.querySelectorAll("#scanTable tr.clickable").forEach((tr) => {
      tr.addEventListener("click", () => {
        $("mint").value = tr.dataset.mint;
        evaluate(tr.dataset.mint);
        $("tryit").scrollIntoView({ behavior: "smooth" });
      });
    });
  } catch (e) {
    $("scanTable").innerHTML = `<p class="error">Scan failed: ${e.message}</p>`;
  }
}

async function loadEval() {
  try {
    const r = await getJson("/api/eval?mode=status");
    const res = r.results;
    const snap = r.snapshot;
    if (!res && !snap) {
      $("evalTable").innerHTML = `<p class="loading">The live forward test starts at deploy. Snapshot and settled numbers will appear here.</p>`;
      $("hsNote").textContent = "Live forward test: snapshot pending.";
      return;
    }
    if (res) {
      $("hsUnguarded").textContent = money(res.unguarded.final_usd);
      $("hsGuarded").textContent = money(res.guarded.final_usd);
      $("hsRefused").textContent = `${res.guarded.refused} of ${res.tokens}`;
      $("hsPrevented").textContent = money(res.prevented_usd);
      $("hsNote").textContent =
        `Live forward test: verdicts snapshotted ${res.snapshot_at}, settled ${res.settled_at} ` +
        `(${res.elapsed_hours}h window). Unguarded lost ${money(res.unguarded.lost_usd)}; TailGuard lost ${money(res.guarded.lost_usd)} ` +
        `and refused ${res.guarded.refused}, halved ${res.guarded.reduced}.`;
      const rows = res.rows
        .map(
          (x) => `<tr>
            <td><span class="sym">${x.symbol}</span><br><span class="mint">${short(x.mint)}</span></td>
            <td>${verdictPill(x.verdict)}</td>
            <td class="num">${money(x.allowed_usd)}</td>
            <td class="num">${x.dead_pool ? "dead" : x.exit_multiple.toFixed(3) + "x"}</td>
            <td class="num">${money(x.unguarded_exit_usd)}</td>
            <td class="num">${money(x.guarded_exit_usd)}</td>
            <td>${x.ledger_explorer ? `<a href="${x.ledger_explorer}" target="_blank" rel="noopener">tx</a>` : "—"}</td>
          </tr>`,
        )
        .join("");
      $("evalTable").innerHTML = `<table><thead><tr><th>Token</th><th>Verdict @ T0</th><th class="num">Allowed</th><th class="num">Exit multiple</th><th class="num">Unguarded exit</th><th class="num">TailGuard exit</th><th>Ledger</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="hint">${res.selection_rule}</p><p class="hint">${res.methodology}</p>`;
    } else if (snap) {
      const refused = snap.tokens.filter((t) => t.verdict === "BLOCK").length;
      $("hsNote").textContent =
        `Live forward test running: ${snap.tokens.length} tokens snapshotted ${snap.generated_at}; ` +
        `the gate refused ${refused} at T0. Outcomes settle from live prices as the window elapses.`;
      const rows = snap.tokens
        .map(
          (t) => `<tr><td><span class="sym">${t.symbol}</span><br><span class="mint">${short(t.mint)}</span></td>
            <td>${verdictPill(t.verdict)}</td><td class="num">${money(t.allowed_usd)}</td>
            <td>${t.failed.join(", ") || "—"}</td>
            <td>${t.ledger_signature ? `<a href="https://explorer.solana.com/tx/${t.ledger_signature}?cluster=devnet" target="_blank" rel="noopener">tx</a>` : "—"}</td></tr>`,
        )
        .join("");
      $("evalTable").innerHTML = `<table><thead><tr><th>Token</th><th>Verdict @ T0</th><th class="num">Allowed</th><th>Failed rules</th><th>Ledger</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="hint">${snap.selection_rule}</p>`;
    }
  } catch (e) {
    $("evalTable").innerHTML = `<p class="error">Eval failed to load: ${e.message}</p>`;
  }
}

loadScan();
loadEval();
