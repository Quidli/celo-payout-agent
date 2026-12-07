// GitHub REST: merged PRs in a window, PR comments, posting comments.
const API = 'https://api.github.com';

async function gh(path, { token, method = 'GET', body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`GitHub ${method} ${path} → ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

/**
 * PRs merged since `since` (Date), oldest first, with size. Bots are skipped.
 * Returns [{ number, title, author, mergedAt, baseRef, additions, deletions, changedFiles, url }].
 */
export async function mergedPRs(repo, since, { token, maxPages = 5 } = {}) {
  const out = [];
  for (let page = 1; page <= maxPages; page++) {
    const batch = await gh(`/repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100&page=${page}`, { token });
    for (const pr of batch) {
      if (!pr.merged_at || new Date(pr.merged_at) < since || pr.user.type === 'Bot') continue;
      out.push(pr);
    }
    if (batch.length < 100 || new Date(batch.at(-1).updated_at) < since) break;
  }
  const detailed = await Promise.all(out.map((pr) => gh(`/repos/${repo}/pulls/${pr.number}`, { token })));
  return detailed
    .map((pr) => ({
      number: pr.number,
      title: pr.title,
      author: pr.user.login,
      mergedAt: pr.merged_at,
      mergedBy: pr.merged_by?.login ?? null,
      baseRef: pr.base.ref,
      additions: pr.additions,
      deletions: pr.deletions,
      changedFiles: pr.changed_files,
      url: pr.html_url,
    }))
    .sort((a, b) => new Date(a.mergedAt) - new Date(b.mergedAt));
}

/** Issue comments on a PR, oldest first: [{ author, body, createdAt }]. */
export async function prComments(repo, number, { token } = {}) {
  const list = await gh(`/repos/${repo}/issues/${number}/comments?per_page=100`, { token });
  return list.map((c) => ({ author: c.user.login, body: c.body, createdAt: c.created_at }));
}

export function comment(repo, number, body, { token }) {
  return gh(`/repos/${repo}/issues/${number}/comments`, { token, method: 'POST', body: { body } });
}

/** A user's public profile location ("Lagos, Nigeria"), or null. */
export async function userLocation(login, { token } = {}) {
  return (await gh(`/users/${encodeURIComponent(login)}`, { token })).location ?? null;
}
