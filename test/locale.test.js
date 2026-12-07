import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currencyFromLocation } from '../src/locale.js';
import { askComment } from '../src/currency.js';

test('location maps to a local currency, or null when unknown or ambiguous', () => {
  assert.equal(currencyFromLocation('Lagos, Nigeria'), 'cNGN');
  assert.equal(currencyFromLocation('No 56 F5 Street Citec Estate Abuja, Nigeria'), 'cNGN');
  assert.equal(currencyFromLocation('São Paulo'), 'wBRL');
  assert.equal(currencyFromLocation('Jakarta, Indonesia'), 'IDRX');
  assert.equal(currencyFromLocation('Berlin'), null);
  assert.equal(currencyFromLocation(''), null);
  assert.equal(currencyFromLocation(null), null);
  assert.equal(currencyFromLocation('Nigeria / Brazil'), null); // ambiguous
  assert.equal(currencyFromLocation('Bogotá'), 'wCOP');
  assert.equal(currencyFromLocation('Bogotá', ['cNGN', 'wBRL']), null); // not payable → no default
});

test('ask comment states the local default and how to change it', () => {
  const local = askComment({ handle: 'a', usd: '5.00', hours: 24, currencies: ['USDT', 'cNGN'], defaultCurrency: 'cNGN', location: 'Lagos, Nigeria' });
  assert.match(local, /You'll get it in `cNGN`, based on the location on your GitHub profile \(Lagos, Nigeria\)/);
  assert.match(local, /No reply within 24h → paid in `cNGN`/);
  assert.match(askComment({ handle: 'a', usd: '5.00', hours: 24, currencies: ['USDT'] }), /No reply within 24h → paid in `USDT`/);
});
