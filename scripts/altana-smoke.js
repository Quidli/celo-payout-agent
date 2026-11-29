// Mainnet smoke test of the Altana flow with a throwaway private-key admin:
//   create → (fund with a little CELO) → grant → allowed call → blocked call → revoke → call after revoke
// The real wallet uses a passkey admin (owner page); this only de-risks the SDK.
//   node scripts/altana-smoke.js <state.json> create|quote|grant|exec|revoke
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { encodeFunctionData, erc20Abi } from 'viem';
import { generatePrivateKey } from 'viem/accounts';
import { createClient, CELO, signerFromPrivateKey, serializeSession, deserializeSession, formatQuoteLine } from '@altananetwork/sdk';
import { TOKENS } from '../src/tokens.js';

const [statePath, step] = process.argv.slice(2);
if (!statePath || !step) throw new Error('usage: altana-smoke.js <state.json> create|quote|grant|exec|revoke');
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {};
const save = () => writeFileSync(statePath, JSON.stringify(state, null, 2), { mode: 0o600 });
const json = (x) => JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2);

const client = createClient({ chains: [CELO], appCode: process.env.ATTRIBUTION_CODE || undefined, agentIdentity: false });
const admin = () => signerFromPrivateKey(state.adminKey);
const wallet = () => ({ address: state.wallet });
const sessionSigner = () => signerFromPrivateKey(state.sessionKey);
const USDT = TOKENS.USDT.address;
const zeroTransfer = (token) => ({ to: token, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [state.wallet, 0n] }) });

const permissions = {
  calls: [{ to: USDT }],
  spend: [{ token: USDT, limit: 1_000_000n, period: 'day' }], // 1 USD₮/day
};

if (step === 'create') {
  state.adminKey ??= generatePrivateKey();
  state.sessionKey ??= generatePrivateKey();
  const w = await client.createWallet({ signer: admin() });
  state.wallet = w.address;
  save();
  console.log('wallet', w.address);
} else if (step === 'quote') {
  const q = await client.quoteGrantSession({ wallet: wallet(), signer: admin(), sessionSigner: sessionSigner(), permissions, expiry: Math.floor(Date.now() / 1000) + 3600 });
  console.log(json(q));

} else if (step === 'grant') {
  const res = await client.grantSession({ wallet: wallet(), signer: admin(), sessionSigner: sessionSigner(), permissions, expiry: Math.floor(Date.now() / 1000) + 3600 });
  state.session = serializeSession(res);
  save();
  console.log('granted', res.transactionHash, json(res.legs ?? res.status));
} else if (step === 'exec') {
  const session = deserializeSession(state.session, sessionSigner());
  try {
    const ok = await client.execute({ session, calls: [zeroTransfer(USDT)] });
    console.log('allowed call (USD₮ transfer of 0):', ok.transactionHash ?? json(ok));
  } catch (e) {
    console.log('allowed call FAILED:', e.message);
  }
  try {
    const bad = await client.execute({ session, calls: [zeroTransfer(TOKENS.cNGN.address)] });
    console.log('blocked call UNEXPECTEDLY went through:', bad.transactionHash ?? json(bad));
  } catch (e) {
    console.log('blocked call (cNGN, not allowlisted) rejected:', e.message.split('\n')[0]);
  }
} else if (step === 'revoke') {
  const res = await client.revokeSession({ wallet: wallet(), signer: admin(), session: state.session.publicKey });
  console.log('revoked', res.transactionHash, json(res.status));
} else {
  throw new Error(`unknown step ${step}`);
}
