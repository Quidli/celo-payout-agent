// Quidli Connect: GitHub handle → the Celo (EVM) wallet that person chose for
// GitHub. Looking someone up who has no wallet creates one for them.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function lookupGithub(handles, { apiKey, baseUrl = 'https://api.connect.quid.li', attempts = 8, delayMs = 3000 } = {}) {
  if (!apiKey) throw new Error('CONNECT_API_KEY is not set');
  const recipients = handles.map((username) => ({ type: 'github', username }));
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/lookup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', 'x-api-key': apiKey },
      body: JSON.stringify({ recipients }),
      signal: AbortSignal.timeout(60_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Connect /lookup → ${res.status}: ${data.message ?? data.error ?? 'error'}`);
    if (data.status === 'completed') {
      return new Map((data.results ?? []).filter((r) => r.ethWalletAddress).map((r) => [String(r.value).toLowerCase(), r.ethWalletAddress]));
    }
    await sleep(delayMs); // wallets still being provisioned; same payload is safe to retry
  }
  throw new Error('Connect lookup still processing after retries');
}
