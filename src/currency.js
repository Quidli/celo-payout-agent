// Contributors pick their payout currency by replying on their PR.
import { TOKENS, tokenKeyFrom } from './tokens.js';

export const MARKER = '<!-- celo-payout-agent:currency-ask -->';

/** `currencies`: the TOKENS keys the agent can pay today (default: all). */
export function askComment({ handle, usd, hours, currencies = Object.keys(TOKENS), defaultCurrency = 'USDT', location }) {
  const options = currencies.map((k) => `\`${k}\` (${TOKENS[k].country})`).join(', ');
  const local = defaultCurrency !== 'USDT';
  return `${MARKER}
Hi @${handle}, thanks for your recent work here. A payout agent run by [Quidli](https://quid.li) is sending you **$${usd}** on Celo for your merged PRs. We're building an agent that pays open-source contributors on Celo in their local currency, and cNGN's contributors are its first round. It's a small thank-you, with no strings attached.

It goes to the wallet [Quidli Connect](https://connect.quid.li) holds for your GitHub account, so there's nothing you need to do to receive it.

${local
    ? `You'll get it in \`${defaultCurrency}\`, based on the location on your GitHub profile (${location}). Prefer something else? Reply with one of: ${options}.
No reply within ${hours}h → paid in \`${defaultCurrency}\`.`
    : `Want it in a local currency? Reply with one of: ${options}.
No reply within ${hours}h → paid in \`USDT\`.`}`;
}

export const PAID_MARKER = '<!-- celo-payout-agent:paid -->';

/** Posted on the PR once the batch confirms. `amount` is already formatted ("9,700 cNGN"). */
export function paidComment({ handle, usd, amount, wallet, txHash, fallbackFrom }) {
  const note = fallbackFrom ? `\n\nTextile FX had no ${fallbackFrom} quote at payout time, so this went out in USD₮.` : '';
  return `${PAID_MARKER}
@${handle}, paid: **${amount}** ($${usd}) to \`${wallet}\`.
Transaction: https://celoscan.io/tx/${txHash}${note}`;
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
