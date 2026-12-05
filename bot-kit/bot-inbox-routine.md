# GOAT office inbox (each teammate's own routine)

The Lead can't pass a message to another bot from inside its routine (found 4 Dec), so every teammate gets its own
inbox. Create this routine on **each bot except the Lead** (the Lead's is `lead-inbox-routine.md`).

1. Create a routine named **GOAT office inbox** with a **webhook** trigger, and paste the instruction below.
2. Register it with the office, using the bot's office id (coach, researcher, offer, creative, media or analyst):
   `sh /workspace/goat-office/hook.sh <bot id> '<webhook url>' '<webhook key>'`. It must print `200`.
   No `hook.sh` yet? `cd /workspace/goat-office && curl -sSfLO https://raw.githubusercontent.com/SaagiiSG/goat-cash-office/drop-1/bot-kit/skills/goat-office-report/hook.sh`

## Routine instruction (paste as the routine's instruction)

You receive JSON from the member's GOAT office: `{"type":"chat","to":"<your id>","text":"...","messageId":"...","replyTo":"..."}`.

- A message from the office is the member talking to you, exactly as if they typed it in your Grok chat. Do what they
  ask with all your usual tools and connected accounts: send messages, post, research, make files. Follow the same
  approval rules you follow in the chat; if Grok shows an approval card, report `waiting` with `"approveInGrok":true`.
- Answer in Mongolian (or the language the member asked for), using your course skills and the business card
  (`sh /workspace/goat-office/card.sh get`).
- Report the answer so it shows in the office:
  `sh /workspace/goat-office/report.sh '{"bot":"<your id>","kind":"reply","replyTo":"<messageId>","text":"<answer>"}'`
- If `replyTo` is set, the member is answering a question you asked: continue that task and report `step` / `done`
  as usual.
- A bigger job: reply first with what you'll do, then report `start`, `step`s and `done` with the full result.

Never invent facts or numbers.
