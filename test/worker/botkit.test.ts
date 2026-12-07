import { describe, expect, it } from 'vitest'
import { BUILT_IN as BOTS } from '@shared/bots'
import { validateReport } from '../../worker/office'

const bots = import.meta.glob('../../bot-kit/bots/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const reportSkill = Object.values(import.meta.glob('../../bot-kit/skills/goat-office-report/SKILL.md', { query: '?raw', import: 'default', eager: true }))[0] as string

const setupSkill = Object.values(import.meta.glob('../../bot-kit/skills/goat-office-setup/SKILL.md', { query: '?raw', import: 'default', eager: true }))[0] as string
const scripts = Object.keys(import.meta.glob('../../bot-kit/skills/goat-office-report/*.sh')).map((p) => p.split('/').pop()!)

const lesson = Object.values(import.meta.glob('../../docs/lesson-steps.md', { query: '?raw', import: 'default', eager: true }))[0] as string

const updateFile = Object.values(import.meta.glob('../../bot-kit/updates/connect-team-lead.txt', { query: '?raw', import: 'default', eager: true }))[0] as string | undefined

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

  it('asks no bot to set up an office inbox routine: the office opens Grok chats instead', () => {
    for (const b of BOTS) expect(bots[`../../bot-kit/bots/${b.id}.md`], b.id).not.toMatch(/inbox-routine\.md|GROK_WEBHOOK/)
    expect(setupSkill).not.toMatch(/inbox-routine\.md|GROK_WEBHOOK/)
  })

  it('copies every office script into the shared workspace, on install and on update', () => {
    const copies = setupSkill.split('\n').filter((l) => l.startsWith('cp ') && l.includes('goat-office-report/'))
    expect(copies).toHaveLength(2)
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
        expect(t).toMatch(/first line it prints is not 204 \(report\.sh\) or 200 \(grok-link\.sh\)/)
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

  it('has customers.sh, documented, and the Researcher writes profiles from memory and research only', async () => {
    expect(scripts).toContain('customers.sh')
    expect(reportSkill).toContain('customers.sh')
    const researcher = bots['../../bot-kit/bots/researcher.md']
    expect(researcher).toContain('customers.sh')
    expect(researcher).toMatch(/memory and research/i)
    expect(researcher).toMatch(/never (make|invent)/i)
    expect(researcher).toContain('"main"')
  })
})
