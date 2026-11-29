// Dry run: merged PRs → split → rails → Connect wallets → indicative quotes.
// Moves no money and posts nothing.
//   node --env-file=.env scripts/dry-run.js --repo wrappedcbdc/stablecoin-cngn --since 90d --budget 50
import { parseArgs } from 'node:util';
import { mergedPRs } from '../src/github.js';
import { proposeSplit, checkRails, parseAliases } from '../src/split.js';
import { lookupGithub } from '../src/connect.js';
import { TOKENS, TREASURY } from '../src/tokens.js';
import { preview } from '../src/textile.js';

const { values } = parseArgs({
  options: {
    repo: { type: 'string' },
    since: { type: 'string', default: '30d' },
    budget: { type: 'string' },
    exclude: { type: 'string', default: '' },
    alias: { type: 'string', default: '' },
    'max-budget': { type: 'string', default: '100' },
    'max-per-recipient': { type: 'string', default: '25' },
    min: { type: 'string', default: '1' },
    'skip-resolve': { type: 'boolean', default: false },
  },
});
if (!values.repo || !values.budget) {
  console.error('usage: dry-run --repo owner/name --budget 50 [--since 90d] [--exclude a,b] [--alias alt=main] [--skip-resolve]');
  process.exit(1);
}

const days = Number(values.since.replace(/d$/, ''));
const since = new Date(Date.now() - days * 86_400_000);
const cents = (usd) => Math.round(Number(usd) * 100);
const limits = {
  budgetCents: cents(values.budget),
  maxBudgetCents: cents(values['max-budget']),
  maxPerRecipientCents: cents(values['max-per-recipient']),
  minCents: cents(values.min),
  exclude: values.exclude.split(',').filter(Boolean),
  aliases: parseAliases(values.alias),
};

const prs = (await mergedPRs(values.repo, since, { token: process.env.GITHUB_TOKEN })).filter(
  (p) => !limits.exclude.map((e) => e.toLowerCase()).includes(p.author.toLowerCase()),
);
console.log(`${prs.length} merged PRs in ${values.repo} since ${since.toISOString().slice(0, 10)}`);
for (const p of prs) console.log(`  #${p.number} @${p.author} → ${p.baseRef} +${p.additions}/-${p.deletions} ${p.title.slice(0, 60)}`);

const plan = proposeSplit(prs, limits.budgetCents, { aliases: limits.aliases });
console.log('\nProposed split');
for (const r of plan) console.log(`  @${r.author}: $${(r.cents / 100).toFixed(2)} for PRs ${r.prs.map((n) => '#' + n).join(', ')}`);

const violations = checkRails(plan, prs, limits);
if (violations.length) {
  console.log('\nRejected by rails:');
  for (const v of violations) console.log(`  ✗ ${v}`);
  process.exit(2);
}
console.log('\nRails: ok');

if (!values['skip-resolve']) {
  const wallets = await lookupGithub(plan.map((r) => r.author), { apiKey: process.env.CONNECT_API_KEY });
  console.log('\nConnect wallets (Celo)');
  for (const r of plan) console.log(`  @${r.author}: ${wallets.get(r.author.toLowerCase()) ?? 'NOT RESOLVED'}`);
}

console.log('\nWhat each share buys today (indicative, Textile FX)');
for (const r of plan) {
  const sellAmount = String(BigInt(r.cents) * 10n ** BigInt(TREASURY.decimals - 2));
  const quotes = [];
  for (const [key, t] of Object.entries(TOKENS)) {
    if (key === 'USDT') continue;
    const q = await preview({ sellToken: TREASURY.address, buyToken: t.address, sellAmount }).catch((e) => ({ status: 'error', reason: e.message }));
    quotes.push(q.status === 'preview' ? `${(Number(q.buyAmount) / 10 ** t.decimals).toFixed(2)} ${key}` : `${key} n/a`);
  }
  console.log(`  @${r.author} $${(r.cents / 100).toFixed(2)}: ${quotes.join(' · ')}`);
}
console.log('\nDry run only: nothing was posted or paid.');
