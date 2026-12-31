// Turns a short-lived Graph API Explorer token into the two values SpotBot needs,
// tests them, and saves them to backend/.env.
//
//   node backend/scripts/instagram-token.mjs
//
// It asks for the App ID, App Secret and short token. The secret values are
// typed hidden, are only sent to graph.facebook.com, and are never printed.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const GRAPH = 'https://graph.facebook.com/v23.0'; // same default as META_GRAPH_API_VERSION
const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));
const TEST_ACCOUNT = 'nike';

let hidden = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();

// Asks again (without showing the value) until `pattern` matches
async function ask(label, { secret = false, pattern, hint } = {}) {
  process.stdout.write(`${label}${secret ? ' (paste karo, dikhega nahi)' : ''}: `);
  hidden = secret;
  const { value } = await lines.next();
  hidden = false;
  if (secret) process.stdout.write('\n');
  const answer = (value ?? '').trim();
  if (value === undefined) throw new Error(`${label} nahi mila. Script dobara chalao.`);
  if (!pattern.test(answer)) {
    console.log(`  Ye sahi nahi lag raha (${answer.length} characters mile). ${hint}`);
    return ask(label, { secret, pattern, hint });
  }
  return answer;
}

async function graph(path, params) {
  const url = new URL(`${GRAPH}/${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const res = await fetch(url);
  const body = await res.json();
  if (body.error) throw new Error(`Meta: ${body.error.message} (code ${body.error.code})`);
  return body;
}

const PAGE_FIELDS = 'name,access_token,instagram_business_account{id,username}';

// me/accounts leaves out Pages owned by a business portfolio unless the token
// has business_management. The token still records which Pages were ticked in
// the popup, so fall back to reading those directly by ID.
async function findPages(userToken, appToken) {
  const { data: listed = [] } = await graph('me/accounts', { fields: PAGE_FIELDS, access_token: userToken });
  if (listed.length > 0) return listed;

  const { data: info } = await graph('debug_token', { input_token: userToken, access_token: appToken });
  const granted = info.granular_scopes ?? [];
  const pageIds = new Set(
    granted.filter((g) => g.scope.startsWith('pages_')).flatMap((g) => g.target_ids ?? []),
  );
  console.log(`    Permissions: ${(info.scopes ?? []).join(', ') || 'koi nahi'}`);
  console.log(`    Popup mein tick kiye Pages: ${[...pageIds].join(', ') || 'koi nahi'}`);

  const pages = [];
  for (const id of pageIds) {
    try {
      pages.push(await graph(id, { fields: PAGE_FIELDS, access_token: userToken }));
    } catch (error) {
      console.log(`    Page ${id} nahi khula. ${error.message}`);
    }
  }
  return pages.filter((page) => page.access_token);
}

function saveToEnv(values) {
  let text = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : '';
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`;
    const existing = new RegExp(`^${key}=.*$`, 'm');
    if (existing.test(text)) text = text.replace(existing, () => line);
    else text = `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`;
  }
  writeFileSync(ENV_FILE, text);
}

async function main() {
  const appId = await ask('App ID', { pattern: /^\d+$/, hint: 'App ID sirf numbers hota hai.' });
  const appSecret = await ask('App Secret', {
    secret: true,
    pattern: /^[0-9a-f]{32}$/i,
    hint: 'App Secret 32 characters ka hota hai (0-9, a-f). Pehle Show dabao, phir copy karo.',
  });
  const shortToken = await ask('Access Token (EAA...)', {
    secret: true,
    pattern: /^EAA[A-Za-z0-9]+$/,
    hint: 'Token EAA se shuru hota hai. Explorer ke copy icon se copy karo.',
  });

  console.log('\n1/4 Long-lived token le rahe hain...');
  const { access_token: userToken } = await graph('oauth/access_token', {
    grant_type: 'fb_exchange_token',
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: shortToken,
  });

  console.log('2/4 Page aur Instagram account dhoondh rahe hain...');
  const pages = await findPages(userToken, `${appId}|${appSecret}`);
  const linked = pages.filter((page) => page.instagram_business_account);
  if (linked.length === 0) {
    throw new Error(
      pages.length === 0
        ? 'Token ko koi Page nahi dikh raha. Token dobara banao aur popup mein Page tick karo.'
        : `Page mila (${pages.map((p) => p.name).join(', ')}) par usse Instagram linked nahi dikh raha.`,
    );
  }
  if (linked.length > 1) {
    throw new Error(
      `Ek se zyada linked Page mile (${linked.map((p) => p.name).join(', ')}). Token mein sirf ek Page tick karo.`,
    );
  }
  const [page] = linked;
  const { id: accountId, username } = page.instagram_business_account;
  console.log(`    Page: ${page.name} | Instagram: @${username} | ID: ${accountId}`);

  // The Page token doesn't expire, so prefer it. Meta's docs only promise that
  // Business Discovery works with a User token (~60 days), so fall back to that.
  console.log(`3/4 @${TEST_ACCOUNT} pe test kar rahe hain...`);
  const discover = (token) =>
    graph(accountId, {
      fields: `business_discovery.username(${TEST_ACCOUNT}){followers_count,media.limit(3){id,like_count,comments_count}}`,
      access_token: token,
    });
  let token = page.access_token;
  let result;
  try {
    result = await discover(token);
  } catch (pageTokenError) {
    console.log(`    Page token se nahi hua (${pageTokenError.message}). User token try kar rahe hain...`);
    token = userToken;
    result = await discover(token);
  }
  console.log(`    @${TEST_ACCOUNT}: ${result.business_discovery.followers_count.toLocaleString('en-US')} followers`);

  console.log('4/4 Token ki expiry check kar rahe hain...');
  const { data: info } = await graph('debug_token', {
    input_token: token,
    access_token: `${appId}|${appSecret}`,
  });
  const date = (seconds) => new Date(seconds * 1000).toDateString();
  console.log(`    Token: ${info.expires_at ? `${date(info.expires_at)} ko expire hoga` : 'expire nahi hoga'}`);
  if (info.data_access_expires_at) {
    console.log(`    Data access: ${date(info.data_access_expires_at)} tak`);
  }


  saveToEnv({ INSTAGRAM_ACCESS_TOKEN: token, INSTAGRAM_BUSINESS_ACCOUNT_ID: accountId });
  console.log('\nHO GAYA! Dono values backend/.env mein save ho gayi.');
  console.log(`INSTAGRAM_BUSINESS_ACCOUNT_ID = ${accountId}`);

  if (process.platform === 'win32') {
    try {
      execFileSync('clip', { input: token });
      console.log('INSTAGRAM_ACCESS_TOKEN copy ho gaya hai. Render mein Ctrl+V karo.');
    } catch {
      console.log('INSTAGRAM_ACCESS_TOKEN backend/.env se copy karo.');
    }
  }
}

main()
  .catch((error) => {
    console.error(`\nERROR: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
