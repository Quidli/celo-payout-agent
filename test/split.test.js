import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proposeSplit, checkRails, parseAliases } from '../src/split.js';

const prs = [
  { number: 1, author: 'alice', additions: 900, deletions: 100 },
  { number: 2, author: 'bob', additions: 3, deletions: 1 },
  { number: 3, author: 'Alice', additions: 10, deletions: 0 },
];
const limits = { budgetCents: 5000, maxBudgetCents: 10000, maxPerRecipientCents: 4000, minCents: 100 };

test('split sums exactly to the budget and groups authors case-insensitively', () => {
  const plan = proposeSplit(prs, 5000);
  assert.equal(plan.length, 2);
  assert.equal(plan.reduce((s, r) => s + r.cents, 0), 5000);
  assert.equal(plan[0].author, 'alice');
  assert.deepEqual(plan[0].prs, [1, 3]);
});

test('rails pass a sane plan', () => {
  assert.deepEqual(checkRails(proposeSplit(prs, 5000), prs, limits), []);
});

test('rails reject injected recipients, excluded people and overspend', () => {
  const plan = [
    { author: 'mallory', cents: 1000 },
    { author: 'bob', cents: 4500 },
  ];
  const v = checkRails(plan, prs, { ...limits, exclude: ['bob'] });
  assert.ok(v.some((x) => x.includes('mallory')));
  assert.ok(v.some((x) => x.includes('@bob is excluded')));
  assert.ok(v.some((x) => x.includes('exceeds budget')));
  assert.ok(v.some((x) => x.includes('per-recipient cap')));
});

test('aliases merge a second account into one recipient', () => {
  const aliases = parseAliases('alice2=alice');
  const withAlt = [...prs, { number: 4, author: 'alice2', additions: 50, deletions: 0 }];
  const plan = proposeSplit(withAlt, 5000, { aliases });
  assert.equal(plan.length, 2);
  assert.deepEqual(plan.find((r) => r.author === 'alice').prs, [1, 3, 4]);
  assert.deepEqual(checkRails(plan, withAlt, { ...limits, maxPerRecipientCents: 5000, aliases }), []);
});

test('ten one-line PRs do not outscore one substantial PR by 10x', () => {
  const tiny = Array.from({ length: 10 }, (_, i) => ({ number: 10 + i, author: 'tiny', additions: 1, deletions: 0 }));
  const big = [{ number: 99, author: 'big', additions: 800, deletions: 200 }];
  const plan = proposeSplit([...tiny, ...big], 10000);
  const t = plan.find((r) => r.author === 'tiny').cents;
  const b = plan.find((r) => r.author === 'big').cents;
  assert.ok(t < 2 * b, `tiny ${t} vs big ${b}`);
});
