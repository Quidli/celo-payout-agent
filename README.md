# celo-payout-agent

An agent that pays open-source contributors on Celo, in the currency each of them picks.

It reads a repo's recently merged PRs, splits a USD budget between their authors, and asks each author on their PR which currency they want: USD₮, cNGN, IDRX, wARS or wBRL. Then it converts on [Textile FX](https://textilecredit.com) and pays everyone in one transaction.

- **Owner-set limits, enforced onchain.** Payments go from an [Altana](https://altana.network) wallet the owner controls with a passkey. The agent holds only a session key with a daily cap per token, a contract allowlist and an expiry. The owner revokes it in one transaction from the [owner page](https://quidli.github.io/celo-payout-agent/).
- **No wallet setup for recipients.** The agent finds each author's wallet from their GitHub username with [Quidli Connect](https://connect.quid.li).
- **Local currency, real FX.** Swaps are firm Textile FX quotes, taken by the agent's wallet and checked before they run.

Built for Celo's *Agents Open for Business* hackathon (Stablecoin Corridors and Altana tracks). All code here was written during the hackathon. The split and rails design follows our earlier [contributor-payout](https://github.com/justinquidli/contributor-payout) agent on Base.

## Onchain

| | |
|---|---|
| Agent wallet (Altana) | [`0xe4F14E4D88835Fc82d70DAc683bF42E2aa3dF91C`](https://celoscan.io/address/0xe4F14E4D88835Fc82d70DAc683bF42E2aa3dF91C) |
| ERC-8004 identity | agent [#10182](https://celoscan.io/token/0x8004A169FB4a3325136EB29fA0ceB6D2e539a432?a=10182) |
| ERC-8021 tag | `celo_6f7b4949e4e3` on every agent transaction (as `altana,celo_6f7b4949e4e3`) and on each Textile swap call |
| First live swap | [$1 USD₮ → 1,441.37 cNGN](https://celoscan.io/tx/0x735b997d09fe8e2eb268bbb71d4815e195c769fb9579e7f373384d7dbe1d2f71) |
| First round | [$10 to two cNGN contributors](https://celoscan.io/tx/0xdbeaaa9c7ce456236c3775dcc80d2046938936d4aa36ffeb0fd52a510ed6515f) (receipts on [#77](https://github.com/wrappedcbdc/stablecoin-cngn/pull/77), [#75](https://github.com/wrappedcbdc/stablecoin-cngn/pull/75)) |
| Revoke | [agent key revoked](https://celoscan.io/tx/0xa37068dc7c11bbae6c335e0a387dc41c1894b538ceb58382485da3dcecf8f425) |

## How a round works

```
merged PRs ─► split ─► rails check ─► Connect: GitHub → wallet
          ─► ask on each PR: "which currency?" (no reply in 24h → USD₮)
          ─► owner signs off the round (passkey)
          ─► Textile FX firm quotes, checked
          ─► one tagged Altana batch: approve + swaps + transfers
```

**Rails** (`src/split.js`): the split is refused if anyone without a merged PR is paid, an excluded person is paid, the total passes the budget, one share passes the per-person cap, or a share is under the minimum. Alternate accounts can be merged into one person (`--alias`).

**Quote checks** (`src/pay.js`): a quote is refused if it names another taker, swaps through any contract but Textile's reactor, charges over 0.1%, gives more than 2% under Textile's indicative price, or has expired. The person is then paid in USD₮ (or the run stops, with `--strict`).

**Limits**: before signing, the agent checks each token's outflow against the session's daily caps and the wallet's balance. The wallet enforces the same caps and allowlist onchain regardless.

**Gas**: Altana's relay submits the wallet's transactions and charges the wallet for gas in CELO, out of the session's CELO cap.

**Owner sign-off**: Textile wants a signature from the taker wallet before a firm quote. The wallet accepts the agent key's signatures only from verifier contracts the owner approved, so the owner signs Textile's proof with the passkey instead. It lets the agent get quotes for 12 hours, and moves no money.

**Updated after the first round:** the default currency now comes from each recipient's GitHub location ("Lagos, Nigeria" → cNGN), stated in the ask, and the recipient can reply to change it. In the first round the default was USD₮; neither recipient replied, so no swap ran, though both list Nigeria. Unknown or ambiguous locations still default to USD₮.

## Running a round

```bash
node --env-file=.env scripts/round.js propose cngn-1 --repo wrappedcbdc/stablecoin-cngn --budget 10 --alias ayoseunconvexity=Ayoseun
node --env-file=.env scripts/round.js ask cngn-1 --post        # comments on each recipient's PR
node --env-file=.env scripts/round.js collect cngn-1           # after the reply window → rounds/cngn-1/plan.json
node --env-file=.env scripts/pay.js rounds/cngn-1/plan.json    # dry run
node --env-file=.env scripts/pay.js rounds/cngn-1/plan.json --send --comment   # pays, then posts the tx on each PR
node --env-file=.env scripts/check-session.js                  # is the agent key live? (fails after a revoke)
```

The owner page (`docs/`, served by GitHub Pages) creates the passkey wallet, grants and revokes the agent key, registers the ERC-8004 identity, and signs off rounds. `npm run session-key` creates the agent key in the macOS Keychain and prints only its public half. `npm run caps` refreshes the daily caps per token from Textile's rates.

## Setup

```bash
cp .env.example .env   # CONNECT_API_KEY, GITHUB_TOKEN, ATTRIBUTION_CODE
npm install
npm test
```

Node ≥ 20.6. `session.json` (from the owner page) and `signoff.json` (per round) stay local.
