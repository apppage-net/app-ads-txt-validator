// app-ads-txt-validator: fetch and validate a mobile app developer's
// app-ads.txt the way ad networks (AdMob, AppLovin, Unity, ...) read it,
// following IAB Tech Lab app-ads.txt 1.0. No dependencies; Node 18+.

export const GOOGLE_CERT_ID = 'f08c47fec0942fa0';
const MAX_BYTES = 512 * 1024;
const VARIABLES = new Set(['contact', 'subdomain', 'inventorypartnerdomain', 'ownerdomain', 'managerdomain']);
const DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
// Second-level labels that act as public suffixes under a country code
// (example.co.uk, example.com.tr). Not the full Public Suffix List, but it
// covers the developer websites seen in app stores.
const SECOND_LEVEL = new Set(['co', 'com', 'net', 'org', 'gov', 'edu', 'ac', 'or', 'ne', 'go', 'gen', 'biz', 'info', 'web']);

/** "sub.example.com" for "https://sub.example.com/apps", or null. */
export function host(website) {
  let s = String(website ?? '').trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    const h = new URL(s).hostname.toLowerCase().replace(/\.$/, '');
    return DOMAIN.test(h) ? h : null;
  } catch {
    return null;
  }
}

/** "example.com" for "https://www.example.com/apps" (crawlers look there), or null. */
export function rootDomain(website) {
  const h = host(website);
  if (!h) return null;
  const parts = h.split('.');
  if (parts.length <= 2) return h;
  const tld = parts[parts.length - 1];
  const sld = parts[parts.length - 2];
  const keep = tld.length === 2 && SECOND_LEVEL.has(sld) ? 3 : 2;
  return parts.slice(-keep).join('.');
}

/** "pub-1234567890123456" from a publisher id or an AdMob app id, or null. */
export function normalizePubId(input) {
  const m = /pub-(\d{16})/.exec(String(input ?? ''));
  return m ? 'pub-' + m[1] : null;
}

function problem(line, text, level, message) {
  return { line, text: String(text).slice(0, 200), level, message };
}

/**
 * Validates the text of an app-ads.txt file. pubId (optional) is your AdMob
 * publisher id; expect (optional) is a list of records that must be present,
 * e.g. ["google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0"].
 */
export function validate(text, { pubId = null, expect = [] } = {}) {
  pubId = normalizePubId(pubId);
  const lines = String(text ?? '').replace(/﻿/g, '').split(/\r?\n/);
  const problems = [];
  const seen = new Set();
  const systems = new Map();
  let records = 0, direct = 0, reseller = 0, hasGoogle = false, pubLine = null;

  lines.forEach((raw, i) => {
    const n = i + 1;
    const line = raw.split('#')[0].trim();
    if (!line) return;
    const eq = line.indexOf('=');
    if (eq > 0 && !line.includes(',')) {
      const key = line.slice(0, eq).trim().toLowerCase();
      if (!VARIABLES.has(key)) {
        problems.push(problem(n, raw, 'warning', `Unknown variable "${key}". Valid ones are CONTACT, SUBDOMAIN, INVENTORYPARTNERDOMAIN, OWNERDOMAIN and MANAGERDOMAIN.`));
      }
      return;
    }
    const f = line.split(',').map((x) => x.trim());
    if (f.length < 3) {
      problems.push(problem(n, raw, 'error', 'A record needs at least three comma-separated fields: ad system domain, account ID, DIRECT or RESELLER.'));
      return;
    }
    if (f.length > 4) {
      problems.push(problem(n, raw, 'error', 'Too many fields. Use at most four: domain, account ID, relationship, certification ID.'));
      return;
    }
    const sys = f[0].toLowerCase();
    const account = f[1];
    const rel = f[2].toUpperCase();
    let ok = true;
    if (!DOMAIN.test(sys)) {
      problems.push(problem(n, raw, 'error', `"${f[0]}" isn't a valid ad system domain (for example google.com).`));
      ok = false;
    }
    if (!account) {
      problems.push(problem(n, raw, 'error', 'The account ID is empty.'));
      ok = false;
    }
    if (rel !== 'DIRECT' && rel !== 'RESELLER') {
      problems.push(problem(n, raw, 'error', `The relationship must be DIRECT or RESELLER, not "${f[2]}".`));
      ok = false;
    }
    if (!ok) return;
    records++;
    if (rel === 'DIRECT') direct++; else reseller++;
    const sysKey = sys.startsWith('www.') ? sys.slice(4) : sys;
    const counts = systems.get(sysKey) ?? { domain: sysKey, direct: 0, reseller: 0 };
    counts[rel === 'DIRECT' ? 'direct' : 'reseller']++;
    systems.set(sysKey, counts);
    const key = `${sys},${account.toLowerCase()},${rel}`;
    if (seen.has(key)) problems.push(problem(n, raw, 'warning', 'Duplicate record.'));
    seen.add(key);
    if (sys === 'google.com') {
      hasGoogle = true;
      if (!/^pub-\d{16}$/.test(account)) {
        problems.push(problem(n, raw, 'error', 'Google\'s account ID must look like pub-0000000000000000 ("pub-" and 16 digits), without "ca-app-".'));
      }
      if (f.length === 4 && f[3].toLowerCase() !== GOOGLE_CERT_ID) {
        problems.push(problem(n, raw, 'warning', `Google's certification ID is ${GOOGLE_CERT_ID}.`));
      }
      if (pubId && account.toLowerCase() === pubId) {
        pubLine ??= n;
        if (rel !== 'DIRECT') problems.push(problem(n, raw, 'warning', 'Your own AdMob account should be listed as DIRECT.'));
      }
    }
  });

  const missing = [];
  for (const want of expect) {
    const w = String(want).split(',').map((x) => x.trim());
    if (w.length < 3) continue;
    const key = `${w[0].toLowerCase()},${w[1].toLowerCase()},${w[2].toUpperCase()}`;
    if (!seen.has(key)) missing.push(want);
  }
  for (const m of missing) problems.push(problem(0, m, 'error', `Expected record not found: ${m}`));
  if (pubId && pubLine === null) {
    problems.push(problem(0, '', 'error', `Your AdMob publisher ID ${pubId} isn't listed. Add: google.com, ${pubId}, DIRECT, ${GOOGLE_CERT_ID}`));
  }
  if (records === 0) problems.unshift(problem(0, '', 'error', 'The file has no valid records.'));

  return {
    lines: lines.length,
    records,
    direct,
    reseller,
    hasGoogle,
    pubId,
    pubFound: pubId ? pubLine !== null : null,
    pubLine,
    missing,
    systems: [...systems.values()],
    problems,
    valid: !problems.some((p) => p.level === 'error'),
  };
}

async function fetchText(url, timeoutMs) {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'app-ads-txt-validator (+https://github.com/apppage-net/app-ads-txt-validator)' },
  });
  const reader = res.body?.getReader();
  const chunks = [];
  let size = 0, truncated = false;
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) { truncated = true; await reader.cancel(); break; }
      chunks.push(value);
    }
  }
  const body = Buffer.concat(chunks).toString('utf8');
  return { status: res.status, finalUrl: res.url || url, contentType: res.headers.get('content-type') ?? '', body, truncated };
}

function looksHtml(r) {
  const head = r.body.slice(0, 200).trim().toLowerCase();
  return r.contentType.toLowerCase().includes('text/html') || head.startsWith('<!doctype') || head.startsWith('<html');
}

/**
 * Looks up an app's developer website from its Google Play package name or
 * App Store id, through AppPage.net's public MCP server (no key needed,
 * 50 lookups a day per IP).
 */
export async function developerWebsite(appId, { timeoutMs = 15000 } = {}) {
  const res = await fetch('https://apppage.net/mcp', {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_app', arguments: { app_id: String(appId) } } }),
  });
  const data = await res.json();
  const content = data?.result?.content?.[0]?.text;
  if (data?.result?.isError || !content) throw new Error(`App not found: ${appId}`);
  const app = JSON.parse(content);
  if (!app.developer_website) {
    throw new Error(`${app.title ?? appId} has no developer website in its store listing. Ad networks look for app-ads.txt there, so add one in the Play Console or App Store Connect first.`);
  }
  return { website: app.developer_website, title: app.title, store: app.store };
}

/**
 * Fetches app-ads.txt for a developer website and validates it. Tries the
 * website's own host, then its root domain, HTTPS before HTTP.
 */
export async function check(website, { pubId = null, expect = [], timeoutMs = 15000 } = {}) {
  const h = host(website);
  const root = rootDomain(website);
  if (!h || !root) throw new Error(`Not a usable website: ${website}`);
  const hosts = h === root ? [root] : [h, root];
  let best = null, url = `https://${hosts[0]}/app-ads.txt`, domain = hosts[0], lastError = null;
  search:
  for (const hh of hosts) {
    for (const u of [`https://${hh}/app-ads.txt`, `http://${hh}/app-ads.txt`]) {
      try {
        const r = await fetchText(u, timeoutMs);
        const good = r.status === 200 && !looksHtml(r);
        if (!best || good) { best = r; url = u; domain = hh; }
        if (good) break search;
        if (r.status === 200) break;
      } catch (e) {
        lastError = e;
      }
    }
  }
  const out = { website, checked: hosts, domain, url };
  if (!best) {
    return { ...out, found: false, valid: false, reason: `Couldn't connect to ${hosts.join(' or ')}${lastError ? ` (${lastError.cause?.code ?? lastError.message})` : ''}. Check that the website is online and uses HTTPS.` };
  }
  Object.assign(out, { finalUrl: best.finalUrl, status: best.status, contentType: best.contentType });
  if (best.status !== 200) {
    return { ...out, found: false, valid: false, reason: `https://${domain}/app-ads.txt returned HTTP ${best.status}. The file must be reachable at the root of your domain.` };
  }
  if (looksHtml(best)) {
    return { ...out, found: false, valid: false, reason: 'The URL returns an HTML page instead of a text file. Many site builders show their 404 page here; upload app-ads.txt as a plain text file.' };
  }
  const result = validate(best.body, { pubId, expect });
  if (!best.contentType.toLowerCase().startsWith('text/plain')) {
    result.problems.unshift(problem(0, '', 'warning', `The server sends Content-Type "${best.contentType || 'none'}". It should be text/plain.`));
  }
  const endHost = new URL(best.finalUrl).hostname;
  if (endHost !== domain && rootDomain(endHost) !== domain && rootDomain(endHost) !== rootDomain(domain)) {
    result.problems.unshift(problem(0, '', 'warning', `The file redirects to another domain (${endHost}). Crawlers only follow one redirect outside the original domain; host the file on ${domain} itself.`));
  }
  return { ...out, found: true, truncated: best.truncated, ...result };
}
