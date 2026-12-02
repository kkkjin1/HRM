import { describe, expect, it } from 'vitest'
import { okRow } from './boardLive'
import { newBoard } from './companyBoard'

describe('생중계 행 확인(Codex R1-1)', () => {
  const st = newBoard(['a', 'b'], 0)
  it('정상 행은 숫자로 맞춰 받는다', () => {
    expect(okRow({ id: '7', version: '3', state: st, ended_at: null })).toMatchObject({ id: 7, version: 3 })
  })
  it('빈 state·이상한 번호·플레이어 모양이 틀리면 버린다', () => {
    expect(okRow({ id: 7, version: 999, state: {} })).toBeNull()
    expect(okRow({ id: 0, version: 3, state: st })).toBeNull()
    expect(okRow({ id: 7, version: 1.5, state: st })).toBeNull()
    expect(okRow({ id: 7, version: 3, state: { ...st, players: [{ id: 1 }, { id: 2 }] } })).toBeNull()
    expect(okRow(null)).toBeNull()
  })
})

describe('연출 서명(같은 연출 두 번 재생 버그)', () => {
  it('키 순서만 다른 연출은 같은 서명', async () => {
    const { sigOf } = await import('@/components/CompanyBoardView')
    const a = { ev: [{ k: 'move' as const, id: 'x', to: 3, how: 'walk' as const }] }
    const b = JSON.parse('{"ev":[{"to":3,"id":"x","how":"walk","k":"move"}]}')
    expect(sigOf(a)).toBe(sigOf(b))
    expect(sigOf(a)).not.toBe(sigOf({ ev: [{ k: 'move', id: 'x', to: 4, how: 'walk' }] }))
  })
})

describe('생중계 행 확인 2(Codex R2-1)', () => {
  const st = newBoard(['a', 'b'], 0)
  it('차례 범위 밖·모르는 단계·칸 번호 밖·주사위 이상은 버린다', () => {
    expect(okRow({ id: 1, version: 2, state: { ...st, turn: 2 } })).toBeNull()
    expect(okRow({ id: 1, version: 2, state: { ...st, phase: 'dance' } })).toBeNull()
    expect(okRow({ id: 1, version: 2, state: { ...st, players: st.players.map(p => ({ ...p, pos: 30 })) } })).toBeNull()
    expect(okRow({ id: 1, version: 2, state: { ...st, owners: { 99: { id: 'a', lv: 0 } } } })).toBeNull()
    expect(okRow({ id: 1, version: 2, state: { ...st, dice: [0, 7] } })).toBeNull()
    expect(okRow({ id: 1, version: 2, state: { ...st, owners: { 1: { id: 'a', lv: 0 } }, dice: [3, 4] } })).not.toBeNull()
  })
})
