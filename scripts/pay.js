// Runs a payout round from the Altana wallet, under the agent's session key.
//   node --env-file=.env scripts/pay.js plan.json          # quote + check + fee estimate, sends nothing
//   node --env-file=.env scripts/pay.js plan.json --send   # also executes the batch
//
// plan.json: { "payouts": [{ "handle", "wallet", "currency": "USDT|cNGN|…", "cents", "pr"? }] }
// Needs session.json (owner page step 2) and, for any swap, signoff.json (step 3).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { comment } from '../src/github.js';
import { paidComment } from '../src/currency.js';
import { createPublicClient, http, erc20Abi, formatUnits } from 'viem';
import { celo } from 'viem/chains';
import { toDataSuffix } from '@celo/attribution-tags';
import { createClient, CELO, signerFromPrivateKey, deserializeSession } from '@altananetwork/sdk';
import { TOKENS } from '../src/tokens.js';
import { preview, requestQuote, submit } from '../src/textile.js';
import { checkQuote, buildCalls, outflows, usdtUnits } from '../src/pay.js';
import { loadSessionKey } from './session-key.js';

const [planPath, ...flags] = process.argv.slice(2);
if (!planPath) throw new Error('usage: pay.js plan.json [--send]');
const SEND = flags.includes('--send');
const STRICT = flags.includes('--strict'); // refuse instead of falling back to USD₮
const COMMENT = flags.includes('--comment'); // after sending, post "paid" with the tx on each PR
const readable = (k, v) => `${Number(formatUnits(v, TOKENS[k].decimals)).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${TOKENS[k].symbol}`;
const CODE = process.env.ATTRIBUTION_CODE;
if (!CODE) throw new Error('ATTRIBUTION_CODE missing from .env');
const NATIVE = '0x0000000000000000000000000000000000000000';
const fmt = (k, v) => `${formatUnits(v, TOKENS[k].decimals)} ${TOKENS[k].symbol}`;
const json = (x) => JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2);

const plan = JSON.parse(readFileSync(planPath, 'utf8'));
const sessionJson = JSON.parse(readFileSync('session.json', 'utf8'));
const session = deserializeSession(sessionJson, signerFromPrivateKey(loadSessionKey()));
const wallet = sessionJson.walletAddress;
const client = createClient({ chains: [CELO], appCode: CODE });
const rpc = createPublicClient({ chain: celo, transport: http() });

// 1. Firm quotes for every non-USD₮ payout. No quote → that person gets USD₮.
const signoff = existsSync('signoff.json') ? JSON.parse(readFileSync('signoff.json', 'utf8')) : null;
const payouts = [];
for (const p of plan.payouts) {
  if (p.currency === 'USDT') { payouts.push(p); continue; }
  if (!signoff) throw new Error('signoff.json missing: the owner signs off the round on the owner page (step 3)');
  const sellAmount = usdtUnits(p.cents);
  const req = { sellToken: TOKENS.USDT.address, buyToken: TOKENS[p.currency].address, sellAmount: sellAmount.toString() };
  const ind = await preview(req).catch(() => null);
  const minBuyAmount = ind?.status === 'preview' ? (BigInt(ind.buyAmount) * 98n) / 100n : 0n; // 2% under the indicative price
  const takerProof = { nonce: signoff.nonce, issuedAt: signoff.issuedAt, signature: signoff.signature, nonceSecret: signoff.nonceSecret };
  const q = await requestQuote({ ...req, taker: wallet, takerProof }).catch((e) => ({ status: 'error', reason: e.message }));
  const problems = checkQuote(q, { taker: wallet, sellAmount, minBuyAmount });
  if (problems.length && STRICT) throw new Error(`@${p.handle}: ${p.currency} quote refused: ${problems.join('; ')}`);
  if (problems.length) {
    console.log(`@${p.handle}: ${p.currency} quote refused (${problems.join('; ')}), paying USD₮ instead`);
    payouts.push({ ...p, currency: 'USDT', fallbackFrom: p.currency });
  } else {
    console.log(`@${p.handle}: $${(p.cents / 100).toFixed(2)} → ${fmt(p.currency, BigInt(q.quote.buyAmount))} (rfq ${q.rfqId}, good until ${q.quote.expiresAt})`);
    payouts.push({ ...p, quote: q });
  }
}

// 2. Caps and balances: refuse before signing anything.
const out = outflows(payouts);
for (const [k, amount] of Object.entries(out)) {
  const cap = sessionJson.permissions.spend.find((s) => s.token && s.token.toLowerCase() === TOKENS[k].address.toLowerCase());
  if (!cap) throw new Error(`the session has no ${k} cap`);
  if (amount > BigInt(cap.limit)) throw new Error(`${k} outflow ${fmt(k, amount)} is over the session's daily cap ${fmt(k, BigInt(cap.limit))}`);
}
const usdtBal = await rpc.readContract({ address: TOKENS.USDT.address, abi: erc20Abi, functionName: 'balanceOf', args: [wallet] });
if (out.USDT > usdtBal) throw new Error(`wallet holds ${fmt('USDT', usdtBal)}, the round needs ${fmt('USDT', out.USDT)}`);

const calls = buildCalls(payouts, { tag: toDataSuffix(CODE) });
console.log(`\nbatch: ${calls.length} calls; USD₮ out ${fmt('USDT', out.USDT)} of ${fmt('USDT', usdtBal)} held`);
for (const p of payouts) console.log(`  @${p.handle} ${p.wallet} ← ${p.currency === 'USDT' ? fmt('USDT', usdtUnits(p.cents)) : fmt(p.currency, BigInt(p.quote.quote.buyAmount))}`);

const fee = await client.quoteExecute({ session, calls, feeToken: NATIVE }).catch((e) => ({ error: e.message.split('\n')[0] }));
console.log('relay quote:', json(fee).slice(0, 600));
if (!SEND) { console.log('\ndry run: nothing sent. Add --send to execute.'); process.exit(0); }

// 3. Execute, then report each swap to Textile.
const res = await client.execute({ session, calls, feeToken: NATIVE });
console.log(`\n✓ ${res.status}: https://celoscan.io/tx/${res.transactionHash}`);
for (const p of payouts.filter((x) => x.quote)) {
  const s = await submit(p.quote.rfqId, res.transactionHash, p.quote.claimToken).catch((e) => ({ error: e.message }));
  console.log(`  textile ${p.quote.rfqId}: ${s.status ?? s.error}`);
}
const receipt = `${dirname(planPath)}/receipt-${new Date().toISOString().slice(0, 19).replace(/:/g, '')}.json`;
writeFileSync(receipt, json({ txHash: res.transactionHash, wallet, payouts: payouts.map(({ quote, ...p }) => ({ ...p, rfqId: quote?.rfqId, buyAmount: quote?.quote.buyAmount })) }) + '\n');
console.log(`receipt: ${receipt}`);

// 4. Tell each recipient on their PR, with the tx.
if (COMMENT && plan.repo) {
  for (const p of payouts.filter((x) => x.pr)) {
    const amount = p.currency === 'USDT' ? usdtUnits(p.cents) : BigInt(p.quote.quote.buyAmount);
    const body = paidComment({ handle: p.handle, usd: (p.cents / 100).toFixed(2), amount: readable(p.currency, amount), wallet: p.wallet, txHash: res.transactionHash, fallbackFrom: p.fallbackFrom });
    const c = await comment(plan.repo, p.pr, body, { token: process.env.GITHUB_TOKEN }).catch((e) => ({ error: e.message }));
    console.log(`  @${p.handle}: ${c.html_url ?? c.error}`);
  }
}
