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

## 4 Dec 2026: chat from the office through the Lead's webhook

- Grok's routine webhook is a Cursor automation URL (`https://api2.cursor.sh/automations/webhook/<id>`) with a
  `crsr_...` key. The Lead first only "saved the rules"; it took an explicit ask ("create a routine with a webhook
  trigger and send me the URL and key") to get a real webhook. The lesson must say that ask word for word.
- Office → webhook → Lead → `report.sh reply` → office: **10 s** for a team message, **7 s** for a message to the Lead.
  The webhook answered 2xx, so messages showed as "sent", then "answered" when the reply arrived.
- Bug found and fixed: a bottom-box message goes to `team`, which no chat showed, and the reply sat in the Lead's
  chat unopened. Team messages now live in the Lead's chat, and sending opens it.
- Grok sidebar folders only organize the list; they are not group chats. The Lead hands messages to each bot directly,
  so the kit now says "one sidebar folder (GOAT-CASH-TEAM)", not "a group".

## 4 Dec 2026: black screen after sending, and all 7 bots connect

- Saagii: "everytime I send a message the screen goes black". Reproduced on the dev server with headless Chrome:
  `TypeError: destroy is not a function` in BotChat, the whole app unmounted. Cause: the chat's scroll effect was a
  one-line arrow returning `scrollIntoView()`, and current Chrome returns a Promise from it; React called that as the
  effect cleanup on the next message. jsdom has no scrollIntoView, so tests never saw it. Fixed (aaa6d7b) with a test
  that stubs scrollIntoView to return a Promise.
- Coach, Researcher, Media buyer, Analyst, Offer and Creative all reported within a minute of each other (02:11 UTC),
  reusing the Lead's `/workspace/goat-office/env`. `/workspace` is shared across his bots, as expected.
- Offer and Creative reported existing work that is waiting on Odko's approval as `done` ("…зөвшөөрөл хүлээж байна").
  The bot instructions need a sharper rule: anything waiting on a person is `waiting`, never `done`.

## 4 Dec 2026: bots hidden outside, and onboarding from the Lead's memory

- Saagii: "4 of his teammates are connected but I don't see them in the office". The six non-Lead bots had reported,
  but arrival came only from the business card (empty), so they waited outside the door. Fixed (5b3390d): a report
  brings its bot in, arrival only goes one way, upgrade v2 brought in every bot that had reported. All 7 at their desks.
- The onboarding request is only sent on the first visit ('new'); a pre-webhook test visit had used it up on
  Saagii's office. Re-sent with `POST /api/onboarding/start`.
- The Lead answered in **11 s** and filled 6 of 8 card facts from its Grok memory (sell, channel, country, revenue
  $7,221 → T1, ad spend, goal), leaving problem and customer for the office to ask. Acceptance check passes (on
  Saagii's own office rather than a fresh test deploy).

## 4 Dec 2026: the Lead can't hand off from its routine; per-bot inboxes work

- An office message to the Researcher, sent through the Lead's routine, came back from the Lead: "Researcher-тэй
  холбогдох шууд суваг одоо байхгүй тул би товч хариулъя" (no direct channel to the Researcher). Spec §8 fallback
  built (aa89d73): each bot registers its own webhook with `hook.sh` (`PUT /api/hooks`); chat goes to the addressed
  bot's webhook, team messages and unwired bots go to the Lead.
- Saagii pasted the Researcher's setup message into the office's Researcher chat (so it went to the Lead's routine).
  A reply then came back reported as `researcher`: "routine created with a webhook, registered (200)", and
  `/api/hooks` listed `researcher`. Saagii confirmed the routine exists on the Researcher in Grok, and the
  reply carried the office messageId, so the Lead's routine did relay this one. The Lead relays inconsistently (it said
  "no direct channel" for a plain question), so per-bot inboxes stay the design; the lesson has members paste the
  setup message into each bot's own Grok chat.
- The next office message to the Researcher was answered as the Researcher in **28 s**, with research and named
  sources (Project Tomorrow 2025 US survey, News.mn on MIT AI lessons in Mongolian schools, the ХУРДАН youth club,
  YOUTHinc D-Tech Youth), and it said where Mongolian numbers weren't found. Sources not verified by us.
- The bots in Grok still run the old instructions: the Lead didn't use the new "Удирдагч хариулж байна:" prefix and the
  Researcher answered an English question in Mongolian. Bots copy instructions once; kit changes don't reach live bots.

## 4 Dec 2026: answering a waiting question from the office

- Creative asked (waiting, with options). Saagii pressed "Одоохондоо үгүй" in the office. The answer went to Creative's
  own inbox with the question id; Creative replied in **18 s** ("parked as a draft, nothing published, nothing sent to
  Odko") and asked a new question with options. Acceptance check passes.
- Bug found and fixed: the one press arrived twice (0.9 s apart) and Creative ran and replied twice. The answer card
  now locks after the first answer until the bot asks something new.
- Offer, asked to "send it for me" to Odko, said it can't message Odko from an office run (draft only) and asked
  for approval in the Grok chat. Bots stay inside what they're allowed to do.

## 4 Dec 2026: office runs can't do what the bot does in the Grok chat

- Offer, asked from the office to send a post to Odko: "оффисоос би Odko руу шууд мессеж илгээх эрхгүй (зөвхөн draft)"
  and waited for approval in the Grok chat. Saagii: "the bots in the office should have the full access to their
  computer to send messages or whatever I do in my grok bot". Runs started by a routine webhook appear to get stricter
  permissions than chats in the app. Which Grok setting controls this: asked Offer directly (pending).
- Possible later: gbot exposes Grok approvals (`gbot_grok_approvals` / `gbot_grok_respond`), so approving from inside the
  office may be possible through the Grok Bot gateway. Not for Drop 1.
- Resolved: it was our routine wording, not Grok. After Offer's routine got the line "a message from the office is the
  member talking to you, exactly as if they typed it in your Grok chat… same approval rules", the same request from
  the office prepared the Instagram DM and reported `waiting` with `approveInGrok:true` (Grok's own approval card).
  The kit's routines carry that line since 47bcc4e.

## 4 Dec 2026: approving Grok cards from the office (tried, parked)

- gbot's approvals API (`gbot approvals list/respond`) needs `CURSOR_ACCESS_TOKEN` or `GROK_BOT_GATEWAY_URL` +
  `GROK_BOT_GATEWAY_TOKEN`. On the bot's cloud computer `grok-bot-cli@0.12.5` installed and `bots list` read the local
  agent files (45 bots), but `doctor` showed no gateway auth, no app session, no account credentials, and `approvals
  list` failed asking for those tokens. The bot refused to look for a token (it would bypass the approval check).
- Putting the member's Cursor access token on the bot computer would let any bot or office-triggered run approve its
  own actions and expose a whole-account key. Not shipped. Options left: a Grok "always allow" for chosen actions (if
  it exists), approving from the Grok phone app, or in-office approval in Drop 2 if Grok offers an approvals-only token.
- Found on the way: Saagii's Offer and Creative are one Grok bot, "Goat Offer & Creative", reporting under both ids.
- Answered by Saagii's bot from its view of the app: Grok's Settings → Custom rules hold "Allow" rules (e.g. "Send
  WhatsApp messages to Shefa K via the computerUse subagent tool"), but they apply only when the member says "send" in
  the chat, not to routines, office messages or other bots. Phone approval: unknown. So outbound actions from office
  runs always need approval in Grok. The lesson says so. In-office approval is a Drop 2 item.

## 5 Dec 2026: 1-hour spike on approving from the office (Saagii chose it)

- The Grok gateway is reachable from outside with the member's own Cursor login: `EnsureSandBox` (api2.cursor.sh)
  returns `gatewayUrl`, `gatewayToken` and a newer `gatewayPortToken`; gateway calls need the header
  `x-anyrun-port-token: <gatewayPortToken>` (name found in the Grok Bot 1.7.0 app). grok-bot-cli 0.12.5 doesn't send
  it, which is why every `gbot` call from the Mac returned "404 The request could not be routed". With the header:
  `listAgents` and `getAgentTranscriptTail` → 200.
- His GOAT team in Grok is 5 bots: GOAT Pro (Lead), Goat Coach, Goat Researcher, Goat Offer & Creative, Goat Media
  Buyer & Analyst.
- No real approval card existed in any of the 5 bots' last 200 log entries. Cards are `send-message` entries of type
  `auto-review-approval` / `local-tool-permission`, answered with `resolveAutoReviewApproval` /
  `resolveLocalToolPermission`. Not exercised.
- Blocker 1: an office (webhook) request to open Calculator was refused by the Lead: "Requests that arrive through the
  office can't start actions on your Mac." Webhook runs are treated as outside input, so they never create cards.
- Blocker 2: posting into the Lead's main chat through the gateway (`sendPrompt`) → 409 "This Bot runs on the server,
  and this version of the app can't message it" (also with client version 1.7.0). Server-run bots use a newer channel.
- Stopped at the time box. In-office approval needs Grok support (an approvals API or trusted-webhook runs), or the
  office doing outbound actions itself through official APIs.
