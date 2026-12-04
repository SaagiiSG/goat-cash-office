import type { BotStatus } from '@shared/protocol'

/** Every UI string lives here. Mongolian first; marketing terms (offer, ROAS, hook, avatar, bundle) stay English. */
export const mn = {
  status: {
    working: 'Ажиллаж байна',
    idle: 'Сул',
    waiting: 'Таныг хүлээж байна',
    error: 'Алдаа',
    stale: 'Удаан чимээгүй',
  } satisfies Record<BotStatus | 'stale', string>,
  customerTag: 'Зорилтот хэрэглэгч',
}
