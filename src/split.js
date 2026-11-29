// Deterministic split of a USD budget across PR authors, plus the rails a
// plan must pass before anything is quoted or paid. Amounts are integer cents.

/**
 * Weight of one person: log-scaled total lines changed, times √(PR count).
 * Logs keep a 500k-line dump from dwarfing real work; √ keeps ten one-line
 * PRs from outscoring one substantial PR.
 */
export function authorWeight(prs) {
  const lines = prs.reduce((s, p) => s + p.additions + p.deletions, 0);
  return (1 + Math.log10(1 + lines)) * Math.sqrt(prs.length);
}

/** "alt=main,alt2=main" → Map(alt → main), lowercased keys. */
export function parseAliases(text = '') {
  return new Map(
    text
      .split(',')
      .filter(Boolean)
      .map((pair) => pair.split('=').map((x) => x.trim()))
      .map(([alt, main]) => [alt.toLowerCase(), main]),
  );
}

/**
 * prs: from mergedPRs(). budgetCents: total. Returns
 * [{ author, prs: [numbers], weight, cents }], largest first. Remainder cents
 * from rounding go to the largest shares.
 */
export function proposeSplit(prs, budgetCents, { aliases = new Map() } = {}) {
  const byAuthor = new Map();
  for (const pr of prs) {
    const name = aliases.get(pr.author.toLowerCase()) ?? pr.author;
    const key = name.toLowerCase();
    const row = byAuthor.get(key) ?? { author: name, prs: [], items: [] };
    row.prs.push(pr.number);
    row.items.push(pr);
    byAuthor.set(key, row);
  }
  const rows = [...byAuthor.values()];
  for (const r of rows) {
    r.weight = authorWeight(r.items);
    delete r.items;
  }
  rows.sort((a, b) => b.weight - a.weight);
  const total = rows.reduce((s, r) => s + r.weight, 0);
  if (!total) return [];
  for (const r of rows) r.cents = Math.floor((budgetCents * r.weight) / total);
  let left = budgetCents - rows.reduce((s, r) => s + r.cents, 0);
  for (let i = 0; left > 0; i = (i + 1) % rows.length, left--) rows[i].cents++;
  return rows;
}

/**
 * Rails, enforced in code. Returns a list of violations; empty means the plan
 * may proceed. The whole plan is rejected on any violation.
 *  - every recipient authored a merged PR in the window
 *  - no one excluded (team, the payer) is paid
 *  - total ≤ budget ≤ maxBudgetCents
 *  - each share within [minCents, maxPerRecipientCents]
 */
export function checkRails(plan, prs, { budgetCents, maxBudgetCents, maxPerRecipientCents, minCents, exclude = [], aliases = new Map() }) {
  const v = [];
  const authors = new Set(prs.map((p) => (aliases.get(p.author.toLowerCase()) ?? p.author).toLowerCase()));
  const excluded = new Set(exclude.map((e) => e.toLowerCase()));
  if (budgetCents > maxBudgetCents) v.push(`budget $${budgetCents / 100} exceeds cap $${maxBudgetCents / 100}`);
  const total = plan.reduce((s, r) => s + r.cents, 0);
  if (total > budgetCents) v.push(`plan total $${total / 100} exceeds budget $${budgetCents / 100}`);
  for (const r of plan) {
    const a = r.author.toLowerCase();
    if (!authors.has(a)) v.push(`@${r.author} has no merged PR in the window`);
    if (excluded.has(a)) v.push(`@${r.author} is excluded`);
    if (r.cents > maxPerRecipientCents) v.push(`@${r.author} share $${r.cents / 100} exceeds per-recipient cap $${maxPerRecipientCents / 100}`);
    if (r.cents < minCents) v.push(`@${r.author} share $${r.cents / 100} is below the $${minCents / 100} minimum (Textile's corridor floor is $1)`);
  }
  return v;
}
