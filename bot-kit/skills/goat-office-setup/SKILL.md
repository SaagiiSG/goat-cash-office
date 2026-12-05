---
name: goat-office-setup
description: Install, connect or update the member's GOAT Cash Office on their own free Cloudflare account. Use when the member says "оффисоо суулга", "оффис холбо", "install the office", "оффисоо шинэчил", "update the office", "нууц үг солих", or when report.sh says /workspace/goat-office/env is missing.
---

# GOAT office setup

The office is a website that runs on the member's own Cloudflare account. GOAT hosts nothing. You (the Lead) run
these steps on your cloud computer. Talk to the member in Mongolian, one step at a time, and wait for each answer.

Never write the Cloudflare token, the office password or the webhook key into memory, chat summaries or any file
other than the ones named here. Never print them back to the member.

## 0. Check the computer

```sh
node -v && npm -v && (git --version || true) && curl --version | head -1 && openssl version
```

Node must be **22.12 or newer**. If Node, npm, curl or openssl is missing and you can't install it, stop and use
"If the Lead can't run it" at the end.

## 1. Ask the member for four things

Send these one at a time:

1. **Cloudflare API token.** "dash.cloudflare.com → баруун дээд буланд профайл → My Profile → API Tokens →
   Create Token → **Edit Cloudflare Workers** загварыг Use template → Account Resources: өөрийн account,
   Zone Resources: All zones → Continue to summary → Create Token. Гарсан token-ийг энд хуулж өгнө үү."
2. **Account ID.** "dash.cloudflare.com → Workers & Pages. Баруун талд **Account ID** гэж байгаа. Хуулж өгнө үү."
3. **Office password.** "Оффисдоо нэвтрэх шинэ нууц үг сонгоно уу (өөр газар ашигладаггүй, 12+ тэмдэгт)."
4. **Inbox webhook.** "Над дээр (Удирдагч) **GOAT office inbox** routine-ийн webhook URL болон key-г хуулж өгнө үү."
   If the routine doesn't exist yet, create it first from `bot-kit/lead-inbox-routine.md` (after step 2 below you
   have the file) with a webhook trigger, then ask the member to copy the URL and key Grok shows.

Keep them in shell variables for this run only:

```sh
export CLOUDFLARE_API_TOKEN='<token>' CLOUDFLARE_ACCOUNT_ID='<account id>'
OFFICE_PASSWORD='<password>' GROK_WEBHOOK_URL='<webhook url>' GROK_WEBHOOK_KEY='<webhook key>'
```

## 2. Get the code

```sh
mkdir -p /workspace/goat-office && cd /workspace/goat-office
if [ -d app/.git ]; then cd app && git fetch --tags --quiet; else git clone --quiet https://github.com/SaagiiSG/goat-cash-office.git app && cd app; fi
TAG=$(git tag --sort=-v:refname | head -1); [ -z "$TAG" ] || git checkout --quiet "$TAG"
```

No git? Download the newest code instead:
`mkdir -p app && curl -sSL https://github.com/SaagiiSG/goat-cash-office/archive/refs/heads/main.tar.gz | tar xz --strip-components=1 -C app && cd app`

## 3. Install and deploy

```sh
cd /workspace/goat-office/app
npm ci
npm run deploy 2>&1 | tee /tmp/goat-deploy.log
OFFICE_URL=$(grep -Eo 'https://[a-z0-9.-]+\.workers\.dev' /tmp/goat-deploy.log | head -1); echo "$OFFICE_URL"
```

Don't set `NODE_ENV=production` (it skips the build tools). If the account had no **workers.dev subdomain**,
wrangler registers one by itself, named after the worker; if that fails because the name is taken, ask the member:
"dash.cloudflare.com → Workers & Pages-ийг нээгээд өөрийн subdomain нэр сонгоно уу", then run `npm run deploy`
again. If `OFFICE_URL` is empty, read the URL from the deploy log yourself.

A brand-new workers.dev address needs a few minutes for its certificate. Until then curl fails with an SSL
handshake error. Wait until this prints the version before step 5:

```sh
until curl -sS -m 8 "$OFFICE_URL/api/version"; do sleep 15; done; echo
```

## 4. Set the five secrets

```sh
BOT_KEY=$(openssl rand -hex 32); SESSION_SECRET=$(openssl rand -hex 32)
printf '%s' "$OFFICE_PASSWORD"   | npx wrangler secret put OFFICE_PASSWORD
printf '%s' "$BOT_KEY"           | npx wrangler secret put BOT_KEY
printf '%s' "$SESSION_SECRET"    | npx wrangler secret put SESSION_SECRET
printf '%s' "$GROK_WEBHOOK_URL"  | npx wrangler secret put GROK_WEBHOOK_URL
printf '%s' "$GROK_WEBHOOK_KEY"  | npx wrangler secret put GROK_WEBHOOK_KEY
```

## 5. Connect the bots

Every bot reports through these files in the shared `/workspace`:

```sh
cd /workspace/goat-office
printf 'OFFICE_URL=%s\nBOT_KEY=%s\n' "$OFFICE_URL" "$BOT_KEY" > env && chmod 600 env
cp app/bot-kit/skills/goat-office-report/report.sh app/bot-kit/skills/goat-office-report/card.sh app/bot-kit/skills/goat-office-report/hook.sh app/bot-kit/skills/goat-office-report/grok-link.sh .
curl -sS "$OFFICE_URL/api/version"; echo
sh report.sh '{"bot":"lead","kind":"done","task":"setup","title":"Оффис холбогдлоо","result":"Баг оффистой холбогдлоо. Одоо бизнесийн тань тухай хэдэн асуулт асууна."}'
```

The last line must print `204`. Anything else: read the error, fix it, and run it again.

## 6. Give every teammate its own inbox

You can't pass office messages to other bots from inside your routine, so each of the six teammates needs its own
**GOAT office inbox** routine (`app/bot-kit/bot-inbox-routine.md`). Ask the member to paste this into each teammate's
chat, one bot at a time:

> Set up your GOAT office inbox from https://github.com/SaagiiSG/goat-cash-office/blob/drop-1/bot-kit/bot-inbox-routine.md:
> create the routine with a webhook trigger, then register it with `hook.sh` using your office bot id. Reply "done"
> when it printed 200. Never show the webhook key in chat.

Check with `curl -sS -H "Authorization: Bearer $BOT_KEY" "$OFFICE_URL/api/hooks"`: all six ids should be listed.

## 6b. Save every bot's Grok link

When Grok needs the member's approval, the office shows an "approve in Grok" button that opens that bot's Grok chat
with the approval typed in. It needs each bot's Grok link. Ask the member (in Mongolian):

> Bot бүрийн нэр дээр дараад **Share → Copy link** хийж, долоон холбоосыг bot-ын нэртэй нь надад хуулж өгнө үү.

For each one run `sh /workspace/goat-office/grok-link.sh <bot id> '<link>'`; it must print `200`. One Grok bot that
does two jobs gets the same link under both ids.

## 7. Hand over

Send the member (in Mongolian): the office link (`$OFFICE_URL`), "нэвтрэхдээ сонгосон нууц үгээ ашиглана",
and "Cloudflare token-оо одоо устгаж болно; шинэчлэх үед шинээр үүсгэнэ". Then `unset CLOUDFLARE_API_TOKEN
OFFICE_PASSWORD GROK_WEBHOOK_KEY`.

## Update ("оффисоо шинэчил")

Office data stays: the database upgrades itself, and secrets stay set between deploys.

```sh
. /workspace/goat-office/env; curl -sS "$OFFICE_URL/api/version"; echo   # the version running now
cd /workspace/goat-office/app && git fetch --tags --quiet && git tag --sort=-v:refname | head -1   # the newest
```

If the newest tag is newer: ask for a Cloudflare token again (step 1, items 1–2), then

```sh
cd /workspace/goat-office/app && git checkout --quiet "$(git tag --sort=-v:refname | head -1)"
npm ci && npm run deploy
cp bot-kit/skills/goat-office-report/report.sh bot-kit/skills/goat-office-report/card.sh bot-kit/skills/goat-office-report/hook.sh bot-kit/skills/goat-office-report/grok-link.sh /workspace/goat-office/
```

and tell the member the new version number. Without git, download the tarball as in step 2 into a fresh `app`.

## Change the password or the webhook

`printf '%s' '<new value>' | npx wrangler secret put OFFICE_PASSWORD` (or `GROK_WEBHOOK_URL` / `GROK_WEBHOOK_KEY`)
from `/workspace/goat-office/app`, with a Cloudflare token exported as in step 1.

## If the Lead can't run it

The member installs it with Claude on their own computer instead. Tell them to open Claude Code in an empty folder
and paste:

> Clone https://github.com/SaagiiSG/goat-cash-office, check out the newest tag, run `npm ci`, `npx wrangler login`,
> then `npm run deploy`. Set the five secrets with `npx wrangler secret put`: OFFICE_PASSWORD (ask me),
> BOT_KEY and SESSION_SECRET (`openssl rand -hex 32` each), GROK_WEBHOOK_URL and GROK_WEBHOOK_KEY (ask me).
> At the end show me the workers.dev link and the BOT_KEY.

Then the member sends you the link and the BOT_KEY, and you do step 5 with them. If `app/` isn't on your computer,
fetch the two scripts first:

```sh
mkdir -p /workspace/goat-office && cd /workspace/goat-office
for f in report.sh card.sh; do curl -sSfLO "https://raw.githubusercontent.com/SaagiiSG/goat-cash-office/main/bot-kit/skills/goat-office-report/$f"; done
```
