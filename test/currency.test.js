import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenKeyFrom } from '../src/tokens.js';
import { chosenCurrency } from '../src/currency.js';

test('tokenKeyFrom accepts symbols and bare currency codes', () => {
  assert.equal(tokenKeyFrom('cNGN'), 'cNGN');
  assert.equal(tokenKeyFrom('ngn'), 'cNGN');
  assert.equal(tokenKeyFrom('BRL'), 'wBRL');
  assert.equal(tokenKeyFrom('USD₮'), 'USDT');
  assert.equal(tokenKeyFrom('usd'), 'USDT');
  assert.equal(tokenKeyFrom('eur'), null);
});

test('chosenCurrency takes the author\'s first valid reply after the ask', () => {
  const askedAt = '2026-12-01T10:00:00Z';
  const comments = [
    { author: 'alice', body: 'cNGN', createdAt: '2026-12-01T09:00:00Z' }, // before ask
    { author: 'bob', body: 'wARS please', createdAt: '2026-12-01T11:00:00Z' }, // not the author
    { author: 'Alice', body: 'hmm, maybe euros?', createdAt: '2026-12-01T11:30:00Z' },
    { author: 'alice', body: 'Let\'s do `wBRL`, thanks!', createdAt: '2026-12-01T12:00:00Z' },
  ];
  assert.equal(chosenCurrency(comments, 'alice', askedAt), 'wBRL');
  assert.equal(chosenCurrency(comments, 'carol', askedAt), null);
});
