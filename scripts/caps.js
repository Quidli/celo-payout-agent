// Writes docs/caps.json: each payout token's daily cap for a $15 key, at
// today's Textile rate +20%. The owner page reads it (Textile has no CORS).
//   npm run caps
import { writeFileSync } from 'node:fs';
import { TOKENS, TREASURY } from '../src/tokens.js';
import { preview } from '../src/textile.js';

const BASE_USD = 15;
const sellAmount = String(BASE_USD * 10 ** TREASURY.decimals);
const spend = [{ symbol: 'USDT', token: TREASURY.address, limit: sellAmount }];
for (const [symbol, t] of Object.entries(TOKENS)) {
  if (t === TREASURY) continue;
  // Retry: makers on some corridors come and go.
  let q = null;
  for (let i = 0; i < 3 && q?.status !== 'preview'; i++) q = await preview({ sellToken: TREASURY.address, buyToken: t.address, sellAmount }).catch((e) => ({ error: e.message }));
  if (q?.status !== 'preview') { console.log(`${symbol}: no price (${q?.error ?? q?.status}), left out`); continue; }
  spend.push({ symbol, token: t.address, limit: ((BigInt(q.buyAmount) * 12n) / 10n).toString() });
  console.log(`${symbol}: ${spend.at(-1).limit}`);
}
writeFileSync('docs/caps.json', JSON.stringify({ generatedAt: new Date().toISOString(), baseUsd: BASE_USD, spend }, null, 2) + '\n');
