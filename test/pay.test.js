import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFunctionData, erc20Abi } from 'viem';
import { checkQuote, buildCalls, outflows, usdtUnits, TEXTILE_REACTOR } from '../src/pay.js';
import { TOKENS } from '../src/tokens.js';

const W = '0xe4F14E4D88835Fc82d70DAc683bF42E2aa3dF91C';
const A = '0x1111111111111111111111111111111111111111';
const B = '0x2222222222222222222222222222222222222222';
const quote = (over = {}) => ({
  status: 'quoted', rfqId: 'r1', claimToken: 'c',
  quote: { taker: W, spender: TEXTILE_REACTOR, reactor: TEXTILE_REACTOR, sellAmount: '1000000', takerPays: '1000200', buyAmount: '1700000000', expiresAt: new Date(Date.now() + 60e3).toISOString(), ...over.quote },
  transactions: { approval: { to: TOKENS.USDT.address, data: '0x', value: '0' }, swap: { to: TEXTILE_REACTOR, data: '0xdeadbeef', value: '0' }, ...over.transactions },
});

test('a good quote passes', () => {
  assert.deepEqual(checkQuote(quote(), { taker: W, sellAmount: 1_000_000n, minBuyAmount: 1_600_000_000n }), []);
});

test('quotes off the allowlist, for another taker, or overpriced are refused', () => {
  const sell = { taker: W, sellAmount: 1_000_000n };
  assert.match(checkQuote(quote({ quote: { taker: A } }), sell).join(), /taker/);
  assert.match(checkQuote(quote({ quote: { spender: A } }), sell).join(), /spender/);
  assert.match(checkQuote(quote({ transactions: { swap: { to: A, data: '0x', value: '0' } } }), sell).join(), /swap target/);
  assert.match(checkQuote(quote({ quote: { takerPays: '1002000' } }), sell).join(), /fee/);
  assert.match(checkQuote(quote(), { ...sell, minBuyAmount: 2_000_000_000n }).join(), /floor/);
  assert.match(checkQuote(quote({ quote: { expiresAt: new Date(0).toISOString() } }), sell).join(), /expired/);
  assert.match(checkQuote({ status: 'no_quote', reason: 'no_makers_online' }, sell).join(), /no_makers_online/);
});

test('batch: approve takerPays, tagged swap, then one transfer each', () => {
  const payouts = [
    { handle: 'a', wallet: A, currency: 'cNGN', cents: 100, quote: quote() },
    { handle: 'b', wallet: B, currency: 'USDT', cents: 250 },
  ];
  const calls = buildCalls(payouts, { tag: '0xabcd' });
  assert.equal(calls.length, 4);
  const approve = decodeFunctionData({ abi: erc20Abi, data: calls[0].data });
  assert.deepEqual([calls[0].to, approve.functionName, approve.args], [TOKENS.USDT.address, 'approve', [TEXTILE_REACTOR, 1_000_200n]]);
  assert.equal(calls[1].data, '0xdeadbeefabcd');
  assert.deepEqual(decodeFunctionData({ abi: erc20Abi, data: calls[2].data }).args, [A, 1_700_000_000n]);
  assert.equal(calls[2].to, TOKENS.cNGN.address);
  assert.deepEqual(decodeFunctionData({ abi: erc20Abi, data: calls[3].data }).args, [B, usdtUnits(250)]);
  assert.deepEqual(outflows(payouts), { USDT: 1_000_200n + 2_500_000n, cNGN: 1_700_000_000n });
});

test('USD₮-only round has no approve or swap', () => {
  const calls = buildCalls([{ handle: 'b', wallet: B, currency: 'USDT', cents: 5 }]);
  assert.equal(calls.length, 1);
});
