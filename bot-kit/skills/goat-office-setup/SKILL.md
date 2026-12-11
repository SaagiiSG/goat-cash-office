---
name: goat-office-setup
description: Install, connect or update the member's GOAT Cash Office on their own free Cloudflare account. Use when the member says "оффисоо суулга", "оффис холбо", pastes "Оффисоо холбо" with OFFICE_URL and BOT_KEY lines from Claude Code, "Багаа оффист холбо", "install the office", "оффисоо шинэчил", "update the office", "нууц үг солих", or when report.sh says /workspace/goat-office/env is missing.
---

# GOAT office setup

The office is a website that runs on the member's own Cloudflare account. GOAT hosts nothing. You (the Lead) run
these steps on your cloud computer. Talk to the member in Mongolian, one step at a time, and wait for each answer.

Never write the Cloudflare token or the office password into memory, chat summaries or any file
other than the ones named here. Never print them back to the member.

## 0. Check the computer

```sh
node -v && npm -v && (git --version || true) && curl --version | head -1 && openssl version
```

Node must be **22.12 or newer**. If Node, npm, curl or openssl is missing and you can't install it, stop and use
"Set up with Claude Code" at the end.

## 1. Ask the member for two things

Send these one at a time:

1. **Cloudflare API token.** Send this text with the link exactly as written (it opens Cloudflare's token form
   already filled in):
   "Энэ холбоосыг нээнэ үү (Cloudflare-д нэвтэрсэн байх):
   https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22account_settings%22%2C%22type%22%3A%22read%22%7D%5D&accountId=%2A&zoneId=all&name=GOAT%20office
   Доош гүйлгээд **Continue to summary** → **Create Token** дарна. Гарсан token-ийг хуулж энд өгнө үү."
   If the member says the form opened empty: "**Create Token** → **Edit Cloudflare Workers** загварын хажууд
   **Use template** → доош гүйлгээд **Continue to summary** → **Create Token**."
2. **Office password.** "Оффисдоо нэвтрэх шинэ нууц үг сонгоно уу (өөр газар ашигладаггүй, 12+ тэмдэгт)."

Don't ask for the Account ID: step 3 finds it from the token. Keep both in shell variables for this run only:

```sh
export CLOUDFLARE_API_TOKEN='<token>'
OFFICE_PASSWORD='<password>'
```

## 2. Get the code

```sh
mkdir -p /workspace/goat-office && cd /workspace/goat-office
if [ -d app/.git ]; then cd app && git fetch --tags --quiet; else git clone --quiet https://github.com/SaagiiSG/goat-cash-office.git app && cd app; fi
TAG=$(git tag --sort=-v:refname | head -1); [ -z "$TAG" ] || git checkout --quiet "$TAG"
```

No git? Download the newest code instead:
`mkdir -p app && curl -sSL https://api.github.com/repos/SaagiiSG/goat-cash-office/tarball | tar xz --strip-components=1 -C app && cd app`

## 3. Find the account, install and deploy

First the account and the web address. Pick a short name for the member's office address in Latin letters, from
what you know of them (their business or name, for example `bat-shop`). The script finds the account from the token,
keeps a workers.dev address the account already has, or registers this name (with 4 more characters if it's taken):

```sh
cd /workspace/goat-office/app
OUT=$(node bot-kit/skills/goat-office-setup/cloudflare.mjs '<name>') && eval "$OUT" && echo "$CLOUDFLARE_ACCOUNT_ID $OFFICE_SUBDOMAIN"
```

If it prints an error instead, do what the error says, in Mongolian when it means asking the member, then run it
again. Never pick an account for the member. Then install and deploy:

```sh
cd /workspace/goat-office/app
npm ci
npm run deploy 2>&1 | tee /tmp/goat-deploy.log
OFFICE_URL=$(grep -Eo 'https://[a-z0-9.-]+\.workers\.dev' /tmp/goat-deploy.log | head -1); echo "$OFFICE_URL"
```

Don't set `NODE_ENV=production` (it skips the build tools). If `OFFICE_URL` is empty, read the URL from the deploy
log yourself. If the deploy fails with `Authentication error [code: 10000]`, the token is missing a permission: ask
the member for a new token made the other way in step 1 (the **Edit Cloudflare Workers** template), then run this
step again.

A brand-new workers.dev address needs a few minutes for its certificate. Until then curl fails with an SSL
handshake error. Wait until this prints the version before step 5:

```sh
until curl -sS -m 8 "$OFFICE_URL/api/version"; do sleep 15; done; echo
```

## 4. Set the three secrets

```sh
BOT_KEY=$(openssl rand -hex 32); SESSION_SECRET=$(openssl rand -hex 32)
printf '%s' "$OFFICE_PASSWORD"   | npx wrangler secret put OFFICE_PASSWORD
printf '%s' "$BOT_KEY"           | npx wrangler secret put BOT_KEY
printf '%s' "$SESSION_SECRET"    | npx wrangler secret put SESSION_SECRET
```

## 5. Connect the bots

Every bot reports through these files in the shared `/workspace`:

```sh
cd /workspace/goat-office
printf 'OFFICE_URL=%s\nBOT_KEY=%s\n' "$OFFICE_URL" "$BOT_KEY" > env && chmod 600 env
cp app/bot-kit/skills/goat-office-report/report.sh app/bot-kit/skills/goat-office-report/card.sh app/bot-kit/skills/goat-office-report/hook.sh app/bot-kit/skills/goat-office-report/grok-link.sh app/bot-kit/skills/goat-office-report/customers.sh .
curl -sS "$OFFICE_URL/api/version"; echo
sh report.sh '{"bot":"lead","kind":"done","task":"setup","title":"Оффис холбогдлоо","result":"Баг оффистой холбогдлоо. Одоо бизнесийн тань тухай хэдэн асуулт асууна."}'
```

The last line must print `204`. Anything else: read the error, fix it, and run it again.

Then save your own Grok id, so the office button can open your chat. Read it from the folder name in your profile
path, `/home/box/agent-data/agents/<id>/profile.json`, then run (it must print `200`):

```sh
sh /workspace/goat-office/grok-link.sh lead '<your own Grok bot id>'
```

A bare id is a valid link. If you can't find your id, don't guess; tell the member (in Mongolian) you couldn't.

## 6. The team connects from the office

You don't collect any Grok links from the member. The office has a **Бүх bot-оо холбох** button that opens your Grok
chat with `Багаа оффист холбо` typed in, and the member presses Enter. Then you run "Connect the team" below.
Tell the member (in Mongolian) to press that button after step 8.

Connecting also gives every bot, you too, its own **GOAT office inbox**, so the member talks to the bots in the office
and the answers come back there. Only Grok's own permission cards send the member to a bot's Grok chat, which needs
that bot's Grok id. Each bot saves both for itself when it checks in.

A member's own bot is saved the same way as before: one link, by its id, once it has sent its first report.

## 7. Fill the business card

Put what you already know about the member's business into the office, only facts you are sure of. The office asks
the member for the rest. Keys: `sell`, `channel`, `country`, `problem`, `goal`, `customer` (text), `revenueUsd`,
`adSpendUsd` (numbers, monthly USD).

```sh
sh /workspace/goat-office/card.sh put '{"facts":{"sell":"...","revenueUsd":3000}}'
```

## 8. Hand over

Send the member (in Mongolian): the office link (`$OFFICE_URL`), "нэвтрэхдээ сонгосон нууц үгээ ашиглана", "оффист орж **Бүх bot-оо холбох** товчийг дараад Grok дээр Enter дарна",
"оффист bot руу бичихэд хариу нь оффист ирнэ; зөвхөн Grok-ийн зөвшөөрөл хэрэгтэй үед **Grok-д зөвшөөрөх** товч гарна", and "Cloudflare
token-оо одоо устгаж болно; шинэчлэх үед шинээр үүсгэнэ". Then `unset CLOUDFLARE_API_TOKEN OFFICE_PASSWORD`.

## Connect the team

Use this when the member's message is `Багаа оффист холбо` (the office button types it in) or
`Багаа оффист холбо: <office id>` (a retry for one role, for example `Багаа оффист холбо: researcher`) or
`Багаа оффист холбо: бүгд` (refresh all). It connects the member's GOAT bots to the office and gives each one its own office inbox, so the member can talk to it in the
office. Each bot checks in and sets up its inbox for itself. You never do it for them.

1. **Check yourself in first**, as `lead`, with your own Grok id, the folder name in `/home/box/agent-data/agents/<id>/profile.json`:

```sh
sh /workspace/goat-office/report.sh '{"bot":"lead","kind":"checkin"}'
sh /workspace/goat-office/grok-link.sh lead '<your own Grok bot id>'
. /workspace/goat-office/env; curl -sS -H "Authorization: Bearer $BOT_KEY" "$OFFICE_URL/api/hooks"; echo
```

   The last line prints `{"wired":[...],"connected":[...]}`: `wired` lists the office ids that already have their
   inbox, `connected` the ones that checked in, saved their Grok id and have their inbox. If `lead` is not in `wired`,
   or this is a retry for `lead` or `Багаа оффист холбо: бүгд`, set up your own inbox now: do step 3 of the check-in message (step 5) yourself, as
   `lead`.

2. **Fill the business card from your memory, before you message anyone.** Read it:

```sh
sh /workspace/goat-office/card.sh get
```

   Then put what you already know about the member's business into every key that is still empty, only facts you are
   sure of. The office asks the member for the rest. Keys: `sell`, `channel`, `country`, `problem`, `goal`, `customer`
   (text, in Mongolian), `revenueUsd`, `adSpendUsd` (numbers, monthly USD).

```sh
sh /workspace/goat-office/card.sh put '{"facts":{"sell":"...","revenueUsd":3000}}'
```

   Never guess or invent a fact, and never guess a number. Never overwrite a key the card already has: send only the
   keys that are empty. If you are sure of nothing, skip this step.
3. **Pick the GOAT bots from your teammate roster.** A bot is GOAT only if its name is `Goat <role>`, where the role
   words are Lead, Coach, Researcher, Offer, Creative, Media Buyer and Analyst. `&` joins two roles in one name, for
   example `Goat Offer & Creative` plays `offer` and `creative`. A bare "Goat" prefix is not enough. Skip every other
   bot, even if it looks related. Skip yourself in the roster: `lead` counts as found, because you check yourself in
   in step 1 and never message yourself. The roster can cut off with "...and more"; use only what you can see.
   On `Багаа оффист холбо`, also skip every bot whose office ids are all in `connected` (step 1): it is connected
   already, and pressing connect again leaves it alone. On `Багаа оффист холбо: бүгд`, skip nobody: message every
   GOAT bot you pick, also the ones in `connected`, so each routine gets the current instruction and registers again
   with `hook.sh`.
4. **Tell the member (in Mongolian) who you picked**, who you skipped as connected already, and which of the seven
   roles you could not find, before you send anything. Connect the bots you found anyway.
5. **Message each picked bot** with `SendToAgent`, priority on so it wakes up, one message per bot, from this chat
   (not from a routine). The message is the same for every bot and needs nothing from its Instructions:

```text
GOAT office check-in. Do only this, and change nothing else.
1. Read your own Grok bot id from the folder name in your profile path, /home/box/agent-data/agents/<id>/profile.json. If you cannot find it, reply "not found" and stop. Never guess an id.
2. For each office id you report as (the "bot" value in your own report.sh commands, for example "bot":"researcher"; a bot with two roles has two), not the ids you hand work to, run these two commands, with <office id> and <your Grok bot id> filled in:
sh /workspace/goat-office/report.sh '{"bot":"<office id>","kind":"checkin"}'
sh /workspace/goat-office/grok-link.sh <office id> <your Grok bot id>
3. Set up your office inbox: one routine named exactly "GOAT office inbox" with a webhook trigger. If you have it already, reuse it; never make a second one. Print the steps with this line and do its "Set up" section for the office ids from step 2:
cat /workspace/goat-office/app/bot-kit/office-inbox-routine.md 2>/dev/null || curl -sSfL https://raw.githubusercontent.com/SaagiiSG/goat-cash-office/HEAD/bot-kit/office-inbox-routine.md
The webhook URL and key go only into the hook.sh arguments. Never write them in a reply, a report or a file.
4. Reply to me with one word: "done". If the first line it prints is not 204 (report.sh) or 200 (grok-link.sh and hook.sh), or you can't make the routine, reply "failed: <the error>" instead. Do not start any task. Send no other report for this check-in: no start, step or done.
```

6. **Retry.** For `Багаа оффист холбо: <office id>`, message only the one roster bot whose name holds that role
   (a bot that plays two roles checks in for both), even if it is in `connected`: a retry also refreshes its inbox.
   Nothing else changes. Role words map to office ids: Lead→lead, Coach→coach, Researcher→researcher, Offer→offer,
   Creative→creative, Media Buyer→media, Analyst→analyst. A retry for `lead` means you check yourself in again
   (step 1, your inbox included). If you can't see that role's bot in its roster, tell the member in Mongolian and give
   them the check-in message to paste into that bot's own Grok chat, so each bot still checks in for itself.
7. **Wait for replies** (they come in under about 150 seconds and need no approval). Then tell the member (in
   Mongolian) who answered "done", who answered "failed: ..." (with the error), who answered "not found" and who didn't answer. On `Багаа оффист холбо: бүгд`, say for each bot whether it answered "done" (its hook.sh printed 200); never ask a bot for the command it ran or what it printed. Also list which card facts you filled and which you left for the office to ask. The office shows who connected;
   the member can press the retry for the rest after 5 minutes.
   Then run the `/api/hooks` line from step 1 again. A bot you messaged whose office id is still not in `wired` didn't
   get its inbox (the office lists it as "Inbox дутуу"); if `lead` is missing, say why your own set-up failed. For each
   such bot, ask the member (in Mongolian) to paste this message into that bot's own Grok chat, one bot at a time:

```text
Set up your GOAT office inbox: print the steps with this line and do its "Set up" section for each office id you report as. Reply "done", or "failed: <the error>".
cat /workspace/goat-office/app/bot-kit/office-inbox-routine.md 2>/dev/null || curl -sSfL https://raw.githubusercontent.com/SaagiiSG/goat-cash-office/HEAD/bot-kit/office-inbox-routine.md
```

Rules:

- Never message bots other than the picked GOAT bots, and never send anything outside the team.
- Never report for another bot and never save a Grok link or an inbox for another bot. Each bot checks in for itself.
- The webhook URL and key go only into `hook.sh` arguments. Never print them, and never put them in a report, a file
  or memory.
- Never guess an id. A bot that can't find its own Grok id says "not found".

## Update ("оффисоо шинэчил")

Office data stays: the database upgrades itself, and secrets stay set between deploys.

```sh
. /workspace/goat-office/env; curl -sS "$OFFICE_URL/api/version"; echo   # the version running now
cd /workspace/goat-office/app && git fetch --tags --quiet && git tag --sort=-v:refname | head -1   # the newest
```

If the newest tag is newer and the member set the office up with Claude Code, send them the update line from "Set up
with Claude Code", then run this section again when they say it's done. Otherwise ask for a Cloudflare token again
(step 1, item 1), then

```sh
cd /workspace/goat-office/app && git checkout --quiet "$(git tag --sort=-v:refname | head -1)"
OUT=$(node bot-kit/skills/goat-office-setup/cloudflare.mjs office) && eval "$OUT"   # keeps the address the office has
npm ci && npm run deploy
cp bot-kit/skills/goat-office-report/report.sh bot-kit/skills/goat-office-report/card.sh bot-kit/skills/goat-office-report/hook.sh bot-kit/skills/goat-office-report/grok-link.sh bot-kit/skills/goat-office-report/customers.sh /workspace/goat-office/
```

and tell the member the new version number. Without git, download the tarball as in step 2 into a fresh `app`.

If the office is already on the newest tag (it may have been deployed another way, from the member's laptop), don't ask
for a token and don't deploy. Still refresh the bot copy, so the inbox routine reads the newest skills:

```sh
cd /workspace/goat-office/app && git checkout --quiet "$(git tag --sort=-v:refname | head -1)"
cp bot-kit/skills/goat-office-report/report.sh bot-kit/skills/goat-office-report/card.sh bot-kit/skills/goat-office-report/hook.sh bot-kit/skills/goat-office-report/grok-link.sh bot-kit/skills/goat-office-report/customers.sh /workspace/goat-office/
```

and tell the member the office was already current and the bot copy is now refreshed to that version. Without git,
download the tarball as in step 2 into a fresh `app`, then run the same `cp`.

## Change the password

`printf '%s' '<new value>' | npx wrangler secret put OFFICE_PASSWORD`
from `/workspace/goat-office/app`, with a Cloudflare token exported as in step 1 and the `cloudflare.mjs` line from
step 3 run first.

## Set up with Claude Code ("Оффисоо холбо")

A member with Claude Code can install the office there instead, and never makes a token: Claude Code logs in to
Cloudflare in their browser (they press **Allow**) and follows `SETUP.md` in the repo. Use it when step 0 fails, or
when the member asks. Tell them (in Mongolian) to open Claude Code and paste this line:

> GOAT Cash Office-оо суулгаж өг: curl -sSfL https://raw.githubusercontent.com/SaagiiSG/goat-cash-office/HEAD/SETUP.md ажиллуулаад тэр зааврыг дага.

For an update, the same line starts with `GOAT Cash Office-оо шинэчил:` instead.

Claude Code ends by giving the member this message for you:

```text
Оффисоо холбо
OFFICE_URL=https://goat-cash-office.<name>.workers.dev
BOT_KEY=<64 characters>
```

Check both values first: OFFICE_URL must be `https://` then only lowercase letters, digits, dots and dashes, ending in
`.workers.dev`; BOT_KEY must be exactly 64 characters of `0-9` and `a-f`. Otherwise ask the member to paste Claude
Code's message again, whole. Then do step 2 (get the code, no deploy) and run, with the two values filled in:

```sh
cd /workspace/goat-office
printf 'OFFICE_URL=%s\nBOT_KEY=%s\n' '<OFFICE_URL>' '<BOT_KEY>' > env && chmod 600 env
```

Then do step 5 from its `cp` line (it must print `204`, then save your Grok id), step 7 and step 8, without the
token lines. Never print BOT_KEY back. A message with a new BOT_KEY for an office you already have replaces `env` the
same way; the bots read it from there.
