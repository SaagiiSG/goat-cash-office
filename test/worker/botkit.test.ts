import { describe, expect, it } from 'vitest'
import { BUILT_IN as BOTS } from '@shared/bots'
import { validateReport } from '../../worker/office'

const bots = import.meta.glob('../../bot-kit/bots/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const reportSkill = Object.values(import.meta.glob('../../bot-kit/skills/goat-office-report/SKILL.md', { query: '?raw', import: 'default', eager: true }))[0] as string

const setupSkill = Object.values(import.meta.glob('../../bot-kit/skills/goat-office-setup/SKILL.md', { query: '?raw', import: 'default', eager: true }))[0] as string
const scripts = Object.keys(import.meta.glob('../../bot-kit/skills/goat-office-report/*.sh')).map((p) => p.split('/').pop()!)

const lesson = Object.values(import.meta.glob('../../docs/lesson-steps.md', { query: '?raw', import: 'default', eager: true }))[0] as string

const jsonBlocks = (md: string) => [...md.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1])

describe('bot kit', () => {
  it('has instructions for all 7 bots, each using the report script', () => {
    for (const b of BOTS) {
      const md = bots[`../../bot-kit/bots/${b.id}.md`]
      expect(md, b.id).toBeDefined()
      expect(md).toContain('report.sh')
    }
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
})
