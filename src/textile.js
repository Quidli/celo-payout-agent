// Textile FX RFQ client (https://api.textilecredit.com/v2). No API key: a firm
// quote is bound to `taker`, proven by an EIP-712 TakerControl signature.
// Smart-account takers (ERC-1271) are accepted.
import { CELO_CHAIN_ID } from './tokens.js';

const BASE = 'https://api.textilecredit.com/v2';

async function call(method, path, body, { claimToken } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      accept: 'application/json',
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(claimToken ? { authorization: `Bearer ${claimToken}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    // firm requests can block up to ~70s server-side on a cold corridor
    signal: AbortSignal.timeout(75_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = json.error ?? {};
    throw new Error(`Textile ${method} ${path} → ${res.status}: ${e.code ?? ''} ${e.message ?? ''}`.trim());
  }
  return json.data ?? json;
}

/** Indicative price; nothing is reserved. Amounts are atomic-unit strings. */
export function preview({ sellToken, buyToken, sellAmount, buyAmount }) {
  return call('POST', '/rfq/preview', { chainId: CELO_CHAIN_ID, sellToken, buyToken, sellAmount, buyAmount });
}

/**
 * Firm, taker-bound quote. `takerProof` = { nonce, issuedAt, signature } from
 * signTakerProof(). Returns the quote with approval + swap calldata and a
 * one-time claimToken.
 */
export function requestQuote({ sellToken, buyToken, sellAmount, buyAmount, taker, takerProof }) {
  return call('POST', '/rfq/request', { chainId: CELO_CHAIN_ID, sellToken, buyToken, sellAmount, buyAmount, taker, takerProof });
}

/** Report the settlement tx so Textile can track the fill. */
export function submit(id, txHash, claimToken) {
  return call('POST', `/rfq/${id}/submit`, { txHash }, { claimToken });
}

export function status(id, claimToken) {
  return call('GET', `/rfq/${id}`, null, { claimToken });
}

/** EIP-712 typed data for the TakerControl proof. Sign with the taker wallet. */
export function takerProofTypedData({ taker, nonce, issuedAt }) {
  return {
    domain: { name: 'Textile Taker Control', version: '1', chainId: CELO_CHAIN_ID },
    types: {
      TakerControl: [
        { name: 'taker', type: 'address' },
        { name: 'chainId', type: 'uint256' },
        { name: 'nonce', type: 'bytes32' },
        { name: 'issuedAt', type: 'uint256' },
      ],
    },
    primaryType: 'TakerControl',
    message: { taker, chainId: BigInt(CELO_CHAIN_ID), nonce, issuedAt: BigInt(issuedAt) },
  };
}
