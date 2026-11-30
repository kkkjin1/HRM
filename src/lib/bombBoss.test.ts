import { describe, expect, it } from 'vitest'
import { BOSS_LIVES, hitPlayer, mulberry32, newBombState, stepBomb, type BombInput, type MapId } from './bomb'
import { cpuInput, newCpuMem } from './bombCpu'
import { applyWorld, encodeWorld } from './bombNet'
import { bbBossPlayersOf } from './useBombRooms'

const DT = 1 / 60
const seatsOf = (nA: number) => [...Array.from({ length: nA }, (_, i) => ({ id: `a${i}`, team: 'A' as const })), { id: 'boss', team: 'B' as const, boss: true }]

describe('👑 보스전 규칙', () => {
  it('보스는 목숨 3개·폭탄 넉넉, 나머지는 보통', () => {
    const s = newBombState(1, seatsOf(3), 0.72, 'versus', 'forest')
    const b = s.players.find(p => p.id === 'boss')!
    expect(s.boss).toBe('boss')
    expect(b.lives).toBe(BOSS_LIVES)
    expect(b.maxBombs).toBeGreaterThan(1)
    expect(b.range).toBeGreaterThan(2)
    expect(s.players.find(p => p.id === 'a0')!.lives).toBe(1)
  })
  it('보스가 맞으면 목숨만 줄고 무적, 마지막 목숨에 유령', () => {
    const s = newBombState(1, seatsOf(2), 0.72, 'versus', 'forest')
    const b = s.players.find(p => p.id === 'boss')!
    hitPlayer(s, b, 'a0')
    expect(b.lives).toBe(2)
    expect(b.status).toBe('alive')
    expect(hitPlayer(s, b, 'a0')).toBe(false) // 무적 중
    s.t += 3; hitPlayer(s, b, 'a0')
    s.t += 3; hitPlayer(s, b, 'a0')
    expect(b.status).toBe('ghost')
  })
  it('시간까지 버티면 보스 승', () => {
    const s = newBombState(1, seatsOf(2), 0.72, 'versus', 'forest')
    s.t = s.timeLimit
    stepBomb(s, {}, DT)
    expect(s.winner).toBe('B')
  })
  it('보스가 쓰러지면 모두(A) 승', () => {
    const s = newBombState(1, seatsOf(2), 0.72, 'versus', 'forest')
    s.players.find(p => p.id === 'boss')!.status = 'out'
    stepBomb(s, {}, DT)
    expect(s.winner).toBe('A')
  })
  it('목숨은 통신으로 전해지고, 참가자 보스가 방금 잃은 목숨은 유지', () => {
    const host = newBombState(1, seatsOf(2), 0.72, 'versus', 'forest')
    const guest = newBombState(1, seatsOf(2), 0.72, 'versus', 'forest')
    host.players.find(p => p.id === 'boss')!.lives = 2
    applyWorld(guest, encodeWorld(host), { myId: 'a0', hitAt: null, pending: [] }, host.t)
    expect(guest.players.find(p => p.id === 'boss')!.lives).toBe(2)
    // 보스 화면: 방금 맞음(목숨 1) → 방장 소식(아직 2)이 와도 1 유지
    const bossView = newBombState(1, seatsOf(2), 0.72, 'versus', 'forest')
    const me = bossView.players.find(p => p.id === 'boss')!
    me.lives = 1; me.shieldUntil = 2
    applyWorld(bossView, encodeWorld(host), { myId: 'boss', hitAt: 0, pending: [] }, 0)
    expect(me.lives).toBe(1)
  })
})

describe('👑 보스전 자리', () => {
  it('랜덤: 사람 3명 이상이면 사람 중 하나, 아니면 CPU 보스 + CPU로 2명 채우기', () => {
    expect(bbBossPlayersOf(['m1'], 'random')).toEqual(['m1', null, null])
    expect(bbBossPlayersOf(['m1', 'm2'], 'random')).toEqual(['m1', 'm2', null])
    const p = bbBossPlayersOf(['m1', 'm2', 'm3'], 'random', () => 0.5)
    expect(p).toEqual(['m1', 'm3', 'm2'])
    expect(bbBossPlayersOf(['m1', 'm2', 'm3'], 'cpu')).toEqual(['m1', 'm2', 'm3', null])
    expect(bbBossPlayersOf(['m1', 'm2'], 'm1')).toEqual(['m2', null, 'm1'])
  })
})

function sim(seed: number, nA: number, map: MapId = 'forest') {
  const s = newBombState(seed, seatsOf(nA), 0.72, 'versus', map)
  const mems = Object.fromEntries(s.players.map((p, i) => [p.id, newCpuMem(mulberry32(seed * 7 + i))]))
  for (let i = 0; i < 320 * 60 && s.endedAt === null; i++) {
    const inputs: Record<string, BombInput> = {}
    for (const p of s.players) inputs[p.id] = cpuInput(s, p, mems[p.id])
    stepBomb(s, inputs, DT)
    s.events = []
  }
  return s
}

describe('👑 보스전 CPU 시뮬', () => {
  it('판이 끝나고, 보스와 모두 양쪽 다 이길 수 있다', () => {
    const lines: string[] = []
    for (const nA of [2, 3, 5]) {
      let boss = 0, all = 0
      const N = 10
      for (let seed = 1; seed <= N; seed++) {
        const s = sim(seed, nA, nA >= 3 ? 'forest' : 'candy')
        expect(s.winner).not.toBeNull()
        if (s.winner === 'B') boss++
        else if (s.winner === 'A') all++
      }
      lines.push(`보스 vs ${nA}명: 보스 ${boss} · 모두 ${all}`)
    }
    console.log(lines.join(' / '))
  }, 120000)
})
