# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
React 19 + Vite, react-three-fiber for the 3D office, shadcn (base-nova) + Tailwind v4 + lucide-react for the interface, one Cloudflare Worker + SQLite Durable Object per member. Chosen in the approved design (4 Dec 2026).

## Users
GOAT Academy members: Mongolian small business owners (Facebook/Instagram sellers, Shopify stores), not technical. They already run Grok Bot and most have Claude Pro. They open their own office in a browser, on a laptop or a phone, to see what their 7 GOAT bots are doing, answer them and give them work.

## Product Purpose
A 3D virtual office that is each member's business hub: their Grok bots work at desks, walk to a waiting room when they need the member, carry envelopes when they hand work to each other, and the member chats with them and reads their finished work in the same place. It is the showpiece of the GOAT Academy Skool community and a source of short-form content, so every state has to look good on camera.

## Positioning
The member's real Grok bots, running the GOAT growth-team course skills for the member's revenue tier, shown as Mongolian-warrior helmet bots in a live office the member hosts on their own Cloudflare account. Nothing is shown that a bot did not report; simulation is always labelled.

## Operating Context
- Bots report through a small script; the office receives reports with a bot key and pushes them live.
- Chat goes through the Lead bot's Grok webhook routine; replies come back as reports.
- Onboarding fills a business card (what they sell, where, country, monthly revenue and ad spend in USD, biggest problem, goal, target customer); each answer brings a bot in.
- Tiers from revenue: T1 below $10k/month, T2 $10k–100k, T3 $100k+.
- Grok's own approval cards can't be pressed from outside Grok; the office says to approve in Grok.

## Capabilities and Constraints
- Mongolian UI (Cyrillic); English marketing terms stay (offer, ROAS, hook, avatar, bundle).
- No emojis in the UI; icons only from lucide-react.
- shadcn components only, never hand-rolled controls.
- Works on phones (lighter 3D) and without WebGL (panels still work).
- Free Cloudflare plan; one office per deployment, one owner, password login.
- Claude Studio (video editing and animation) is Drop 2; Drop 1 shows it as "coming soon".

## Brand Commitments
- The helmet bot: white rounded body, dark face screen with glowing round eyes and a small smile, gold trim, steel Mongolian warrior helmet with a grey fur rim, side guards and one brown feather (approved 4 Dec 2026, code-built).
- Bot eye colours carry status: yellow working, dim idle, amber waiting, red error, grey stale.

## Evidence on Hand
No real member data, results or testimonials exist yet. Never invent stats, reviews, results or quotes in UI copy or bot texts.

## Product Principles
1. Show only what happened: a bot that didn't report shows nothing, and simulation says so.
2. The member never leaves the office to act: chat, answers and results live here (Grok approval cards excepted, and named as such).
3. Familiar first: behave like the Grok app members already use (attention badges, @ to pick a bot, ⌘K, Enter to send).
4. Every state is camera-ready: idle, busy, waiting, error and empty all look intentional.

## Accessibility & Inclusion
Every bot is reachable without the 3D (avatar row, lists, ⌘K). Icon-only buttons are labelled. Text contrast at least 4.5:1. Reduced motion turns walks and camera glides into cuts.
