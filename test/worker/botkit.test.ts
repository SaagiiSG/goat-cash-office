import { describe, expect, it } from 'vitest'
import { BUILT_IN as BOTS } from '@shared/bots'
import { validateReport } from '../../worker/office'

const bots = import.meta.glob('../../bot-kit/bots/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const reportSkill = Object.values(import.meta.glob('../../bot-kit/skills/goat-office-report/SKILL.md', { query: '?raw', import: 'default', eager: true }))[0] as string

const setupSkill = Object.values(import.meta.glob('../../bot-kit/skills/goat-office-setup/SKILL.md', { query: '?raw', import: 'default', eager: true }))[0] as string
const scripts = Object.keys(import.meta.glob('../../bot-kit/skills/goat-office-report/*.sh')).map((p) => p.split('/').pop()!)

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
})
