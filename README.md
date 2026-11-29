# celo-payout-agent

An agent that pays open-source contributors on Celo, in the currency each of them chooses.

It reads a repo's recently merged PRs and splits a USD budget between their authors. It asks each author on their PR which currency they want: USD₮, cNGN, wARS, wBRL, wMXN, wCOP or IDRX. Then it converts on [Textile FX](https://textilecredit.com) and pays everyone in one transaction.

- Payments go from an [Altana](https://altana.network) smart agentic wallet, under a session key the owner grants: a spend cap, a contract allowlist and an expiry, all enforced onchain and revocable in one transaction.
- The agent finds each author's wallet from their GitHub username with [Quidli Connect](https://connect.quid.li).

Built for Celo's *Agents Open for Business* hackathon (Stablecoin Corridors and Altana tracks). The code in this repo was written during the hackathon. The rails design follows our earlier [contributor-payout](https://github.com/justinquidli/contributor-payout) agent (Base, Runtime NYC).

## Flow

```
merged PRs ─► split proposed ─► rails check ─► Connect: github → 0x…
          ─► ask on each PR: "which currency?" (no reply → USD₮)
          ─► Textile FX firm quotes (taker = Altana wallet)
          ─► one Altana batch: approve + swaps + transfers, ERC-8021 tagged
          ─► comment the tx on each PR
```

## Status

- [x] Celo token table, Textile FX client, live quotes (`npm run quote -- 5`)
- [x] Connect GitHub lookup
- [x] Currency choice by PR reply
- [x] PR fetch, split and rails (`scripts/dry-run.js`)
- [x] Altana passkey wallet + session key (caps, allowlist, expiry), owner page at https://quidli.github.io/celo-payout-agent/
- [x] Batch execution: firm Textile quotes checked, one tagged Altana batch (`scripts/pay.js`, dry run by default)
- [x] Round flow: propose → ask on PRs → collect replies (`scripts/round.js`)
- [x] ERC-8021 tag on every agent tx (Altana `appCode`) and on each Textile swap
- [ ] First live swap
- [ ] ERC-8004 agent registration (owner page button) (+ Self Agent ID)

## Running a round

```bash
node --env-file=.env scripts/round.js propose cngn-1 --repo wrappedcbdc/stablecoin-cngn --budget 10 --alias ayoseunconvexity=Ayoseun
node --env-file=.env scripts/round.js ask cngn-1 --post      # comments on each recipient's PR
node --env-file=.env scripts/round.js collect cngn-1         # after the reply window
node --env-file=.env scripts/pay.js rounds/cngn-1/plan.json  # dry run; --send to pay
```

Textile only takes firm-quote requests from the wallet's owner key (the wallet accepts the agent key's signatures only from approved verifiers), so the owner signs off each round on the owner page. That sign-off lets the agent get quotes for 12 hours. It moves no money and doesn't raise the key's limits.

## Setup

```bash
cp .env.example .env
npm install
npm test
```

Node ≥ 20.6.
