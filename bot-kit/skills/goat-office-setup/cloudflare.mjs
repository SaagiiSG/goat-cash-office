#!/usr/bin/env node
// Finds the member's Cloudflare account and gives it a workers.dev address, so the member never copies an
// Account ID and `npm run deploy` never stops to ask for a subdomain (wrangler would try "goat-cash-office",
// which is taken).
//
//   OUT=$(node cloudflare.mjs '<name>') && eval "$OUT"
//
// Uses CLOUDFLARE_API_TOKEN (the Grok Lead's setup), else the `npx wrangler login` of this computer (Claude Code's
// setup, SETUP.md). Uses CLOUDFLARE_ACCOUNT_ID when it is set. On success it prints two export lines
// (CLOUDFLARE_ACCOUNT_ID, OFFICE_SUBDOMAIN); on failure it prints what to do on stderr and exits 1.
import { execSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const API = 'https://api.cloudflare.com/client/v4'
const NOT_REGISTERED = 10007
const TAKEN = 10031

// Lowercase letters, digits and '-', at most 50 characters, so a 5-character suffix still fits the 63 limit.
export const toSubdomain = (wish) =>
  String(wish ?? '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').slice(0, 50).replace(/^-+|-+$/g, '') || 'goat-office'

// The token of `npx wrangler login` (wrangler refreshes it when it has expired); undefined when not logged in.
export const loginToken = (run = () => execSync('npx wrangler auth token --json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) => {
  try {
    const out = run()
    return JSON.parse(out.slice(out.indexOf('{'))).token || undefined
  } catch {
    return undefined
  }
}

const suffix = () => Math.random().toString(36).slice(2, 6).padEnd(4, '0')
const message = (r) => (r.errors ?? []).map((e) => `${e.message} [code ${e.code}]`).join('; ') || 'no answer'
const has = (r, code) => (r.errors ?? []).some((e) => e.code === code)

export async function prepare({ token, accountId, wish, fetch = globalThis.fetch, random = suffix }) {
  const call = async (path, init = {}) => {
    const res = await fetch(API + path, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } })
    return res.json().catch(() => ({ success: false, errors: [{ code: res.status, message: `HTTP ${res.status}` }] }))
  }

  if (!accountId) {
    const r = await call('/accounts?per_page=50')
    if (!r.success) return { error: `The token did not work: ${message(r)}. Ask the member to make the token again with the link in step 1, and paste it whole.` }
    const accounts = r.result ?? []
    if (accounts.length > 1)
      return { error: `This token sees ${accounts.length} Cloudflare accounts:\n${accounts.map((a) => `  ${a.name}: ${a.id}`).join('\n')}\nAsk the member which one is theirs, then run this again with CLOUDFLARE_ACCOUNT_ID='<its id>' in front.` }
    if (accounts.length === 0)
      return { error: "The token can't list the account. Ask the member for the Account ID (dash.cloudflare.com → Workers & Pages, right side), then run this again with CLOUDFLARE_ACCOUNT_ID='<id>' in front." }
    accountId = accounts[0].id
  }

  const path = `/accounts/${accountId}/workers/subdomain`
  const current = await call(path)
  if (current.success && current.result?.subdomain) return { accountId, subdomain: current.result.subdomain }
  if (!has(current, NOT_REGISTERED)) return { error: `Could not read the workers.dev address: ${message(current)}. The token may be missing "Workers Scripts: Edit"; ask the member to make it again with the link in step 1.` }

  const base = toSubdomain(wish)
  for (const name of [base, `${base}-${random()}`, `${base}-${random()}`]) {
    const made = await call(path, { method: 'PUT', body: JSON.stringify({ subdomain: name }) })
    if (made.success) return { accountId, subdomain: made.result?.subdomain ?? name }
    if (!has(made, TAKEN)) return { error: `Could not register ${name}.workers.dev: ${message(made)}` }
  }
  return { error: `Every name tried for ${base}.workers.dev is taken. Run this again with a different name.` }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const token = process.env.CLOUDFLARE_API_TOKEN || loginToken()
  if (!token) {
    console.error('No Cloudflare login. Claude Code: run `npx wrangler login` first (SETUP.md step 2). Grok Lead: export the token from step 1 first.')
    process.exit(1)
  }
  const out = await prepare({ token, accountId: process.env.CLOUDFLARE_ACCOUNT_ID, wish: process.argv[2] }).catch((e) => ({ error: `Cloudflare did not answer: ${e.message}` }))
  // The output is eval'd, so only print values in Cloudflare's own shapes.
  if (!out.error && !(/^[0-9a-f]{32}$/.test(out.accountId) && /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(out.subdomain)))
    out.error = `Unexpected account id or address from Cloudflare: ${out.accountId} ${out.subdomain}`
  if (out.error) {
    console.error(out.error)
    process.exit(1)
  }
  console.log(`export CLOUDFLARE_ACCOUNT_ID='${out.accountId}'\nexport OFFICE_SUBDOMAIN='${out.subdomain}'`)
}
