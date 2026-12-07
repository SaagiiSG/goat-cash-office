import { botInfo } from '@shared/bots'
import type { BotId, BotState, CustomerProfile, BotStatus, LiveEvent, ReportKind, Task } from '@shared/protocol'

export interface SimStep {
  atMs: number
  event: LiveEvent
}

// Small seeded PRNG so a seed always plays the same day.
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Beat = { at: number; bot: BotId; kind: ReportKind; task: string; title?: string; text: string; step?: string; result?: string; handoffTo?: BotId; with?: BotId[]; options?: string[]; approveInGrok?: boolean }

// A bot that is not one of the GOAT seven, to show the office working for any reporting bot.
const EXTRA_BOTS: Record<string, { name: string; team: string }> = { sales: { name: 'Борлуулагч', team: 'Борлуулалт' } }

// Copy is generic on purpose: simulation must not look like real business numbers.
const SCRIPT: Beat[] = [
  { at: 0, bot: 'lead', kind: 'start', task: 'sim-plan', title: 'Энэ долоо хоногийн төлөвлөгөө', text: 'Төлөвлөгөө гаргаж байна' },
  { at: 1500, bot: 'researcher', kind: 'start', task: 'sim-research', title: 'Бүтээгдэхүүний 5 санаа шалгах', text: 'Санаануудыг цуглуулж байна', step: '1/3' },
  { at: 3000, bot: 'creative', kind: 'start', task: 'sim-hooks', title: '3 hook бичих', text: 'Эхний hook', step: '1/4' },
  { at: 4500, bot: 'media', kind: 'start', task: 'sim-campaign', title: 'Шинэ кампанит ажлын тохиргоо', text: 'Тохиргоо хийж байна' },
  { at: 6000, bot: 'researcher', kind: 'step', task: 'sim-research', text: 'Өрсөлдөгчдийг шалгаж байна', step: '2/3' },
  { at: 7500, bot: 'offer', kind: 'waiting', task: 'sim-bundle', title: 'Bundle-ийн үнэ', text: 'Bundle-ийн үнийг өөрчлөх үү?', options: ['A хувилбар', 'B хувилбар', 'Үгүй'] },
  { at: 9000, bot: 'creative', kind: 'step', task: 'sim-hooks', text: 'Хоёр дахь hook', step: '2/4' },
  { at: 10500, bot: 'analyst', kind: 'error', task: 'sim-review', title: 'Өнгөрсөн долоо хоногийн зар', text: 'Meta-ийн нэвтрэлт дууссан' },
  { at: 12000, bot: 'lead', kind: 'done', task: 'sim-plan', text: 'Төлөвлөгөө бэлэн', result: '## Энэ долоо хоног\n\n1. Нэг offer турших\n2. 3 шинэ hook бичих\n3. Үр дүнг 7 хоногийн дараа шалгах' },
  { at: 14000, bot: 'researcher', kind: 'done', task: 'sim-research', text: 'Санаанууд бэлэн', result: '## Шалгасан санаанууд\n\n- Санаа 1: хүсэл тод\n- Санаа 2: өрсөлдөгч олон\n- Санаа 3: шинэ механизм', handoffTo: 'creative' },
  { at: 16000, bot: 'creative', kind: 'step', task: 'sim-hooks', text: 'Гурав дахь hook', step: '3/4' },
  { at: 18000, bot: 'media', kind: 'step', task: 'sim-campaign', text: 'Төсөв тохируулж байна' },
  // a working-with meeting long enough to see (spec §10): the Lead has been free since 12 s, the coach works until 28 s
  { at: 20000, bot: 'coach', kind: 'start', task: 'sim-goal', title: 'Долоо хоногийн зорилго', text: 'Зорилгоо тодорхойлж байна', with: ['lead'] },
  { at: 21000, bot: 'sales', kind: 'start', task: 'sim-outreach', title: 'Хэрэглэгчдэд мессеж илгээх', text: 'Жагсаалт гаргаж байна', with: ['researcher'] },
  { at: 22500, bot: 'sales', kind: 'done', task: 'sim-outreach', text: 'Мессеж бэлэн', result: '## Жагсаалт\n\n- 12 хэрэглэгч', handoffTo: 'offer' },
  { at: 24000, bot: 'creative', kind: 'done', task: 'sim-hooks', text: 'Hook бэлэн', result: '## 3 hook\n\n1. …\n2. …\n3. …', handoffTo: 'media' },
  { at: 26000, bot: 'media', kind: 'waiting', task: 'sim-campaign', text: 'Зар эхлүүлэхэд таны зөвшөөрөл хэрэгтэй', approveInGrok: true },
  { at: 28000, bot: 'coach', kind: 'done', task: 'sim-goal', text: 'Зорилго бэлэн', result: 'Энэ долоо хоногт нэг л зүйлд төвлөр: offer.' },
]

// Made-up demo profiles for the dev preview only; they never ship as a member's data.
const DEMO_CUSTOMERS: CustomerProfile[] = [
  { id: 'demo-main', name: 'Ажилтай залуу ээж', main: true, who: 'Демо: 28-35 настай, ажилтай, нэг хүүхэдтэй', wants: 'Цаг хэмнэх', blocks: 'Чанарт эргэлздэг', where: 'Instagram', hook: 'Орой болгон 20 минут хэмнэ', by: 'researcher', updatedAt: 0 },
  { id: 'demo-student', name: 'Анх удаа авч байгаа оюутан', who: 'Демо: 19-23 настай', wants: 'Хямд, хурдан', by: 'researcher', updatedAt: 0 },
  { id: 'demo-gift', name: 'Бэлэг хайж байгаа найз', who: 'Демо: баярын өмнө ирдэг', by: 'researcher', updatedAt: 0 },
]

const STATUS_OF: Record<ReportKind, BotStatus> = { start: 'working', step: 'working', waiting: 'waiting', error: 'error', done: 'idle', reply: 'idle', idle: 'idle', checkin: 'idle' }

export function simulateDay(seed: number): SimStep[] {
  const rand = mulberry32(seed)
  const tasks = new Map<string, Task>()
  const steps: SimStep[] = [{ atMs: 0, event: { type: 'customers', customers: DEMO_CUSTOMERS } }]
  let feedId = 1_000_000
  let last = 0
  for (const beat of SCRIPT) {
    const at = Math.max(last, beat.at + Math.round((rand() - 0.5) * 800))
    last = at
    const prev = tasks.get(beat.task)
    const status: Task['status'] = beat.kind === 'done' ? 'done' : beat.kind === 'waiting' ? 'waiting' : beat.kind === 'error' ? 'error' : 'active'
    const task: Task = { id: beat.task, bot: beat.bot, title: prev?.title ?? beat.title ?? beat.text, status, startedAt: prev?.startedAt ?? at, updatedAt: at }
    const step = beat.step ?? prev?.step
    if (step) task.step = step
    if (beat.result) task.result = beat.result
    if (beat.handoffTo) task.handoffTo = beat.handoffTo
    const mates = beat.with ?? prev?.with
    if (mates) task.with = mates
    if (beat.kind === 'waiting') task.question = { id: `q-${beat.task}`, text: beat.text, ...(beat.options ? { options: beat.options } : {}), ...(beat.approveInGrok ? { approveInGrok: true } : {}) }
    tasks.set(beat.task, task)
    const info = botInfo(beat.bot)
    const bot: BotState = { id: beat.bot, name: EXTRA_BOTS[beat.bot]?.name ?? info.nameMn, team: EXTRA_BOTS[beat.bot]?.team ?? info.team, builtIn: info.builtIn, status: STATUS_OF[beat.kind], updatedAt: at, arrived: true, reported: true, lastText: beat.text }
    if (beat.kind !== 'done') bot.taskId = beat.task
    steps.push({ atMs: at, event: { type: 'task', task } })
    steps.push({ atMs: at, event: { type: 'bot', bot } })
    steps.push({ atMs: at, event: { type: 'feed', item: { id: feedId++, at, bot: beat.bot, kind: beat.kind, text: beat.text, ...(beat.handoffTo ? { handoffTo: beat.handoffTo } : {}) } } })
  }
  return steps
}

/** Move a simulated event's relative times onto the wall clock. */
export function shiftEvent(e: LiveEvent, t0: number): LiveEvent {
  switch (e.type) {
    case 'task':
      return { ...e, task: { ...e.task, startedAt: e.task.startedAt + t0, updatedAt: e.task.updatedAt + t0 } }
    case 'bot':
      return { ...e, bot: { ...e.bot, updatedAt: e.bot.updatedAt + t0 } }
    case 'feed':
      return { ...e, item: { ...e.item, at: e.item.at + t0 } }
    case 'customers':
      return { ...e, customers: e.customers.map((c) => ({ ...c, updatedAt: c.updatedAt + t0 })) }
    default:
      return e
  }
}
