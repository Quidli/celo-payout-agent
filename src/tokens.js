// Celo mainnet tokens the agent can pay in. USD₮ is the treasury token; the
// rest are the local-currency stablecoins Textile FX quotes against it.
export const CELO_CHAIN_ID = 42220;

export const TOKENS = {
  USDT: { symbol: 'USD₮', address: '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e', decimals: 6, country: 'US dollar' },
  cNGN: { symbol: 'cNGN', address: '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f', decimals: 6, country: 'Nigeria' },
  IDRX: { symbol: 'IDRX', address: '0x18Bc5bcC660cf2B9cE3cd51a404aFe1a0cBD3C22', decimals: 2, country: 'Indonesia' },
  wARS: { symbol: 'wARS', address: '0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D', decimals: 18, country: 'Argentina' },
  wBRL: { symbol: 'wBRL', address: '0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0', decimals: 18, country: 'Brazil' },
  wMXN: { symbol: 'wMXN', address: '0x337E7456B420bD3481e7FA61fA9850343d610d34', decimals: 18, country: 'Mexico' },
  wCOP: { symbol: 'wCOP', address: '0x8a1D45e102e886510e891d2Ec656a708991e2D76', decimals: 18, country: 'Colombia' },
};

export const TREASURY = TOKENS.USDT;

/** Accepts "cngn", "cNGN", "usdt", "USD₮", "ngn", "brl"… → token key, or null. */
export function tokenKeyFrom(text) {
  const t = String(text).trim().toLowerCase().replace('₮', 't');
  for (const key of Object.keys(TOKENS)) {
    const k = key.toLowerCase();
    const bare = k.replace(/^[cw]/, '');
    if (t === k || t === bare) return key;
  }
  if (t === 'usd' || t === 'usdt') return 'USDT';
  return null;
}
