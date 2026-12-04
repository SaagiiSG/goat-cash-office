import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Card, Snapshot } from '@shared/protocol'
import { emptySnapshot } from '@/state/reducer'
import { CardEditor } from '@/ui/CardEditor'
import { Onboarding } from '@/ui/Onboarding'

const snap = (card: Card, onboarding: Snapshot['onboarding'] = 'asking'): Snapshot => ({ ...emptySnapshot(), card, onboarding })

describe('Onboarding', () => {
  it('starts with what they sell, where and in which country', () => {
    render(<Onboarding snapshot={snap({})} onSave={vi.fn()} onStart={vi.fn()} leadWaitMs={0} />)
    expect(screen.getByLabelText('Юу зардаг вэ?')).toBeInTheDocument()
    expect(screen.getByLabelText('Хаана зардаг вэ?')).toBeInTheDocument()
    expect(screen.getByLabelText('Аль улсад?')).toBeInTheDocument()
  })

  it('skips what the Lead already knows', () => {
    render(<Onboarding snapshot={snap({ sell: 'Цүнх', channel: 'FB/IG', country: 'Монгол' })} onSave={vi.fn()} onStart={vi.fn()} leadWaitMs={0} />)
    expect(screen.getByLabelText(/Сарын орлого/)).toBeInTheDocument()
  })

  it('saves the monthly revenue as a number', async () => {
    const onSave = vi.fn(async () => {})
    render(<Onboarding snapshot={snap({ sell: 'Цүнх', channel: 'FB/IG', country: 'Монгол' })} onSave={onSave} onStart={vi.fn()} leadWaitMs={0} />)
    await userEvent.type(screen.getByLabelText(/Сарын орлого/), '5,000')
    await userEvent.click(screen.getByRole('button', { name: 'Үргэлжлүүлэх' }))
    expect(onSave).toHaveBeenCalledWith({ revenueUsd: 5000 })
  })

  it('refuses a revenue that is not a number', async () => {
    const onSave = vi.fn(async () => {})
    render(<Onboarding snapshot={snap({ sell: 'Цүнх', channel: 'FB/IG', country: 'Монгол' })} onSave={onSave} onStart={vi.fn()} leadWaitMs={0} />)
    await userEvent.type(screen.getByLabelText(/Сарын орлого/), 'их')
    await userEvent.click(screen.getByRole('button', { name: 'Үргэлжлүүлэх' }))
    expect(screen.getByText('Тоо оруулна уу')).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('renders nothing once every fact is filled', () => {
    const full: Card = { sell: 'a', channel: 'b', country: 'c', revenueUsd: 1, adSpendUsd: 1, problem: 'd', goal: 'e', customer: 'f' }
    const { container } = render(<Onboarding snapshot={snap(full, 'done')} onSave={vi.fn()} onStart={vi.fn()} leadWaitMs={0} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('asks the Lead what it knows when the office is new', () => {
    const onStart = vi.fn()
    render(<Onboarding snapshot={snap({}, 'new')} onSave={vi.fn()} onStart={onStart} leadWaitMs={0} />)
    expect(onStart).toHaveBeenCalledTimes(1)
  })
})

describe('CardEditor', () => {
  it('saves a changed fact', async () => {
    const onSave = vi.fn(async () => {})
    render(<CardEditor open card={{ goal: 'Сард 20 захиалга' }} onSave={onSave} onOpenChange={() => {}} />)
    const goal = screen.getByLabelText(/Энэ сарын зорилго/)
    await userEvent.clear(goal)
    await userEvent.type(goal, 'Сард 40 захиалга')
    await userEvent.click(screen.getByRole('button', { name: 'Хадгалах' }))
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ goal: 'Сард 40 захиалга' }))
  })
})
