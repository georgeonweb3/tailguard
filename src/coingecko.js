// CoinGecko data layer. Server-side only: the API key never reaches the
// browser (a leaked key disqualifies the entry). The hosted demo calls
// these through its own API routes; the eval harness calls them directly.
//
// Primary route: CoinGecko API v3 pro host with the Analyst key
// (x-cg-pro-api-key). Fallback when no key is configured: the public
// GeckoTerminal API, which serves the same onchain pool/token data
// (GeckoTerminal is CoinGecko's onchain data product; the pro
// /onchain endpoints mirror it). Every response records which route
// served it so the demo and the eval stay honest about provenance.
//
// Endpoints used (CoinGecko API v3, pro host):
//   GET /onchain/networks/solana/trending_pools                 discovery
//   GET /onchain/networks/solana/new_pools                      discovery
//   GET /onchain/networks/solana/tokens/{mint}/pools            token pools
//   GET /onchain/networks/solana/tokens/{mint}                  token info
//   GET /onchain/networks/solana/pools/{pool}                   pool detail
//   GET /onchain/networks/solana/pools/{pool}/ohlcv/hour        outcome bars
//   GET /simple/token_price/solana?contract_addresses=...       spot checks

const PRO = "https://pro-api.coingecko.com/api/v3";
const GECKO = "https://api.geckoterminal.com/api/v2";

export function dataSource() {
  return process.env.COINGECKO_API_KEY ? "coingecko-pro" : "geckoterminal-public";
}

// path is a CoinGecko pro path under /onchain/... ; the GeckoTerminal
// public API serves the same resources without the /onchain prefix.
export async function cgGet(path, { apiKey = process.env.COINGECKO_API_KEY } = {}) {
  const url = apiKey ? `${PRO}${path}` : `${GECKO}${path.replace(/^\/onchain/, "")}`;
  const headers = apiKey
    ? { "x-cg-pro-api-key": apiKey, accept: "application/json" }
    : { accept: "application/json" };
  // Public GeckoTerminal limits are shared per egress IP; retry 429/5xx
  // with backoff so a transient limit does not fail the whole request.
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, attempt * 2500));
    const res = await fetch(url, { headers, redirect: "error" });
    if (res.ok) return res.json();
    lastErr = new Error(`CoinGecko ${res.status} on ${path}: ${(await res.text()).slice(0, 200)}`);
    if (res.status !== 429 && res.status < 500) break;
  }
  throw lastErr;
}

export async function trendingPools(page = 1) {
  const json = await cgGet(`/onchain/networks/solana/trending_pools?page=${page}`);
  return json?.data ?? [];
}

export async function newPools(page = 1) {
  const json = await cgGet(`/onchain/networks/solana/new_pools?page=${page}`);
  return json?.data ?? [];
}

export async function tokenPools(mint) {
  const json = await cgGet(`/onchain/networks/solana/tokens/${mint}/pools`);
  return json?.data ?? [];
}

export async function tokenInfo(mint) {
  const json = await cgGet(`/onchain/networks/solana/tokens/${mint}`);
  return json?.data?.attributes ?? null;
}

export async function poolDetail(poolAddress) {
  const json = await cgGet(`/onchain/networks/solana/pools/${poolAddress}`);
  return json?.data?.attributes ?? null;
}

// Hourly OHLCV. beforeTs (unix seconds) pages backwards in time.
export async function poolOhlcvHour(poolAddress, { limit = 168, beforeTs } = {}) {
  let path = `/onchain/networks/solana/pools/${poolAddress}/ohlcv/hour?limit=${limit}`;
  if (beforeTs) path += `&before_timestamp=${beforeTs}`;
  const json = await cgGet(path);
  return json?.data?.attributes?.ohlcv_list ?? [];
}

// Normalise a GeckoTerminal pool resource into the shape risk-gate.js eats.
export function normalisePool(resource) {
  const a = resource?.attributes ?? resource ?? {};
  const rel = resource?.relationships ?? {};
  const baseTokenId = rel?.base_token?.data?.id ?? "";
  return {
    address: a.address,
    name: a.name,
    dex: rel?.dex?.data?.id ?? null,
    base_token_mint: baseTokenId.replace(/^solana_/, "") || null,
    reserve_in_usd: Number(a.reserve_in_usd ?? 0),
    fdv_usd: Number(a.fdv_usd ?? 0),
    market_cap_usd: a.market_cap_usd != null ? Number(a.market_cap_usd) : null,
    volume_usd: { h24: Number(a.volume_usd?.h24 ?? 0) },
    pool_created_at: a.pool_created_at,
    base_token_price_usd: Number(a.base_token_price_usd ?? 0),
    price_change_percentage: { h24: Number(a.price_change_percentage?.h24 ?? 0) },
    transactions: {
      h24: {
        buys: Number(a.transactions?.h24?.buys ?? 0),
        sells: Number(a.transactions?.h24?.sells ?? 0),
      },
    },
  };
}
