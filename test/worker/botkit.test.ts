import { describe, expect, it } from 'vitest'
import { BUILT_IN as BOTS } from '@shared/bots'
import { validateReport } from '../../worker/office'
import { mn } from '@/i18n/mn'

const bots = import.meta.glob('../../bot-kit/bots/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const reportSkill = Object.values(import.meta.glob('../../bot-kit/skills/goat-office-report/SKILL.md', { query: '?raw', import: 'default', eager: true }))[0] as string

const setupSkill = Object.values(import.meta.glob('../../bot-kit/skills/goat-office-setup/SKILL.md', { query: '?raw', import: 'default', eager: true }))[0] as string
const scripts = Object.keys(import.meta.glob('../../bot-kit/skills/goat-office-report/*.sh')).map((p) => p.split('/').pop()!)

const lesson = Object.values(import.meta.glob('../../docs/lesson-steps.md', { query: '?raw', import: 'default', eager: true }))[0] as string

const updateFile = Object.values(import.meta.glob('../../bot-kit/updates/connect-team-lead.txt', { query: '?raw', import: 'default', eager: true }))[0] as string | undefined
const chatUpdate = Object.values(import.meta.glob('../../bot-kit/updates/office-chat-lead.txt', { query: '?raw', import: 'default', eager: true }))[0] as string | undefined

// The one inbox text: set-up steps plus the routine instruction every bot (the Lead too) pastes into its routine.
const routine = (Object.values(import.meta.glob('../../bot-kit/office-inbox-routine.md', { query: '?raw', import: 'default', eager: true }))[0] as string | undefined) ?? ''
const SKILL_LINE = 'cat /workspace/goat-office/app/bot-kit/skills/goat-office-report/SKILL.md 2>/dev/null || curl -sSfL https://raw.githubusercontent.com/SaagiiSG/goat-cash-office/HEAD/bot-kit/skills/goat-office-report/SKILL.md'
const ROUTINE_LINE = 'cat /workspace/goat-office/app/bot-kit/office-inbox-routine.md 2>/dev/null || curl -sSfL https://raw.githubusercontent.com/SaagiiSG/goat-cash-office/HEAD/bot-kit/office-inbox-routine.md'

const section = (md: string, from: string, to: string) => md.split(from)[1]?.split(to)[0] ?? ''

const jsonBlocks = (md: string) => [...md.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1])

describe('bot kit', () => {
  it('has instructions for all 7 bots, each using the report script', () => {
    for (const b of BOTS) {
      const md = bots[`../../bot-kit/bots/${b.id}.md`]
      expect(md, b.id).toBeDefined()
      expect(md).toContain('report.sh')
    }
  })

  it('downloads code only from the default branch, never from main (main holds the empty scaffold)', () => {
    for (const md of [setupSkill, lesson]) expect(md).not.toMatch(/goat-cash-office\/(archive\/refs\/heads\/main|main\/)/)
    expect(setupSkill).toContain('https://api.github.com/repos/SaagiiSG/goat-cash-office/tarball')
    expect(setupSkill).toContain('https://raw.githubusercontent.com/SaagiiSG/goat-cash-office/HEAD/')
  })

  describe('office inbox', () => {
    const flat = (t: string) => t.replace(/\s+/g, ' ')
    const setUp = flat(section(routine, '## Set up', '\n## '))
    const instruction = section(routine, '## Routine instruction', '\n## ')
    const connect = section(setupSkill, '## Connect the team', '\n## ')
    const checkin = connect.match(/```text\n(GOAT office check-in[\s\S]*?)```/)?.[1] ?? ''

    it('keeps one routine file, and every kit text points at it, never at the 4 Dec texts', () => {
      expect(routine).not.toBe('')
      expect(Object.keys(import.meta.glob('../../bot-kit/**/*inbox-routine*'))).toEqual(['../../bot-kit/office-inbox-routine.md'])
      const texts = { ...bots, setupSkill, reportSkill, updateFile: updateFile ?? '', chatUpdate: chatUpdate ?? '' }
      for (const [name, t] of Object.entries(texts)) expect(t, name).not.toMatch(/bot-inbox-routine|lead-inbox-routine|GROK_WEBHOOK/)
    })

    it('set-up: one routine named exactly "GOAT office inbox" with a webhook trigger, reused never doubled, registered with hook.sh', () => {
      expect(setUp).toMatch(/create a routine named exactly \*\*GOAT office inbox\*\* with a \*\*webhook\*\* trigger/)
      expect(setUp).toMatch(/already have a routine named exactly \*\*GOAT office inbox\*\*, reuse it: replace its instruction/)
      expect(setUp).toMatch(/never make a second one/i)
      expect(setUp).toContain("sh /workspace/goat-office/hook.sh <office id> '<webhook url>' '<webhook key>'")
      expect(setUp).toMatch(/won't show the key[^.]*again, make a new key[^.]*on that same routine/)
      expect(setUp).toMatch(/URL and key go only into the `hook\.sh` arguments\. Never write them in a reply, a report/)
      expect(setUp).toMatch(/for yourself only, never for another bot/)
    })

    it('routine instruction: only the Lead follows the Lead block, and only the Lead gets team messages', () => {
      expect(instruction).toContain('**Lead only: skip this block if you are not the Lead.**')
      expect(flat(instruction)).toMatch(/`team`, which only ever reaches the Lead/)
    })

    it('routine instruction: the Lead replies as lead, never as the reserved team id', () => {
      expect(flat(instruction)).toContain('`bot` is your own office id: the `to` value (the Lead: `lead`, because `to` can be `team`)')
    })

    it('customer profiles reach existing offices: the routine points at the skill section, set-up fetches customers.sh, the ask names the section', () => {
      expect(flat(instruction)).toContain('"Customer profiles"')
      expect(instruction).toContain(SKILL_LINE)
      expect(setUp).toContain('for f in hook.sh customers.sh; do [ -f "$f" ] || curl -sSfLO "https://raw.githubusercontent.com/SaagiiSG/goat-cash-office/HEAD/bot-kit/skills/goat-office-report/$f"; done')
      for (const ask of [mn.customers.askText(), mn.customers.askText('Ээж', ['Хэн бэ'])]) {
        expect(ask).toContain('goat-office-report')
        expect(ask).toContain('Customer profiles')
      }
    })

    it('routine instruction: reply with replyTo under your own id only', () => {
      expect(instruction).toContain('"kind":"reply","replyTo":"<messageId>"')
      expect(instruction).toMatch(/never report as another bot/i)
    })

    it('routine instruction: a permission card or a Mac action ends as a self-contained approveInGrok waiting', () => {
      const rule = flat(instruction.split('\n- ').find((p) => p.includes('"approveInGrok":true')) ?? '')
      expect(rule).toMatch(/When the job needs a permission card [^.]*or an action on the Mac, don't try it here/)
      expect(rule).toMatch(/report `waiting` with `"approveInGrok":true` and a question that stands on its own: exactly what to send, post or run, and where/)
      expect(rule).toMatch(/can't see this run/)
    })

    it("routine instruction: the Lead answers team messages itself, never through SendToAgent (4 Dec finding)", () => {
      expect(instruction).toContain('Удирдагч хариулж байна:')
      expect(flat(instruction)).toMatch(/which bot to write to in the office/)
      expect(instruction).toMatch(/never write as that bot/)
      const sendLines = instruction.split('\n').filter((l) => l.includes('SendToAgent'))
      expect(sendLines.length).toBeGreaterThan(0)
      for (const l of sendLines) expect(l).toMatch(/don't use SendToAgent/)
    })

    it('routine instruction: every report example is one the office accepts', () => {
      const examples = [...instruction.matchAll(/report\.sh '(\{[^']*\})'/g)].map((m) => m[1].replaceAll('<your office id>', 'researcher'))
      expect(examples.length).toBeGreaterThanOrEqual(2)
      for (const e of examples) expect(validateReport(JSON.parse(e)).ok, e).toBe(true)
    })

    it('connect: the check-in sets up each bot\'s inbox from the routine file, and the Lead sets up its own', () => {
      expect(checkin).toContain('"GOAT office inbox"')
      expect(checkin).toMatch(/never make a second one/i)
      expect(checkin).toContain(ROUTINE_LINE)
      expect(checkin).toMatch(/webhook URL and key go only into the hook\.sh arguments/)
      const one = section(connect, '1. **Check yourself in first**', '\n2. ')
      expect(one).toContain('$OFFICE_URL/api/hooks')
      expect(one).toMatch(/If `lead` is not in `wired`/)
      expect(one).toMatch(/step 3 of the check-in message/)
    })

    it('connect: a full connect leaves connected bots alone, a retry always messages, a bot still without an inbox gets a short paste-in', () => {
      const three = flat(section(connect, '3. **Pick the GOAT bots', '\n4. '))
      expect(three).toMatch(/skip every bot whose office ids are all in `connected`/)
      expect(three).not.toContain('`wired`')
      expect(flat(section(connect, '1. **Check yourself in first**', '\n2. '))).toMatch(/`connected` the ones that checked in, saved their Grok id and have their inbox/)
      expect(section(connect, '6. **Retry.**', '\n7. ')).toMatch(/even if it is in `connected`/)
      const seven = section(connect, '7. **Wait for replies**', '\nRules:')
      expect(seven).toContain('/api/hooks')
      expect(seven).toContain('Inbox дутуу')
      const paste = seven.match(/```text\n([\s\S]*?)```/)?.[1] ?? ''
      expect(paste).toContain(ROUTINE_LINE)
      expect(paste.trim().split('\n').length).toBeLessThanOrEqual(3)
      expect(connect).toMatch(/never save a Grok link or an inbox for another bot/i)
      expect(connect).toMatch(/URL and key go only into `hook\.sh` arguments/)
    })

    it('tells every bot its office messages reach its own inbox, never that the office opens its Grok chat', () => {
      for (const b of BOTS) {
        const md = bots[`../../bot-kit/bots/${b.id}.md`]
        expect(md, b.id).toContain('GOAT office inbox')
        expect(md, b.id).toContain('office-inbox-routine.md')
        expect(md, b.id).not.toMatch(/opens your Grok chat/)
      }
      expect(setupSkill).not.toMatch(/Everything the member types to a bot in the office/)
    })

    it('lets your own bot set up its inbox from the same routine file', () => {
      const own = section(reportSkill, '## Add your own bot', '\n## ')
      expect(own).toContain(ROUTINE_LINE)
      expect(own).toContain('hook.sh')
      expect(lesson.split('### Өөрийн bot нэмэх')[1].split('\n### ')[0]).toContain(ROUTINE_LINE)
    })

    it('has a lesson where talking happens in the office and Grok opens only to approve', () => {
      expect(lesson).not.toMatch(/Ярих нь Grok дээр|Grok чат таны мессеж бичигдсэн нээгдэнэ|Grok дээр тэр bot-ын чат бичигдсэн/)
      expect(section(lesson, '### 5. Оффисоо нээх', '\n### ')).toMatch(/хариу нь оффист ирнэ/)
      expect(section(lesson, '### 5. Оффисоо нээх', '\n### ')).toContain('Inbox дутуу')
      expect(lesson).toMatch(/Grok зөвхөн \*\*Grok-д зөвшөөрөх\*\*/)
      expect(section(lesson, '### Зөвшөөрөл', '\n### ')).toMatch(/Mac/)
    })

    it('ships office-chat-lead.txt: the Connect section verbatim, and one refresh of every routine', () => {
      expect(chatUpdate).toBeDefined()
      expect(chatUpdate).toContain(section(setupSkill, '## Connect the team', '\n## ').trim())
      expect(chatUpdate).toContain('replace the section under the heading "## Connect the team"')
      expect(chatUpdate).not.toContain('Once only')
      expect(chatUpdate).toContain('Then reply "added" and do nothing else yet.')
      expect(chatUpdate).toContain('Never print any token, password, webhook URL or webhook key.')
    })

    it('documents `Багаа оффист холбо: бүгд`, which refreshes every bot and ignores `connected`', () => {
      const all = flat(connect)
      expect(all).toContain('`Багаа оффист холбо: бүгд`')
      expect(all).toMatch(/`Багаа оффист холбо: бүгд`[^.]*skip nobody[^.]*also the ones in `connected`/)
      expect(all).toMatch(/for each bot whether it answered "done" \(its hook\.sh printed 200\)/)
      for (const t of [chatUpdate!, updateFile!]) expect(t).toContain(connect.trim())
    })

    it('never has the Lead ask a bot for its hook.sh run: its command line holds the webhook URL and key', () => {
      for (const [name, t] of [['setup SKILL.md', connect], ['connect-team-lead.txt', updateFile!], ['office-chat-lead.txt', chatUpdate!]] as const) {
        expect(flat(t), name).not.toMatch(/hook\.sh (result|output|run)/i)
        expect(flat(t), name).toContain('never ask a bot for the command it ran or what it printed')
      }
    })

    it('tells a live office how to start the upgrade when the connect button is hidden', () => {
      const preface = chatUpdate!.split('\n\nLead:')[0]
      expect(preface).toContain('write `Багаа оффист холбо: бүгд` to the Lead yourself')
      expect(preface).toMatch(/button is hidden when every role already looks connected/)
      expect(section(lesson, '### Шинэчлэх', '\n### ')).toMatch(/өөрөө `Багаа оффист холбо: бүгд` гэж бичнэ/)
    })
  })

  it('copies every office script into the shared workspace, on install, on update and when already current', () => {
    const copies = setupSkill.split('\n').filter((l) => l.startsWith('cp ') && l.includes('goat-office-report/'))
    expect(copies).toHaveLength(3)
    for (const line of copies) for (const s of scripts) expect(line, s).toContain(`goat-office-report/${s}`)
  })

  it('only shows example reports the office accepts', () => {
    const blocks = jsonBlocks(reportSkill)
    expect(blocks.length).toBeGreaterThanOrEqual(6)
    for (const block of blocks) {
      const r = validateReport(JSON.parse(block))
      expect(r.ok, block).toBe(true)
    }
  })

  it('shows every report kind at least once', () => {
    const kinds = new Set(jsonBlocks(reportSkill).map((b) => JSON.parse(b).kind))
    for (const k of ['start', 'step', 'waiting', 'error', 'done', 'reply']) expect(kinds.has(k), k).toBe(true)
  })

  it('documents name, team and with with valid examples', () => {
    const reports = jsonBlocks(reportSkill).map((b) => JSON.parse(b))
    expect(reports.some((r) => r.name && r.team)).toBe(true)
    expect(reports.some((r) => Array.isArray(r.with) && r.with.length)).toBe(true)
    expect(reportSkill).toContain('Add your own bot')
    expect(reportSkill).toContain('grok-link.sh')
  })

  it('tells every bot to use with when working with a teammate', () => {
    for (const b of BOTS) expect(bots[`../../bot-kit/bots/${b.id}.md`], b.id).toContain('"with"')
  })

  it('has a lesson section for adding your own bot', () => {
    expect(lesson).toContain('Өөрийн bot нэмэх')
  })

  it("gives your own bot's full id rule in the lesson: starts with a letter, up to 32 characters", () => {
    const own = lesson.split('### Өөрийн bot нэмэх')[1].split('\n### ')[0]
    expect(own).toMatch(/үсгээр эхэл/)
    expect(own).toMatch(/32 тэмдэгт/)
  })

  it('says the first report comes before the Grok link for your own bot', () => {
    const section = reportSkill.split('## Add your own bot')[1].split('\n## ')[0]
    expect(section.indexOf('first report')).toBeGreaterThan(-1)
    expect(section).toMatch(/after that first report[^\n]*grok-link\.sh/i)
    expect(setupSkill).toMatch(/own bot[^\n]*first report/i)
    const own = lesson.split('### Өөрийн bot нэмэх')[1].split('\n### ')[0]
    expect(own).not.toContain('6-р алхам')
    expect(own).toContain('grok-link.sh')
  })

  describe('connect the team', () => {
    const description = setupSkill.match(/^description: (.*)$/m)![1]
    const connect = section(setupSkill, '## Connect the team', '\n## ')

    it('wakes on the trigger phrase and has a Connect the team section with the rules', () => {
      expect(description).toContain('Багаа оффист холбо')
      expect(connect).toContain('SendToAgent')
      expect(connect).toContain('Goat <role>')
      for (const w of ['Lead', 'Coach', 'Researcher', 'Offer', 'Creative', 'Media Buyer', 'Analyst']) expect(connect, w).toContain(w)
      expect(connect).toContain('"kind":"checkin"')
      expect(connect).toContain('/home/box/agent-data/agents/<id>/profile.json')
      expect(connect).toContain('Багаа оффист холбо: <office id>')
      expect(connect).toMatch(/never message bots other than/i)
      expect(connect).toMatch(/never (report|save)[^\n]*another bot/i)
      expect(connect).toMatch(/never guess/i)
      expect(connect).toContain('not found')
    })

    it('no longer asks for seven Share links, and the Lead saves its own Grok id in step 5', () => {
      const six = section(setupSkill, '## 6.', '\n## 7.')
      expect(six).not.toMatch(/долоон холбоос/i)
      expect(six).not.toContain('Share → Copy link')
      expect(section(setupSkill, '## 5.', '\n## 6.')).toMatch(/grok-link\.sh lead/)
    })

    it('pins the review fixes: success check, no other reports, role names, roster cut-off, check-in order', () => {
      for (const t of [connect, updateFile!]) {
        expect(t).toMatch(/first line it prints is not 204 \(report\.sh\) or 200 \(grok-link\.sh and hook\.sh\)/)
        expect(t).not.toContain('prints anything other than')
        expect(t).toContain('Send no other report for this check-in: no start, step or done.')
        const flat = t.replace(/\s+/g, ' ')
        expect(flat).toContain('Lead→lead, Coach→coach, Researcher→researcher, Offer→offer, Creative→creative, Media Buyer→media, Analyst→analyst')
        expect(flat).toMatch(/retry for `lead` means you check yourself in again/)
        expect(flat).toMatch(/can't see that role's bot in its roster.*paste into that bot's own Grok chat/)
      }
      const para = reportSkill.split('\n').find((l) => l.startsWith('The Lead asks you to check in'))!
      expect(para.indexOf('First read your own Grok bot id')).toBeGreaterThan(-1)
      expect(para.indexOf('First read your own Grok bot id')).toBeLessThan(para.indexOf('send one `checkin`'))
      expect(para.indexOf('send one `checkin`')).toBeLessThan(para.indexOf('grok-link.sh'))
    })

    it('documents the checkin kind with a valid example', () => {
      const kinds = jsonBlocks(reportSkill).map((b) => JSON.parse(b))
      const ex = kinds.find((r) => r.kind === 'checkin')
      expect(ex).toBeDefined()
      expect(validateReport(ex).ok).toBe(true)
    })

    it('has a lesson that uses the button, asks no seven links, and keeps the Goat names', () => {
      expect(lesson).toContain('Бүх bot-оо холбох')
      expect(lesson).not.toMatch(/долоон холбоос/i)
      expect(lesson).not.toContain('Share → Copy link')
      expect(lesson).toMatch(/Goat/)
      expect(lesson).toMatch(/нэрийг.*солих/s)
    })

    it('ships the paste-in update for an existing Lead', () => {
      expect(updateFile).toBeDefined()
      expect(updateFile).toContain('## Connect the team')
      expect(updateFile).toContain('SendToAgent')
    })

    it('fix round 1: bots check in only as the ids they report as', () => {
      for (const t of [connect, updateFile!]) {
        expect(t).toContain('"bot"')
        expect(t).not.toMatch(/every office id in your own Instructions/i)
        expect(t).toMatch(/not the ids you hand work to/i)
        expect(t).toMatch(/skip yourself/i)
        expect(t).toContain('failed:')
        expect(t).toContain('/home/box/agent-data/agents/<id>/profile.json')
      }
      expect(updateFile).not.toContain('(see step 5)')
    })

    it('fix round 1: lesson troubleshooting and recording script match the real flow', () => {
      const trouble = section(lesson, '### Асуудал гарвал', '\n## ')
      expect(trouble).not.toMatch(/Бүх bot-оо холбох[^\n]*дахин/)
      expect(trouble).toContain('Багаа оффист холбо:')
      const script = lesson.split('## Бичлэгийн скрипт')[1]
      expect(script).not.toMatch(/асуултад хариулахад bot-ууд/)
      expect(script.indexOf('нэвтэрнэ')).toBeLessThan(script.indexOf('Бүх bot-оо холбох'))
    })

    it('fills the business card from the Lead memory before the fan-out, and reports what it filled', () => {
      for (const t of [connect, updateFile!]) {
        const cardAt = t.indexOf('card.sh get')
        expect(cardAt).toBeGreaterThan(-1)
        expect(cardAt).toBeGreaterThan(t.indexOf('"kind":"checkin"'))
        expect(cardAt).toBeLessThan(t.indexOf('**Message each picked bot**'))
        expect(t).toContain('card.sh put')
        expect(t).toMatch(/never guess or invent/i)
        expect(t).toMatch(/never overwrite a key the card already has/i)
        expect(t).toMatch(/which card facts you filled and which you left/i)
        const ex = t.match(/card\.sh put '(\{[^']*\})'/)![1]
        const facts = JSON.parse(ex).facts
        const ok = ['sell', 'channel', 'country', 'problem', 'goal', 'customer', 'revenueUsd', 'adSpendUsd']
        for (const [k, v] of Object.entries(facts)) {
          expect(ok).toContain(k)
          expect(typeof v).toBe(k.endsWith('Usd') ? 'number' : 'string')
        }
      }
    })

    it('fix round 2: the update file keeps its preamble and carries the setup section verbatim', () => {
      const lines = updateFile!.split('\n')
      expect(lines).toContain('## Connect the team')
      expect(updateFile).toContain('under the heading "## Connect the team".')
      expect(updateFile).toContain('keep it as standing instructions instead')
      expect(updateFile).toContain('Then reply "added" and do nothing else yet.')
      expect(updateFile).toContain('Never print any token or password.')
      const sec = section(setupSkill, '## Connect the team', '\n## ').trim()
      expect(updateFile).toContain(sec)
    })
  })

  it('Customer profiles: read the current list first, send it whole, and the other bots read it too', () => {
    const cp = section(reportSkill, '## Customer profiles', '\n## ')
    expect(cp).toContain('. /workspace/goat-office/env; curl -sS -H "Authorization: Bearer $BOT_KEY" "$OFFICE_URL/api/customers"; echo')
    expect(cp.replace(/\s+/g, ' ')).toMatch(/Read the current list first, change only what you learned, and send the whole list back/)
    expect(cp.replace(/\s+/g, ' ')).toMatch(/Offer, Creative and Media read the same list/)
  })

  it('has customers.sh, documented, and the Researcher writes profiles from memory and research only', async () => {
    expect(scripts).toContain('customers.sh')
    expect(reportSkill).toContain('customers.sh')
    const researcher = bots['../../bot-kit/bots/researcher.md']
    expect(researcher).toContain('customers.sh')
    expect(researcher).toMatch(/memory and research/i)
    expect(researcher).toMatch(/never (make|invent)/i)
    expect(researcher).toContain('"main"')
  })

  it('the Lead update refreshes the bot copy even when the office is already current, without deploying', () => {
    const update = section(setupSkill, '## Update ("оффисоо шинэчил")', '\n## ')
    const [, current] = update.split('If the office is already on the newest tag')
    expect(current, 'equal-version case').toBeDefined()
    expect(current).toContain('git checkout --quiet "$(git tag --sort=-v:refname | head -1)"')
    expect(current).toContain('customers.sh')
    expect(current).not.toContain('npm run deploy')
    expect(current).not.toMatch(/Cloudflare token again/)
  })
})
