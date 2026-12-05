# Live run notes (Task 13)

What the first end-to-end run with Saagii's real Cloudflare and Grok accounts showed. Dated findings, newest last.

## 4 Dec 2026: deploy to a Cloudflare account

- `npm run deploy` on an account with no workers.dev subdomain did not stop to ask. Wrangler 4.171 printed
  "You need to register a workers.dev subdomain" and then registered one by itself, named after the worker
  (`goat-cash-office`). The office came up at `https://goat-cash-office.goat-cash-office.workers.dev`.
- workers.dev subdomains are unique across Cloudflare, so the next member can't get the same name. The lesson has
  members pick their own subdomain in step 1; the setup skill now says what to do if the automatic name is taken.
- Right after the first deploy, HTTPS to the new address failed with an SSL handshake error for a few minutes while
  the certificate was issued. The setup skill now waits for `/api/version` before it sends the test report.
- `wrangler secret bulk <dotenv file>` set all five secrets in one call, after the deploy, without prompts.

## 4 Dec 2026: the first real Grok bot (Lead) connects

- Saagii pasted the self-contained connect message (write `/workspace/goat-office/env`, fetch `report.sh` +
  `card.sh` from GitHub, send `start` then `done`). Both reports reached the office in the same second.
- Bug found and fixed: a `done` with only a `result` left the feed line and the hover card blank. Now a bare `done` or
  `step` falls back to the task title.
