// Turns a payout plan into one Altana batch: approve USD₮ to the Textile
// reactor, run each firm swap, then transfer every recipient their share.
// Pure functions here; scripts/pay.js does the network calls.
import { encodeFunctionData, erc20Abi, isAddressEqual } from 'viem';
import { TOKENS, TREASURY } from './tokens.js';

export const TEXTILE_REACTOR = '0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3';
const FEE_BPS_MAX = 10n; // Textile charges 2 bps; refuse anything over 0.1%

/** USD cents → USD₮ atomic units (6 decimals). */
export const usdtUnits = (cents) => BigInt(cents) * 10n ** BigInt(TREASURY.decimals - 2);

/**
 * Refuses a firm quote the batch shouldn't run: wrong taker, wrong pair or
 * size, a spender or swap target off the session allowlist, too high a fee,
 * too little out, or already expired. Returns a list of problems; [] = good.
 */
export function checkQuote(q, { taker, sellAmount, minBuyAmount = 0n, now = Date.now() }) {
  const p = [];
  if (q?.status !== 'quoted') return [`no quote (${q?.reason ?? q?.status ?? 'unknown'})`];
  if (q.route) p.push(`unsupported route ${q.route}`);
  const { quote, transactions: tx } = q;
  if (!isAddressEqual(quote.taker, taker)) p.push(`taker ${quote.taker} is not the wallet`);
  if (!isAddressEqual(quote.spender ?? quote.reactor, TEXTILE_REACTOR)) p.push(`spender ${quote.spender} is not the Textile reactor`);
  if (!tx?.swap || !isAddressEqual(tx.swap.to, TEXTILE_REACTOR)) p.push(`swap target ${tx?.swap?.to} is not the Textile reactor`);
  if (tx?.swap && BigInt(tx.swap.value ?? 0) !== 0n) p.push('swap sends CELO');
  if (!isAddressEqual(tx?.approval?.to ?? '0x0000000000000000000000000000000000000000', TREASURY.address)) p.push('approval is not on USD₮');
  if (BigInt(quote.sellAmount) !== sellAmount) p.push(`sells ${quote.sellAmount}, asked ${sellAmount}`);
  if (BigInt(quote.takerPays) > sellAmount + (sellAmount * FEE_BPS_MAX) / 10_000n) p.push(`takerPays ${quote.takerPays} is over the fee limit`);
  if (BigInt(quote.buyAmount) < minBuyAmount) p.push(`buys ${quote.buyAmount}, under the floor ${minBuyAmount}`);
  if (Date.parse(quote.expiresAt) <= now) p.push('quote expired');
  return p;
}

const transfer = (token, to, amount) => ({ to: token, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, amount] }) });

/**
 * payouts: [{ handle, wallet, currency (TOKENS key), cents, quote? }]
 * A non-USD₮ payout carries its checked Textile quote. `tag` (ERC-8021 data
 * suffix) is appended to each swap; Altana tags the batch itself.
 */
export function buildCalls(payouts, { tag = '0x' } = {}) {
  const swaps = payouts.filter((p) => p.currency !== 'USDT');
  const calls = [];
  const takerPays = swaps.reduce((s, p) => s + BigInt(p.quote.quote.takerPays), 0n);
  if (takerPays > 0n) {
    calls.push({ to: TREASURY.address, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [TEXTILE_REACTOR, takerPays] }) });
  }
  for (const p of swaps) {
    const data = p.quote.transactions.swap.data;
    calls.push({ to: TEXTILE_REACTOR, value: 0n, data: data.endsWith(tag.slice(2)) ? data : data + tag.slice(2) });
  }
  for (const p of payouts) {
    const amount = p.currency === 'USDT' ? usdtUnits(p.cents) : BigInt(p.quote.quote.buyAmount);
    calls.push(transfer(TOKENS[p.currency].address, p.wallet, amount));
  }
  return calls;
}

/** What leaves the wallet per token, for checking against the session caps. */
export function outflows(payouts) {
  const out = {};
  const add = (k, v) => { out[k] = (out[k] ?? 0n) + v; };
  for (const p of payouts) {
    if (p.currency === 'USDT') add('USDT', usdtUnits(p.cents));
    else { add('USDT', BigInt(p.quote.quote.takerPays)); add(p.currency, BigInt(p.quote.quote.buyAmount)); }
  }
  return out;
}
