// Proves the granted key works: a tagged 0-amount USD₮ transfer from the Altana wallet, sent by the agent key.
//   node --env-file=.env scripts/check-session.js
import { readFileSync } from 'node:fs';
import { encodeFunctionData, erc20Abi } from 'viem';
import { createClient, CELO, signerFromPrivateKey, deserializeSession } from '@altananetwork/sdk';
import { TOKENS } from '../src/tokens.js';
import { loadSessionKey } from './session-key.js';

const client = createClient({ chains: [CELO], appCode: process.env.ATTRIBUTION_CODE });
const session = deserializeSession(JSON.parse(readFileSync('session.json', 'utf8')), signerFromPrivateKey(loadSessionKey()));
const data = encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [session.walletAddress ?? JSON.parse(readFileSync('session.json', 'utf8')).walletAddress, 0n] });
const res = await client.execute({ session, calls: [{ to: TOKENS.USDT.address, value: 0n, data }] });
console.log(JSON.stringify(res, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
