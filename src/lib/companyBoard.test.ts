import { describe, expect, it } from 'vitest'
import { CARDS, badgeFrom, LAPS, NIGHT, VACATION, N_TILES, SALARY, START_CASH, TILES, TRIP, act, assetParts, assets, autoAct, canAct, FX_KEEP, newFx, current, isStale, newBoard, payHistory, tollOf, tollStats, workMsBetween, type BoardState } from './companyBoard'

const T0 = Date.UTC(2026, 11, 1, 1, 0) // 2026-12-01(화) 10:00 KST
const ids = ['a', 'b', 'c']
// 원하는 칸까지 가게 주사위를 맞춰 준다(2~12)
const dice = (s: BoardState, to: number): [number, number] => { const n = ((to - current(s).pos + N_TILES) % N_TILES) || N_TILES; const d1 = Math.min(6, Math.max(1, n - 6)); return [d1, n - d1] }
const roll = (s: BoardState, to: number) => { const [d1, d2] = dice(s, to); return act(s, current(s).id, { kind: 'roll', d1, d2 }, T0) }

describe('회사 한 바퀴 · 투자', () => {
  it('산 직후·내 땅에 다시 서면 투자 → 통행료 = 기본 + 투자금 × 2, 땅 값까지만', () => {
    let s = newBoard(ids, T0)
    s = roll(s, 2); s = act(s, 'a', { kind: 'buy' }, T0) // 탕비실 120
    expect(act(s, 'a', { kind: 'invest', amount: 70 }, T0)).toBe(s) // 정해진 금액만
    s = act(s, 'a', { kind: 'invest', amount: 100 }, T0)
    expect(s.owners[2].inv).toBe(100)
    expect(s.players[0].cash).toBe(START_CASH - 220)
    expect(current(s).id).toBe('b')
    s = roll(s, 2) // b가 걸림
    const fee = tollOf(120, 0, false) + 200
    expect(s.players[1].cash).toBe(START_CASH - fee)
    expect(s.players[0].cash).toBe(START_CASH - 220 + fee)
    expect(assets(s, 'a')).toBe(s.players[0].cash + 120 + 100)
    // 우승 기준 = 현금 + 가진 장소 값 + 투자금 (2026-12-01 화면 표시와 같은 값)
    expect(assetParts(s, 'a')).toEqual({ cash: s.players[0].cash, land: 120, inv: 100, total: s.players[0].cash + 220 })
    expect(assetParts(s, 'b')).toEqual({ cash: s.players[1].cash, land: 0, inv: 0, total: s.players[1].cash })
  })
  it('투자 합계는 땅 값까지(남은 자리가 50보다 적으면 투자 단계 없음)', () => {
    let s = newBoard(['a', 'b'], T0)
    s.owners[1] = { id: 'a', lv: 0, inv: 100 } // 로비 100 — 꽉 참
    s = roll(s, 1)
    expect(current(s).id).toBe('b')
  })
})

describe('회사 한 바퀴', () => {
  it('판은 24칸, 모서리·카드·장소 개수', () => {
    expect(TILES.length).toBe(24)
    expect(TILES.filter(t => t.kind === 'place').length).toBe(16)
    expect(TILES.filter(t => t.kind === 'card').length).toBe(4)
  })
  it('내 차례에만 움직이고, 빈 장소에 서면 살 수 있다 → 사면 다음 사람 차례', () => {
    let s = newBoard(ids, T0)
    expect(canAct(s, 'b')).toBe(false)
    expect(act(s, 'b', { kind: 'roll', d1: 1, d2: 1 }, T0)).toBe(s) // 남의 차례엔 그대로
    s = roll(s, 2) // 탕비실(120)
    expect(s.phase).toBe('buy')
    s = act(s, 'a', { kind: 'buy' }, T0)
    expect(s.owners[2]).toEqual({ id: 'a', lv: 0, inv: 0 })
    expect(s.players[0].cash).toBe(START_CASH - 120)
    expect(s.phase).toBe('buy') // 산 김에 투자할지
    s = act(s, 'a', { kind: 'pass' }, T0)
    expect(current(s).id).toBe('b')
  })
  it('남의 장소에 서면 통행료, 같은 구역 독점이면 2배', () => {
    let s = newBoard(ids, T0)
    s = roll(s, 2); s = act(s, 'a', { kind: 'buy' }, T0); s = act(s, 'a', { kind: 'pass' }, T0) // a 탕비실
    s = roll(s, 2) // b 탕비실 → 통행료
    expect(s.players[1].cash).toBe(START_CASH - tollOf(120, 0, false))
    expect(s.players[0].cash).toBe(START_CASH - 120 + tollOf(120, 0, false))
    expect(tollOf(120, 0, true)).toBe(tollOf(120, 0, false) * 2)
  })
  it('출근을 지나면 월급, 3바퀴 다 돌면 판 끝·자산 1위 우승', () => {
    let s = newBoard(['a'], T0)
    s = roll(s, 0)
    expect(s.players[0].cash).toBe(START_CASH + SALARY)
    expect(s.players[0].laps).toBe(1)
    s = roll(s, 0); s = roll(s, 0)
    expect(s.phase).toBe('over')
    expect(s.winner).toBe('a')
    expect(s.players[0].laps).toBe(LAPS)
  })
  it('야근 칸 → 다음 차례 한 번 쉼', () => {
    let s = newBoard(['a', 'b'], T0)
    s = roll(s, NIGHT)
    expect(s.players[0].skip).toBe(1)
    s = roll(s, 1); if (s.phase === 'buy') s = act(s, 'b', { kind: 'pass' }, T0)
    expect(current(s).id).toBe('b') // a는 쉼
    expect(s.players[0].skip).toBe(0)
  })
  it('출장 칸 → 고른 칸으로(출근 지나면 월급)', () => {
    let s = newBoard(['a', 'b'], T0)
    s = roll(s, 12); s = roll(s, 12) // 둘 다 연차(쉼)
    s = { ...s, players: s.players.map(p => ({ ...p, skip: 0, pos: 12 })), turn: 0, phase: 'roll' }
    s = act(s, 'a', { kind: 'roll', d1: 3, d2: 3 }, T0) // 18 출장
    expect(s.phase).toBe('trip')
    s = act(s, 'a', { kind: 'trip', to: 2 }, T0)
    expect(s.players[0].pos).toBe(2)
    expect(s.players[0].laps).toBe(1)
    expect(s.phase).toBe('buy')
    expect(TRIP).toBe(18)
  })
  it('돈이 모자라면 파산, 혼자 남으면 판 끝', () => {
    let s = newBoard(['a', 'b'], T0)
    s.owners[23] = { id: 'b', lv: 2 }; s.owners[22] = { id: 'b', lv: 2 }
    s.players[0].cash = 50
    s = roll(s, 23)
    expect(s.players[0].out).toBe(true)
    expect(s.phase).toBe('over')
    expect(s.winner).toBe('b')
  })
  it('결재 카드는 12종, 어떤 카드든 상태가 깨지지 않는다(200판 무작위 진행)', () => {
    expect(CARDS.length).toBe(12)
    let x = 7
    const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648 }
    for (let g = 0; g < 200; g++) {
      let s = newBoard(['a', 'b', 'c', 'd', 'e'], T0)
      for (let i = 0; i < 400 && s.phase !== 'over'; i++) {
        const p = current(s)
        if (s.phase === 'roll') s = act(s, p.id, { kind: 'roll', d1: 1 + Math.floor(rnd() * 6), d2: 1 + Math.floor(rnd() * 6) }, T0)
        else if (s.phase === 'buy') { const k = rnd(); s = act(s, p.id, k < 0.5 ? { kind: 'buy' } : k < 0.8 ? { kind: 'invest', amount: [50, 100, 200][Math.floor(rnd() * 3)] } : { kind: 'pass' }, T0); if (s.phase === 'buy' && current(s).id === p.id) s = act(s, p.id, { kind: 'pass' }, T0) }
        else if (s.phase === 'trip') s = act(s, p.id, { kind: 'trip', to: Math.floor(rnd() * 18) }, T0)
        for (const q of s.players) { expect(q.pos).toBeGreaterThanOrEqual(0); expect(q.pos).toBeLessThan(24) }
      }
      expect(s.phase, `판 ${g}`).toBe('over')
      expect(s.winner).not.toBeNull()
      for (const q of s.players) if (!q.out) expect(assets(s, q.id)).toBeGreaterThanOrEqual(0)
    }
  })
  it('근무시간(평일 9~18시)만 세서 4시간 멈추면 자동 진행', () => {
    expect(workMsBetween(T0, T0 + 3600_000)).toBe(3600_000)
    const fri17 = Date.UTC(2026, 11, 4, 8, 0) // 금 17:00 KST
    const mon12 = Date.UTC(2026, 11, 7, 3, 0) // 월 12:00 KST
    expect(workMsBetween(fri17, mon12)).toBe(4 * 3600_000) // 금 1시간 + 월 3시간
    let s = newBoard(['a', 'b'], T0)
    expect(isStale(s, T0 + 3 * 3600_000)).toBe(false)
    const later = T0 + 4 * 3600_000 + 1
    s = autoAct(s, later, () => 0.5)
    expect(current(s).id).toBe('b')
    expect(s.log[s.log.length - 1].text).toContain('자동')
  })
})

describe('회사 한 바퀴 · 통행료 기록', () => {
  it('누가 누구에게 얼마 — pays에 쌓이고 사람별·짝별 합계가 맞다', () => {
    let s = newBoard(ids, T0)
    s = roll(s, 2); s = act(s, 'a', { kind: 'buy' }, T0); s = act(s, 'a', { kind: 'pass' }, T0) // a 탕비실
    s = roll(s, 2) // b → a
    s = roll(s, 2) // c → a
    const fee = tollOf(120, 0, false)
    expect(s.pays?.map(p => `${p.from}>${p.to}:${p.amount}`)).toEqual([`b>a:${fee}`, `c>a:${fee}`])
    const st = tollStats(s)
    expect(st.by.a).toEqual({ paid: 0, got: fee * 2 })
    expect(st.by.b).toEqual({ paid: fee, got: 0 })
    expect(st.pairs).toHaveLength(2)
  })
  it('pays가 없던 이전 판은 로그에 남은 통행료부터 이어 붙이고, 중복되지 않는다', () => {
    let s = newBoard(ids, T0)
    s = roll(s, 2); s = act(s, 'a', { kind: 'buy' }, T0); s = act(s, 'a', { kind: 'pass' }, T0)
    s = roll(s, 2) // b → a
    delete s.pays // 이전 판 흉내
    expect(payHistory(s)).toHaveLength(1)
    s = roll(s, 2) // c → a
    expect(s.pays).toHaveLength(2)
    expect(payHistory(s).map(p => p.from)).toEqual(['b', 'c'])
  })
})

describe('회사 한 바퀴 · 얼굴 글자', () => {
  it('이모지 빼고, 띄어쓰기면 낱말 첫 글자, 아니면 앞 두 글자', () => {
    expect(badgeFrom('특별한 그린')).toBe('특그')
    expect(badgeFrom('뤂🦫')).toBe('뤂')
    expect(badgeFrom('주디요정🐰')).toBe('주디')
    expect(badgeFrom('😾')).toBe('?')
  })
})

describe('회사 한 바퀴 · 판 끝 조건·연출(2026-12-01)', () => {
  it('바퀴 수는 판마다 — 5바퀴 판은 3바퀴에 안 끝난다', () => {
    let s = newBoard(['a'], T0, 5)
    for (let i = 0; i < 3; i++) s = roll(s, 0)
    expect(s.phase).not.toBe('over')
    s = roll(s, 0); s = roll(s, 0)
    expect(s.phase).toBe('over')
    expect(s.log.at(-1)!.text).toContain('5바퀴 완주')
    expect(newBoard(['a'], T0, 4).laps).toBe(LAPS) // 정해진 값만
  })
  it('4명 이상은 파산 2명에서 끝, 3명 이하는 1명에서 끝', () => {
    const mk = (n: number) => {
      const pl = ['a', 'b', 'c', 'd', 'e'].slice(0, n)
      const s = newBoard(pl, T0)
      s.owners[23] = { id: pl[n - 1], lv: 2 }; s.owners[22] = { id: pl[n - 1], lv: 2 } // 마지막 사람 땅(독점)
      return s
    }
    // 3명: a 파산 → 바로 끝
    let s = mk(3); s.players[0].cash = 10; s = roll(s, 23)
    expect(s.phase).toBe('over')
    // 4명: a 파산 → 계속, b 파산 → 끝
    s = mk(4); s.players[0].cash = 10; s.players[1].cash = 10
    s = roll(s, 23)
    expect(s.players[0].out).toBe(true); expect(s.phase).not.toBe('over')
    s = roll(s, 23)
    expect(s.players[1].out).toBe(true); expect(s.phase).toBe('over')
    expect(s.log.at(-1)!.text).toContain('파산 2명')
  })
  it('연출: 카드로 출근 칸 가면 주사위 → 카드 칸까지 걷기 → 카드 → 출근까지 걷기 순서', () => {
    // 카드 칸(15)에 서서 "조기 출근"이 나오는 round를 찾는다
    for (let r = 0; r < 500; r++) {
      let s = newBoard(['a', 'b'], T0)
      s.players[0].pos = 9; s.round = r
      s = act(s, 'a', { kind: 'roll', d1: 3, d2: 3 }, T0)
      if (!s.log.some(l => l.card?.text.includes('조기 출근'))) continue
      const ks = s.fx!.ev.map(e => e.k === 'move' ? `move:${e.to}:${e.how}` : e.k)
      expect(ks.slice(0, 4)).toEqual(['dice', 'move:15:walk', 'card', 'move:0:walk'])
      expect(s.fx!.by).toBe('a')
      return
    }
    throw new Error('조기 출근 카드를 못 찾음')
  })
  it('굴린 뒤 살지 고르는 동안엔 자동 진행 시계가 다시 시작된다', () => {
    let s = newBoard(['a', 'b'], T0)
    const t1 = T0 + 3.5 * 3600_000
    s = act(s, 'a', { kind: 'roll', d1: 1, d2: 1 }, t1) // 탕비실 → 살지 고르기
    expect(s.phase).toBe('buy')
    expect(isStale(s, t1 + 60_000)).toBe(false)
  })
  it('자동 진행: 출장이면 출근 칸으로 보내지 않고 넘김, 연출은 한 번에', () => {
    let s = newBoard(['a', 'b'], T0)
    s.players[0].pos = 12
    s = act(s, 'a', { kind: 'roll', d1: 3, d2: 3 }, T0) // 출장
    expect(s.phase).toBe('trip')
    s = autoAct(s, T0 + 5 * 3600_000, () => 0.5)
    expect(s.players[0].pos).toBe(TRIP)
    expect(current(s).id).toBe('b')
    expect(s.fx!.by).toBeNull()
    expect(s.fx!.ev[0]).toMatchObject({ k: 'say' })
  })
})

describe('회사 한 바퀴 · 놓친 연출 따라잡기(fxLog)', () => {
  it('동작마다 fxLog 에 쌓이고, 본 seq 뒤의 것만 차례로 돌려준다', () => {
    let s = newBoard(['a', 'b'], T0)
    s = roll(s, 3) // a: 굴림(사기 단계면 넘김)
    if (s.phase === 'buy') s = act(s, 'a', { kind: 'pass' }, T0)
    const seenAfterA = s.fx!.seq
    s = roll(s, 5) // b
    if (s.phase === 'buy') s = act(s, 'b', { kind: 'pass' }, T0)
    const got = newFx(s, seenAfterA)
    expect(got.length).toBeGreaterThan(0)
    expect(got.every(f => f.seq > seenAfterA)).toBe(true)
    expect(got.map(f => f.seq)).toEqual([...got.map(f => f.seq)].sort((x, y) => x - y)) // 오래된 것부터
    expect(got[0].ev.some(e => e.k === 'dice')).toBe(true) // b 의 주사위부터 보인다
    expect(newFx(s, s.fx!.seq)).toEqual([])
  })
  it(`fxLog 는 최근 ${FX_KEEP}개까지만`, () => {
    let s = newBoard(['a', 'b'], T0)
    for (let i = 0; i < 20 && s.phase !== 'over'; i++) {
      const who = current(s).id
      s = s.phase === 'roll' ? act(s, who, { kind: 'roll', d1: 1, d2: 2 }, T0) : act(s, who, { kind: 'pass' }, T0)
    }
    expect(s.fxLog!.length).toBeLessThanOrEqual(FX_KEEP)
    expect(s.fxLog![s.fxLog!.length - 1].seq).toBe(s.fx!.seq)
  })
  it('자동 진행은 묶은 연출 하나만 fxLog 에 남긴다', () => {
    const s0 = newBoard(['a', 'b'], T0)
    const later = T0 + 2 * 86400_000
    const s = autoAct(s0, later, () => 0.1)
    expect(s).not.toBe(s0)
    expect(s.fxLog!.length).toBe(1)
    expect(s.fxLog![0].by).toBeNull()
    expect(s.fxLog![0].seq).toBe(s.fx!.seq)
  })
  it('fxLog 없는 이전 판은 마지막 연출 하나', () => {
    const s = { ...newBoard(['a', 'b'], T0), fx: { seq: 4, by: 'a', ev: [{ k: 'say' as const, text: 'x' }] }, fxLog: undefined }
    expect(newFx(s, 3).map(f => f.seq)).toEqual([4])
    expect(newFx(s, 4)).toEqual([])
  })
})

describe('회사 한 바퀴 · Codex 리뷰 R1(2026-12-02)', () => {
  it('R1-1 생일 카드로 상대 현금이 음수가 되면 상대도 파산(장소 반납·판 끝)', () => {
    const birthday = CARDS.findIndex(c => c.emoji === '🎂')
    const cardTile = TILES.findIndex(t => t.kind === 'card')
    // 카드 칸에서 생일 카드가 나오는 a 의 id 를 찾는다(카드는 round·id·칸으로 정해진다)
    let id = ''
    for (let i = 0; i < 5000 && !id; i++) {
      const s0 = newBoard([`p${i}`, 'b'], T0)
      const n = act(s0, `p${i}`, { kind: 'roll', d1: 1, d2: cardTile - 1 }, T0)
      if (n.log.some(l => l.text.includes('🎂'))) id = `p${i}`
    }
    expect(id).not.toBe('')
    expect(birthday).toBeGreaterThanOrEqual(0)
    let s = newBoard([id, 'b'], T0)
    s.players[1].cash = 30
    const placeTile = TILES.findIndex(t => t.kind === 'place')
    s.owners[placeTile] = { id: 'b', lv: 0 }
    s = act(s, id, { kind: 'roll', d1: 1, d2: cardTile - 1 }, T0)
    const b = s.players.find(p => p.id === 'b')!
    expect(b.out).toBe(true)
    expect(s.owners[placeTile]).toBeUndefined()
    expect(s.phase).toBe('over')
    expect(s.winner).toBe(id)
  })
  it('R1-2 모두 한 번씩 쉬어야 하면 쉬는 차례를 다 쓰고 다음 사람이 굴린다', () => {
    let s = newBoard(['a', 'b'], T0)
    s.players[1].skip = 1
    s = act(s, 'a', { kind: 'roll', d1: NIGHT <= 6 ? NIGHT - 1 : 6, d2: NIGHT <= 6 ? 1 : NIGHT - 6 }, T0) // a 가 야근 칸
    expect(s.players[0].pos).toBe(NIGHT)
    // b 한 번 쉼, a 한 번 쉼 → b 차례
    expect(current(s).id).toBe('b')
    expect(s.players.every(p => p.skip === 0)).toBe(true)
  })
})

describe('회사 한 바퀴 · 동시 파산(2026-12-02)', () => {
  it('생일 카드로 두 사람이 한꺼번에 파산해도 우승자는 남은 사람(돈이 마이너스인 사람이 우승하지 않음)', () => {
    const cardTile = TILES.findIndex(t => t.kind === 'card')
    let id = ''
    for (let i = 0; i < 5000 && !id; i++) {
      const n = act(newBoard([`p${i}`, 'b', 'c'], T0), `p${i}`, { kind: 'roll', d1: 1, d2: cardTile - 1 }, T0)
      if (n.log.some(l => l.text.includes('🎂'))) id = `p${i}`
    }
    let s = newBoard([id, 'b', 'c'], T0)
    s.players[1].cash = 10; s.players[2].cash = 20
    s.owners[TILES.findIndex(t => t.kind === 'place')] = { id: 'b', lv: 0 } // b 는 땅이 있어 자산은 더 크다
    s = act(s, id, { kind: 'roll', d1: 1, d2: cardTile - 1 }, T0)
    expect(s.players.filter(p => p.out).map(p => p.id).sort()).toEqual(['b', 'c'])
    expect(s.phase).toBe('over')
    expect(s.winner).toBe(id)
  })
})

describe('회사 한 바퀴 · Codex 리뷰 R2(2026-12-02)', () => {
  it('R2-1 사기를 두 번 눌러도 한 번만 사고, 투자 고르기가 남는다', () => {
    let s = newBoard(['a', 'b'], T0)
    s = roll(s, 2) // 탕비실 120
    expect(s.phase).toBe('buy')
    const once = act(s, 'a', { kind: 'buy' }, T0)
    expect(once.owners[2]?.id).toBe('a')
    expect(once.phase).toBe('buy') // 투자 고르기
    const twice = act(once, 'a', { kind: 'buy' }, T0)
    expect(twice).toBe(once) // 두 번째 사기는 무시
    expect(current(twice).id).toBe('a')
    expect(twice.players[0].cash).toBe(START_CASH - 120)
  })
})

describe('회사 한 바퀴 · 야근·연차 안내(2026-12-02)', () => {
  it('야근에 걸리면 누른 사람 화면에도 보이는 rest(land) 연출', () => {
    const s = act(newBoard(['a', 'b'], T0), 'a', { kind: 'roll', d1: NIGHT - 1, d2: 1 }, T0)
    expect(s.fx!.ev.some(e => e.k === 'rest' && e.id === 'a' && e.why === 'night' && e.when === 'land')).toBe(true)
    expect(s.fx!.ev.some(e => e.k === 'say' && e.text.includes('야근'))).toBe(false) // 숨겨지는 say 로 두지 않는다
    expect(s.players[0].rest).toBe('night')
  })
  it('2명 판: 상대가 쉬면 내 동작 연출에 rest(skip, next=나)가 붙고 이유가 남는다', () => {
    let s = newBoard(['a', 'b'], T0)
    s.players[0].pos = VACATION - 2
    s = act(s, 'a', { kind: 'roll', d1: 1, d2: 1 }, T0) // a 연차
    expect(s.players[0].pass).toBe(1)
    s = act(s, 'b', { kind: 'roll', d1: 1, d2: 2 }, T0) // b 대회의실 쪽(3칸)
    if (s.phase === 'buy') s = act(s, 'b', { kind: 'pass' }, T0)
    expect(current(s).id).toBe('b')
    expect(s.fx!.ev).toContainEqual({ k: 'rest', id: 'a', why: 'vacation', when: 'skip', next: 'b' })
    expect(s.players[0].rest).toBeUndefined()
  })
  it('방제는 앞뒤 공백을 빼고 20자까지', () => {
    expect(newBoard(['a', 'b'], T0, 3, '  점심   내기 ').title).toBe('점심 내기')
    expect(newBoard(['a', 'b'], T0, 3, 'x'.repeat(30)).title).toHaveLength(20)
    expect(newBoard(['a', 'b'], T0).title).toBeUndefined()
  })
})

describe('회사 한 바퀴 · Codex R1(2026-12-02)', () => {
  it('R1-5 예전 판(rest 없음) 연차 칸에서 쉬면 연차로, 근거 없으면 이유 없이', () => {
    let s = newBoard(['a', 'b'], T0)
    s.players[1] = { ...s.players[1], pos: VACATION, skip: 1 } // 예전 판: rest 칸 없음
    s.players[0].pos = 3
    s = act(s, 'a', { kind: 'roll', d1: 1, d2: 1 }, T0) // 5 대회의실
    if (s.phase === 'buy') s = act(s, 'a', { kind: 'pass' }, T0)
    expect(s.fx!.ev).toContainEqual({ k: 'rest', id: 'b', why: 'vacation', when: 'skip', next: 'a' })
    let t = newBoard(['a', 'b'], T0)
    t.players[1] = { ...t.players[1], pos: 2, skip: 1 }
    t = act(t, 'a', { kind: 'roll', d1: 1, d2: 2 }, T0)
    if (t.phase === 'buy') t = act(t, 'a', { kind: 'pass' }, T0)
    const e = t.fx!.ev.find(x => x.k === 'rest')
    expect(e).toMatchObject({ k: 'rest', id: 'b', when: 'skip' })
    expect(e && 'why' in e).toBe(false)
  })
})
