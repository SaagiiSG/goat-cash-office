# Set up GOAT Cash Office with Claude Code

You are Claude Code on a GOAT Academy member's own computer. Put their GOAT Cash Office on their own free Cloudflare
account, then give them one message for their **Goat Lead** bot in Grok. GOAT hosts nothing.

Talk to the member in Mongolian, plainly, one step at a time. They are not developers: run every command yourself,
never ask them to. Each code block below is one Bash call (your shell forgets variables between calls); give the
long ones a 10-minute timeout (600000 ms).

Never print the office password back, and never write it or BOT_KEY into a file. BOT_KEY goes only into the message
for the Lead (step 6).

If the member asked to update the office ("оффисоо шинэчил"), change the password, or reconnect the Lead, go to that
section at the end instead.

## 1. Check the computer and get the code

```sh
node -v; git --version
```

Node must be **22.12 or newer** and git must work. If one is missing, install it:

- macOS with Homebrew (`brew -v` works): `brew install node git`.
- macOS without Homebrew: git with `xcode-select --install` (the member presses **Install** in the window that opens);
  for Node, ask the member to download the LTS installer from https://nodejs.org, open it and press Continue to the end.
- Windows: `winget install -e --id OpenJS.NodeJS.LTS`, then ask the member to restart Claude Code.

```sh
if [ -d ~/goat-cash-office/.git ]; then cd ~/goat-cash-office && git fetch --tags --quiet; else cd ~ && git clone --quiet https://github.com/SaagiiSG/goat-cash-office.git && cd goat-cash-office; fi
git checkout --quiet "$(git tag --sort=-v:refname | head -1)" && npm ci
```

## 2. Log in to Cloudflare

Tell the member: "Одоо browser дээр Cloudflare нээгдэнэ. Нэвтэрнэ үү (бүртгэлгүй бол **Sign up** хийж, имэйлээ
баталгаажуулна), тэгээд **Allow** дарна уу."

```sh
cd ~/goat-cash-office && npx wrangler login
```

It ends with "Successfully logged in". If the browser didn't open, give the member the link it printed. If it timed
out (often after a new sign-up), run it again. The member never makes a token or copies an Account ID.

## 3. Ask two things, in one message

"1) Оффисдоо нэвтрэх нууц үг сонгоно уу: өөр газар ашигладаггүй, 12+ тэмдэгт. 2) Бизнесийнхээ нэрийг латин үсгээр
бичнэ үү, оффисын хаягт орно (жишээ нь bat-shop)."

If the password has a `'` in it, ask for another one.

## 4. Address, deploy and secrets

Fill in `<name>` and `<password>`, keep the single quotes:

```sh
set -e -o pipefail
cd ~/goat-cash-office
OUT=$(node bot-kit/skills/goat-office-setup/cloudflare.mjs '<name>'); eval "$OUT"
npm run deploy 2>&1 | tee /tmp/goat-deploy.log | tail -4
OFFICE_URL=$(grep -Eo 'https://[a-z0-9.-]+\.workers\.dev' /tmp/goat-deploy.log | head -1)
printf '%s' '<password>' | npx wrangler secret put OFFICE_PASSWORD
openssl rand -hex 32 | tr -d '\n' | npx wrangler secret put SESSION_SECRET
BOT_KEY=$(openssl rand -hex 32); printf '%s' "$BOT_KEY" | npx wrangler secret put BOT_KEY
printf 'Оффисоо холбо\nOFFICE_URL=%s\nBOT_KEY=%s\n' "$OFFICE_URL" "$BOT_KEY"
```

`cloudflare.mjs` uses the login from step 2: it finds the account, keeps a workers.dev address the account already
has, or registers `<name>` (with 4 more characters if it's taken). If it prints an error instead, do what the error
says, in Mongolian when it means asking the member (never pick an account for them), then run the block again.
Running it again is safe. If wrangler says you are not logged in, do step 2 again.

## 5. Wait for the web address

A brand-new workers.dev address needs a few minutes for its certificate. Wait until this prints the version:

```sh
curl -sS -m 8 --retry 24 --retry-delay 15 --retry-all-errors '<OFFICE_URL>/api/version'; echo
```

## 6. Hand over

Tell the member, in Mongolian:

1. The office link (`OFFICE_URL`): they log in with the password they chose, and should bookmark it.
2. Open Grok, go to the **Goat Lead** bot's own chat, and paste this message whole (the three lines step 4 printed),
   in a code block so it copies cleanly:

   ```text
   Оффисоо холбо
   OFFICE_URL=https://goat-cash-office.<name>.workers.dev
   BOT_KEY=<64 characters>
   ```

   The Lead connects to the office and fills in what it knows about their business.
3. When the Lead answers, open the office and press **Бүх bot-оо холбох**, then press Enter in Grok. The Lead
   connects the other six bots (a few minutes).
4. BOT_KEY is the office's key: send that message only to the Goat Lead, never to another chat or person.

## Update ("оффисоо шинэчил")

Office data stays: the database upgrades itself, and secrets stay set between deploys.

```sh
set -e -o pipefail
cd ~/goat-cash-office && git fetch --tags --quiet && git checkout --quiet "$(git tag --sort=-v:refname | head -1)"
npm ci
OUT=$(node bot-kit/skills/goat-office-setup/cloudflare.mjs office); eval "$OUT"
npm run deploy 2>&1 | tail -4
```

If `~/goat-cash-office` isn't there, run step 1 first. If wrangler says you are not logged in, do step 2. Then tell
the member the new version (`curl -sS <office link>/api/version`) and to write `оффисоо шинэчил` to the Goat Lead in
Grok, so the bots get the new version too.

## Change the password

```sh
cd ~/goat-cash-office && OUT=$(node bot-kit/skills/goat-office-setup/cloudflare.mjs office) && eval "$OUT" && printf '%s' '<new password>' | npx wrangler secret put OFFICE_PASSWORD
```

## Reconnect the Lead (new key)

Use this when the Lead lost its connection or the old message was shared by mistake. The old key stops working.

```sh
set -e -o pipefail
cd ~/goat-cash-office && OUT=$(node bot-kit/skills/goat-office-setup/cloudflare.mjs office); eval "$OUT"
BOT_KEY=$(openssl rand -hex 32); printf '%s' "$BOT_KEY" | npx wrangler secret put BOT_KEY
printf 'Оффисоо холбо\nOFFICE_URL=https://goat-cash-office.%s.workers.dev\nBOT_KEY=%s\n' "$OFFICE_SUBDOMAIN" "$BOT_KEY"
```

Then do step 6, items 2 and 4.
