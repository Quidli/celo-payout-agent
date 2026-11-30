// Is the agent's key still live? Sends a tagged 0-amount USD₮ transfer from the
// Altana wallet with the agent key. Before a revoke it confirms; after one, the
// wallet refuses it. Used in the demo right after the owner revokes.
//   node --env-file=.env scripts/check-session.js
import { readFileSync } from 'node:fs';
import { encodeFunctionData, erc20Abi } from 'viem';
import { createClient, CELO, signerFromPrivateKey, deserializeSession } from '@altananetwork/sdk';
import { TOKENS } from '../src/tokens.js';
import { loadSessionKey } from './session-key.js';

const sj = JSON.parse(readFileSync('session.json', 'utf8'));
const client = createClient({ chains: [CELO], appCode: process.env.ATTRIBUTION_CODE });
const session = deserializeSession(sj, signerFromPrivateKey(loadSessionKey()));
const data = encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [sj.walletAddress, 0n] });

console.log(`agent key ${session.signer?.address ?? ''} → wallet ${sj.walletAddress}: sending a 0 USD₮ transfer…`);
try {
  const res = await client.execute({ session, calls: [{ to: TOKENS.USDT.address, value: 0n, data }], feeToken: '0x0000000000000000000000000000000000000000' });
  console.log(`✓ key is live: ${res.status} https://celoscan.io/tx/${res.transactionHash}`);
} catch (e) {
  console.log(`✗ refused: ${e.message.split('\n')[0]}`);
  process.exitCode = 1;
}
