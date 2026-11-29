// Contributors pick their payout currency by replying on their PR.
import { TOKENS, tokenKeyFrom } from './tokens.js';

export const MARKER = '<!-- celo-payout-agent:currency-ask -->';

/** `currencies`: the TOKENS keys the agent can pay today (default: all). */
export function askComment({ handle, usd, hours, currencies = Object.keys(TOKENS) }) {
  const options = currencies.map((k) => `\`${k}\` (${TOKENS[k].country})`).join(', ');
  return `${MARKER}
Hi @${handle}, this PR earned you **$${usd}**, paid on Celo to the wallet Quidli Connect has for your GitHub account.

Reply with the currency you want: ${options}.
No reply within ${hours}h → paid in \`USDT\`.`;
}

/**
 * First reply by the PR author, after the ask, that names a supported
 * currency. Comments: [{ author, body, createdAt }], oldest first.
 */
export function chosenCurrency(comments, handle, askedAt) {
  const h = handle.toLowerCase();
  for (const c of comments) {
    if (c.author.toLowerCase() !== h || new Date(c.createdAt) <= new Date(askedAt)) continue;
    for (const word of c.body.replace(/[`*_.,!]/g, ' ').split(/\s+/)) {
      const key = tokenKeyFrom(word);
      if (key) return key;
    }
  }
  return null;
}
