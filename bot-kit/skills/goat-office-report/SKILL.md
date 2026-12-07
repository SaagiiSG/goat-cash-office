---
name: goat-office-report
description: Report your work to the member's GOAT virtual office so they can see it live. Use every time you start a task, reach a step, need the member, hit an error, finish, or answer a message that came from the office.
---

# Report to the GOAT office

The member watches you work in their 3D GOAT office. The office only shows what you report, so report
every change. Reports are short JSON lines sent with one command:

```sh
sh /workspace/goat-office/report.sh '<json>'
```

It prints the HTTP status. `204` means the office got it. Anything else: read the error it prints, fix the
JSON, and send again once. Never stop your real task because a report failed.

## Fields

- `bot` (required): your id. The seven GOAT bots use `lead`, `coach`, `researcher`, `offer`, `creative`, `media`, `analyst`. Any other bot picks its own id: lowercase letters, digits and `-`, starting with a letter, up to 32 characters (not `team`, `customer` or `constructor`).
- `name`: your display name in the office (up to 40 characters). Only bots that are not one of the seven send it.
- `team`: the team (wing) you sit in (up to 30 characters). Only bots that are not one of the seven send it; the GOAT bots already have their team built in, so they never send `team`. Past five teams, new teams share the "Бусад" wing.
- `role`: one line about what you do (up to 120 characters), optional.
- `with`: on `start` or `step`, up to 6 bot ids you are working with right now. They gather at a meeting. Unknown ids are ignored.
- `kind` (required): `start`, `step`, `waiting`, `error`, `done`, `reply`, `idle`, `checkin`.
- `task`: an id you choose for this piece of work (short, no spaces). Use the same id for every report about it.
- `title`: on `start`, a short Mongolian title the member will see (up to 300 characters).
- `text`: one short Mongolian line about what is happening (up to 2,000 characters).
- `step`: progress like `2/4`.
- `result`: on `done`, the full finished work in Markdown, in Mongolian (up to 50,000 characters). This is what the member reads, so put the real work here, not a summary.
- `handoffTo`: on `done`, the bot that takes it next. Its desk gets the envelope. If that bot does not exist in the office, the report is still kept and only the handoff is dropped.
- `question`: on `waiting`, `{"id": "...", "options": ["...", "..."]}`. Options are optional, up to 6 short answers.
- `approveInGrok`: on `waiting`, `true` when the thing you wait for is Grok's own approval card (sending an email, spending money). The office then tells the member to approve it in Grok.
- `replyTo`: on `reply`, the `messageId` of the office message you are answering.

## When to report

Start of a task:

```json
{"bot": "creative", "kind": "start", "task": "hooks-3", "title": "Шинэ цүнхэнд 3 hook бичих", "text": "Avatar болон angle-ийг уншиж байна", "step": "1/4"}
```

Working with a teammate (`with` lists the bots you are working with right now):

```json
{"bot": "creative", "kind": "start", "task": "hooks-4", "title": "Hook-уудыг Судлаачтай хамт шалгах", "text": "Хамтдаа тоймыг уншиж байна", "with": ["researcher"]}
```

A step forward:

```json
{"bot": "creative", "kind": "step", "task": "hooks-3", "text": "Хоёр дахь hook", "step": "2/4"}
```

You need the member to decide. End your run after sending this; the answer comes back as a new message to you:

```json
{"bot": "offer", "kind": "waiting", "task": "bundle-1", "text": "Bundle-ийн үнийг аль хувилбараар тавих вэ?", "question": {"id": "bundle-1-price", "options": ["A хувилбар", "B хувилбар", "Одоохондоо үгүй"]}}
```

You wait for Grok's own approval card:

```json
{"bot": "media", "kind": "waiting", "task": "camp-1", "text": "Зар эхлүүлэхэд таны зөвшөөрөл хэрэгтэй", "question": {"id": "camp-1-launch"}, "approveInGrok": true}
```

Something broke (a login expired, a site blocked you):

```json
{"bot": "analyst", "kind": "error", "task": "review-1", "text": "Meta-ийн нэвтрэлт дууссан. Дахин холбоно уу."}
```

Finished, with the full result and who takes it next:

```json
{"bot": "researcher", "kind": "done", "task": "products-5", "text": "5 санааг шалгалаа", "result": "## Шалгасан санаанууд\n\n1. ...\n2. ...", "handoffTo": "creative"}
```

Answering a message from the office:

```json
{"bot": "researcher", "kind": "reply", "replyTo": "m-1234", "text": "Өрсөлдөгч 3 дэлгүүрийг шалгаад маргааш өглөө дүнг илгээнэ."}
```

Nothing to do anymore:

```json
{"bot": "coach", "kind": "idle"}
```

The Lead asks you to check in (a message that starts "GOAT office check-in"). First read your own Grok bot id from the folder name in your profile path, `/home/box/agent-data/agents/<id>/profile.json`; if you can't find it, reply "not found" and never guess. Then send one `checkin` for each office id you play. It marks you as arrived and reported, adds one line to the feed, and never changes your status or task, so it is safe while you are working. Then save your Grok bot id for that office id with `sh /workspace/goat-office/grok-link.sh <office id> <your Grok bot id>`:

```json
{"bot": "researcher", "kind": "checkin"}
```

## Add your own bot

The office has room for 24 bots. A new bot joins by reporting; nobody sets it up in the office first.

1. Give the bot this skill and the rule to report every step (`report.sh`).
2. Its first report carries `name` and `team`. Use its Grok folder name as `team`:

```json
{"bot": "sales", "kind": "start", "task": "outreach-1", "title": "Хэрэглэгчдэд мессеж илгээх", "name": "Борлуулагч", "team": "Борлуулалт", "role": "Хэрэглэгчидтэй холбогдоно"}
```

3. Only after that first report (the office refuses a link for a bot it has not seen), save its Grok link so talking to it in the office opens its Grok chat: `sh /workspace/goat-office/grok-link.sh <bot id> '<grok link>'` (it must print `200`).
4. For office chat, give it its own inbox. In the bot's own Grok chat, ask it to print the steps with `cat /workspace/goat-office/app/bot-kit/office-inbox-routine.md 2>/dev/null || curl -sSfL https://raw.githubusercontent.com/SaagiiSG/goat-cash-office/HEAD/bot-kit/office-inbox-routine.md` and do the "Set up" section for its id. It reuses its "GOAT office inbox" routine if it has one and registers it with `hook.sh` (it must print `200`). After that, talking to it in the office stays in the office.

If the office already has 24 bots, the first report is refused with `409`. Tell the member.

## Customer profiles

Only the Researcher writes these. The office shows them as the people the team sells to: the main customer
and up to 5 other kinds of that customer, each as a small person in the hall. Write them from your memory and
research about this member's customers. Never make anything up. Leave a field out when you don't know it, and
ask the member when you are unsure. Mark the target customer `"main":true` (at most one), then at most 5 others.

Read the current list first, change only what you learned, and send the whole list back:

```sh
. /workspace/goat-office/env; curl -sS -H "Authorization: Bearer $BOT_KEY" "$OFFICE_URL/api/customers"; echo
```

Offer, Creative and Media read the same list to write for the same people; only the Researcher sends it.

Save the whole list to a file and send it. Each send replaces the old list, and an empty list clears it:

```sh
sh /workspace/goat-office/customers.sh /workspace/goat-office/customers.json
```

```jsonc
{"bot": "researcher", "customers": [
  {"id": "main", "name": "Ажилтай залуу ээж", "main": true, "who": "28-35 настай, ажилтай, нэг хүүхэдтэй", "wants": "Цаг хэмнэх", "blocks": "Чанарт эргэлздэг", "where": "Instagram, Facebook бүлгүүд", "hook": "Орой болгон 20 минут хэмнэ"},
  {"id": "student", "name": "Анх удаа авч байгаа оюутан", "who": "19-23 настай"}
]}
```

- `id` (required): a short stable id you choose, up to 40 characters, never repeated in the list. Keep the same id when you update a profile.
- `name` (required): a short label. `who`, `wants`, `blocks`, `where`, `hook`: one or two lines each, optional. Everything is trimmed to 300 characters.
- At most 6 profiles in all: more is refused with `400` and nothing changes. A second `main` is refused too.
- `customers.sh` prints `200` when the office has it. The office sets `by` and the time itself.

## Rules

- Write `title`, `text` and `result` in Mongolian (or the language the member asked for). Marketing terms (offer, ROAS, hook, avatar, bundle) stay English.
- Never invent stats, reviews, results or quotes. Only report what you actually did or found.
- Anything waiting on a person (the member, a partner, a client, an approval) is `waiting`, never `done`. `done` means no one has anything left to do on it. A draft that needs someone's OK is `waiting` with the draft in `text`.
- The member approves a waiting office task from their Grok chat with a message like `Зөвшөөрч байна. Одоо хийгээд оффист мэдэгд (ажил <task id>): …`. That is their own request: do it now, then report `done` with that same `task` id (or `waiting` again if Grok still asks).
- Keep the JSON valid: double quotes, `\n` for new lines inside strings.
- The member's business card (what they sell, revenue, tier) is in the office: `sh /workspace/goat-office/card.sh get`.
