// A payout round, step by step. State lives in rounds/<id>/round.json.
//   node --env-file=.env scripts/round.js propose <id> --repo o/r --budget 10 [--since 90d] [--alias alt=main] [--exclude a,b] [--preview: print only, save nothing]
//   node --env-file=.env scripts/round.js ask <id> [--hours 24] [--post]   # prints the comments; --post posts them
//   node --env-file=.env scripts/round.js collect <id>                       # reads replies, writes rounds/<id>/plan.json
// Then: node --env-file=.env scripts/pay.js rounds/<id>/plan.json [--send]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { mergedPRs, prComments, comment, userLocation } from '../src/github.js';
import { currencyFromLocation } from '../src/locale.js';
import { proposeSplit, checkRails, parseAliases } from '../src/split.js';
import { lookupGithub } from '../src/connect.js';
import { askComment, chosenCurrency, MARKER } from '../src/currency.js';
import { TOKENS } from '../src/tokens.js';

const [step, id, ...rest] = process.argv.slice(2);
if (!step || !id) throw new Error('usage: round.js propose|ask|collect <id> …');
const { values } = parseArgs({
  args: rest,
  options: {
    repo: { type: 'string' }, budget: { type: 'string' }, since: { type: 'string', default: '90d' },
    alias: { type: 'string', default: '' }, exclude: { type: 'string', default: '' },
    'max-budget': { type: 'string', default: '10' }, 'max-per-recipient': { type: 'string', default: '25' }, min: { type: 'string', default: '1' },
    hours: { type: 'string', default: '24' }, post: { type: 'boolean', default: false }, preview: { type: 'boolean', default: false },
  },
});
const dir = `rounds/${id}`;
const file = `${dir}/round.json`;
const load = () => JSON.parse(readFileSync(file, 'utf8'));
const save = (r) => { mkdirSync(dir, { recursive: true }); writeFileSync(file, JSON.stringify(r, null, 2) + '\n'); };
const token = process.env.GITHUB_TOKEN;
const usd = (cents) => (cents / 100).toFixed(2);

if (step === 'propose') {
  if (!values.preview && existsSync(file)) throw new Error(`${file} exists; pick a new round id`);
  if (!values.repo || !values.budget) throw new Error('propose needs --repo and --budget');
  const cents = (x) => Math.round(Number(x) * 100);
  const limits = {
    budgetCents: cents(values.budget), maxBudgetCents: cents(values['max-budget']),
    maxPerRecipientCents: cents(values['max-per-recipient']), minCents: cents(values.min),
    exclude: values.exclude.split(',').filter(Boolean), aliases: parseAliases(values.alias),
  };
  const since = new Date(Date.now() - Number(values.since.replace(/d$/, '')) * 86_400_000);
  const prs = (await mergedPRs(values.repo, since, { token })).filter((p) => !limits.exclude.map((e) => e.toLowerCase()).includes(p.author.toLowerCase()));
  console.log(`${prs.length} merged PRs in ${values.repo} since ${since.toISOString().slice(0, 10)}`);
  for (const p of prs) console.log(`  #${p.number} @${p.author} +${p.additions}/-${p.deletions} ${p.title.slice(0, 50)}`);
  const split = proposeSplit(prs, limits.budgetCents, { aliases: limits.aliases });
  const violations = checkRails(split, prs, limits);
  if (violations.length) throw new Error(`rails refused the split:\n  ${violations.join('\n  ')}`);
  console.log(`\nrails ok: total $${usd(split.reduce((s, r) => s + r.cents, 0))} ≤ $${values.budget}, each share ≤ $${values['max-per-recipient']}, everyone has a merged PR\n`);
  const wallets = await lookupGithub(split.map((r) => r.author), { apiKey: process.env.CONNECT_API_KEY });
  console.log('wallets from Quidli Connect (GitHub → Celo):');
  // Default currency from each person's GitHub location, limited to what the session can pay.
  const session = existsSync('session.json') ? JSON.parse(readFileSync('session.json', 'utf8')) : null;
  const capped = session ? Object.keys(TOKENS).filter((k) => session.permissions.spend.some((s) => s.token?.toLowerCase() === TOKENS[k].address.toLowerCase())) : Object.keys(TOKENS);
  const locations = new Map(await Promise.all(split.map(async (r) => [r.author, await userLocation(r.author, { token }).catch(() => null)])));
  const payouts = split.map((r) => {
    // Ask on the person's own latest PR, so their reply is on a thread they started.
    const own = prs.filter((p) => r.prs.includes(p.number) && p.author.toLowerCase() === r.author.toLowerCase());
    const location = locations.get(r.author);
    return { handle: r.author, wallet: wallets.get(r.author.toLowerCase()) ?? null, cents: r.cents, prs: r.prs, askPr: own.at(-1)?.number ?? r.prs.at(-1), location, defaultCurrency: currencyFromLocation(location, capped) ?? 'USDT' };
  });
  if (!values.preview) save({ id, repo: values.repo, since: since.toISOString(), budgetCents: limits.budgetCents, createdAt: new Date().toISOString(), payouts });
  for (const p of payouts) console.log(`@${p.handle} $${usd(p.cents)} → ${p.wallet ?? 'NO WALLET (not payable)'} · default ${p.defaultCurrency}${p.location ? ` (${p.location})` : ''} · ask on #${p.askPr}`);
} else if (step === 'ask') {
  const r = load();
  // Offer only currencies the session can pay (it has a cap for) today.
  const session = JSON.parse(readFileSync('session.json', 'utf8'));
  const capped = new Set(session.permissions.spend.filter((s) => s.token).map((s) => s.token.toLowerCase()));
  const currencies = Object.keys(TOKENS).filter((k) => capped.has(TOKENS[k].address.toLowerCase()));
  for (const p of r.payouts.filter((x) => x.wallet)) {
    const body = askComment({ handle: p.handle, usd: usd(p.cents), hours: Number(values.hours), currencies, defaultCurrency: p.defaultCurrency ?? 'USDT', location: p.location });
    if (!values.post) { console.log(`--- ${r.repo}#${p.askPr}\n${body}\n`); continue; }
    if (p.askedAt) { console.log(`@${p.handle}: already asked ${p.askedAt}`); continue; }
    const c = await comment(r.repo, p.askPr, body, { token });
    Object.assign(p, { askedAt: c.created_at, askUrl: c.html_url });
    console.log(`@${p.handle}: asked ${c.html_url}`);
  }
  r.askHours = Number(values.hours);
  save(r);
  if (!values.post) console.log('preview only: add --post to comment');
} else if (step === 'collect') {
  const r = load();
  const payouts = [];
  for (const p of r.payouts.filter((x) => x.wallet)) {
    const all = await prComments(r.repo, p.askPr, { token });
    // An ask posted by hand counts too: the marker identifies it.
    p.askedAt ??= all.find((c) => c.body.includes(MARKER))?.createdAt;
    if (!p.askedAt) throw new Error(`@${p.handle} was never asked on #${p.askPr}`);
    const comments = all.filter((c) => !c.body.includes(MARKER));
    const currency = chosenCurrency(comments, p.handle, p.askedAt);
    const due = new Date(p.askedAt).getTime() + (r.askHours ?? 24) * 3600e3;
    console.log(`@${p.handle}: ${currency ?? (Date.now() < due ? `no reply yet (${p.defaultCurrency ?? 'USDT'} after ${new Date(due).toISOString()})` : `no reply → ${p.defaultCurrency ?? 'USDT'}`)}`);
    payouts.push({ handle: p.handle, wallet: p.wallet, cents: p.cents, currency: currency ?? p.defaultCurrency ?? 'USDT', pr: p.askPr });
  }
  r.askHours ??= 24;
  save(r);
  writeFileSync(`${dir}/plan.json`, JSON.stringify({ round: r.id, repo: r.repo, payouts }, null, 2) + '\n');
  console.log(`wrote ${dir}/plan.json`);
} else {
  throw new Error(`unknown step ${step}`);
}
