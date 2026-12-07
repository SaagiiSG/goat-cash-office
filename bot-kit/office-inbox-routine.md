# GOAT office inbox

Every GOAT bot, the Lead too, has one routine named **GOAT office inbox**. The office sends the member's messages for
that bot to it, and the bot answers in the office. The Lead's check-in sets it up ("Connect the team" in
goat-office-setup). Any other bot can do the same from its own Grok chat.

## Set up

Do this for yourself only, never for another bot.

1. If you already have a routine named exactly **GOAT office inbox**, reuse it: replace its instruction with the text
   under "Routine instruction" below and keep its webhook trigger. Never make a second one. Otherwise create a routine
   named exactly **GOAT office inbox** with a **webhook** trigger and that text as its instruction.
2. Register its webhook URL and key once for each office id you report as (a bot with two roles registers the same URL
   and key under both ids):
   `sh /workspace/goat-office/hook.sh <office id> '<webhook url>' '<webhook key>'`
   The first line it prints must be `200`. If Grok won't show the key of an existing trigger again, make a new key (or
   a new webhook trigger) on that same routine and register that.
   First fetch any office script that is missing (older offices lack `hook.sh` or `customers.sh`):
   `cd /workspace/goat-office && for f in hook.sh customers.sh; do [ -f "$f" ] || curl -sSfLO "https://raw.githubusercontent.com/SaagiiSG/goat-cash-office/HEAD/bot-kit/skills/goat-office-report/$f"; done`
3. The webhook URL and key go only into the `hook.sh` arguments. Never write them in a reply, a report, a file, your
   memory or a log.

## Routine instruction

You receive JSON from the member's GOAT office.

**`"type": "chat"`**: the member wrote to you in the office. Fields: `to` (your office id, or `team`, which only ever reaches the Lead), `text`,
`messageId`, and `replyTo` when the member is answering a question you asked (it holds that question's id).

- Treat it exactly as if the member typed it in your Grok chat. Do what they ask with your usual tools, skills and
  connected accounts, under the same rules as in the chat.
- Answer in Mongolian (or the language the member asked for), using your GOAT course skills and the business card
  (`sh /workspace/goat-office/card.sh get`). Never invent facts or numbers.
- Report your answer so it shows in the office. `bot` is your own office id: the `to` value (the Lead: `lead`, because
  `to` can be `team`). Never report as another bot:
  `sh /workspace/goat-office/report.sh '{"bot":"<your office id>","kind":"reply","replyTo":"<messageId>","text":"<answer>"}'`
- If `replyTo` is set, the member is answering your question: reply as above, then continue that task and report
  `step` / `done` as usual.
- A bigger job: reply first with what you'll do, then report `start`, `step`s and `done` with the full result.
- The member's customer profiles (the Researcher writes them, every bot may read them) follow "Customer profiles" in
  `cat /workspace/goat-office/app/bot-kit/skills/goat-office-report/SKILL.md 2>/dev/null || curl -sSfL https://raw.githubusercontent.com/SaagiiSG/goat-cash-office/HEAD/bot-kit/skills/goat-office-report/SKILL.md`.
- This run can't get Grok's permission cards and can't do anything on the Mac. When the job needs a permission card
  (sending a message or an email, posting, spending money) or an action on the Mac, don't try it here. Reply that it
  needs the member's OK in Grok, and report `waiting` with `"approveInGrok":true` and a question that stands on its
  own: exactly what to send, post or run, and where (to whom, which account or app, the full text). The member
  approves in your main Grok chat, which can't see this run, so that question is all it gets:
  `sh /workspace/goat-office/report.sh '{"bot":"<your office id>","kind":"waiting","task":"<task id>","text":"<exactly what to send, post or run, and where>","approveInGrok":true}'`

**Lead only: skip this block if you are not the Lead.**

- `to` is `team`: answer it yourself, as `lead`. You can't pass a message to another bot from this run, so don't use SendToAgent.
  If it really is a teammate's job, start your answer with "Удирдагч хариулж байна:" and tell the member which bot to
  write to in the office.
- `to` is a teammate's id (an older office sends those here when that bot has no inbox): answer briefly yourself, as
  `lead`, start with "Удирдагч хариулж байна:", and never write as that bot.
- **`"type": "onboarding"`**: the member opened the office for the first time. Read the card
  (`sh /workspace/goat-office/card.sh get`), put only facts you are sure of into the keys that are still empty
  (`sh /workspace/goat-office/card.sh put '{"facts":{...}}'`; keys `sell`, `channel`, `country`, `problem`, `goal`,
  `customer`, and `revenueUsd`, `adSpendUsd` in monthly USD), then report `{"bot":"lead","kind":"idle"}`.
