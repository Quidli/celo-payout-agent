// Live Textile FX price for paying `usd` dollars in each local currency.
// Read-only: `npm run quote -- 5`
import { TOKENS, TREASURY } from '../src/tokens.js';
import { preview } from '../src/textile.js';

const usd = Number(process.argv[2] ?? 1);
const sellAmount = String(Math.round(usd * 10 ** TREASURY.decimals));

for (const [key, t] of Object.entries(TOKENS)) {
  if (key === 'USDT') continue;
  try {
    const q = await preview({ sellToken: TREASURY.address, buyToken: t.address, sellAmount });
    if (q.status !== 'preview') {
      console.log(`${key}: no quote (${q.reason})`);
      continue;
    }
    console.log(`${usd} USD₮ → ${(Number(q.buyAmount) / 10 ** t.decimals).toFixed(2)} ${key}`);
  } catch (e) {
    console.log(`${key}: ${e.message}`);
  }
}
