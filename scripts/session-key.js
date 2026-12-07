// The agent's own key. Generated once and kept in the macOS Keychain; prints
// only the public half, which the owner pastes into the owner page to grant it.
//   npm run session-key
import { execFileSync } from 'node:child_process';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const SERVICE = 'celo-payout-agent';
const ACCOUNT = process.env.SESSION_KEY_ACCOUNT ?? 'session-key'; // rotate after a revoke: the old key stays registered

export function loadSessionKey() {
  try {
    return execFileSync('security', ['find-generic-password', '-s', SERVICE, '-a', ACCOUNT, '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let key = loadSessionKey();
  if (!key) {
    key = generatePrivateKey();
    execFileSync('security', ['add-generic-password', '-s', SERVICE, '-a', ACCOUNT, '-w', key]);
  }
  const account = privateKeyToAccount(key);
  console.log(JSON.stringify({ address: account.address, publicKey: account.publicKey }));
}
