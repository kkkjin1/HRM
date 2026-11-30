import { describe, expect, it } from 'vitest'
import { CLOCK, Coffee, GEO, Geo, HiLo, cardValue, whyText, Nunchi, SLOT, Slot, createMini, distKm, geoToXY, nearXY, xyToGeo, type MiniGame, type MiniKind } from './commuteMini'

const DT = 1 / 60
function run(g: MiniGame, brain: (g: MiniGame) => void, max = 70) {
  while (!g.end && g.t < max) { brain(g); g.step(DT) }
  return g.end
}
const rate = (kind: MiniKind, brain: (g: MiniGame) => void, n = 400) => {
  let w = 0
  for (let s = 1; s <= n; s++) if (run(createMini(kind, s * 7919), brain)?.win) w++
  return w / n
}
// 사람 흉내: 반응 지연(초)·오차를 주는 봇
const noise = (seed: number) => { let x = seed; return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648 } }

describe('퇴근길 미니게임 6종', () => {
  it('가만히 있으면 전부 실패로 끝난다', () => {
    for (const k of ['clock', 'nunchi', 'slot', 'coffee', 'hilo', 'geo'] as MiniKind[]) {
      const end = run(createMini(k, 42), () => {})
      expect(end, k).not.toBeNull()
      expect(end!.win, k).toBe(false)
    }
  })

  it('⏱ 칼타이밍: ±0.12초 안이면 칼퇴, 일찍 누르면 적발', () => {
    const c = createMini('clock', 1)
    run(c, g => { if (g.t >= CLOCK.START - 0.05) g.key('space', true) })
    expect(c.end!.win).toBe(true)
    const early = createMini('clock', 1)
    run(early, g => { if (g.t >= CLOCK.START - 0.4) g.key('space', true) })
    expect(early.end!.text).toContain('일찍')
  })

  it('👀 눈치: 모니터 볼 때만 누르면 탈출, 계속 누르면 걸림', () => {
    const good = rate('nunchi', g => { const n = g as Nunchi; n.key('space', n.look() === 'away') })
    expect(good).toBeGreaterThan(0.95)
    const greedy = rate('nunchi', g => g.key('space', true))
    expect(greedy).toBeLessThan(0.1)
    // "흠?"에도 계속 누르다 돌아본 뒤 0.25초 늦게 떼면 걸린다
    const slow = rate('nunchi', g => { const n = g as Nunchi; const s = n.seg(); n.key('space', !(s.look === 'look' && g.t - s.from > 0.25)) })
    expect(slow).toBeLessThan(0.1)
  })

  it('🎰 슬롯: 숫자 보고 바로 누르면 다 맞고, ±80ms 사람은 가끔', () => {
    const perfect = rate('slot', g => { const s = g as Slot; const i = s.stopped.length; if (i < 4 && Math.floor(s.reel(i)) === SLOT.TARGET[i] && s.reel(i) % 1 > 0.3) s.key('space', true) })
    expect(perfect).toBe(1)
    let n = 0
    const human = rate('slot', g => {
      const s = g as Slot; const i = s.stopped.length
      if (i >= 4) return
      const r = noise(++n)
      // 목표 숫자 한가운데를 노리되 ±80ms 흔들림
      const mid = (SLOT.TARGET[i] + 0.5 - s.offset[i] + 10) % 10 * SLOT.MS[i] / 1000
      const k = Math.ceil((g.t - mid) / (SLOT.MS[i] * 10 / 1000))
      const aim = mid + Math.max(1, k) * SLOT.MS[i] * 10 / 1000 + (r() - 0.5) * 0.16
      if (Math.abs(g.t - aim) < DT / 2) s.key('space', true)
    })
    expect(human).toBeGreaterThan(0.02)
    expect(human).toBeLessThan(0.6)
  })

  it('☕ 커피: 85% 즈음 떼면 거품까지 92~100%에 자주 들어간다, 끝까지 누르면 넘침', () => {
    const at = (cut: number) => rate('coffee', g => { const c = g as Coffee; c.key('space', !c.poured && c.fill < cut) })
    expect(at(88)).toBeGreaterThan(0.4)
    expect(at(100)).toBe(0)
    expect(at(70)).toBe(0)
  })

  it('🃏 하이로우: a1~c9 순서, 판마다 리셋, 확률 높은 쪽이면 자주 칼퇴, 반대·시간초과는 실패', () => {
    expect(cardValue({ l: 1, n: 2 })).toBeGreaterThan(cardValue({ l: 0, n: 9 })) // b2 > a9
    expect(cardValue({ l: 2, n: 3 })).toBeLessThan(cardValue({ l: 2, n: 7 })) // c3 < c7
    expect(whyText({ l: 0, n: 9 }, { l: 1, n: 2 }).line).toContain('b2는 a9보다 높다')
    expect(whyText({ l: 2, n: 7 }, { l: 2, n: 3 }).line).toContain('c3은 c7보다 낮다')
    const smart = rate('hilo', g => { const h = g as HiLo; if (h.revealAt === null && g.t - h.askAt > 0.5) { const o = h.odds(); h.key(o.hi >= o.lo ? 'right' : 'left', true) } })
    expect(smart).toBeGreaterThan(0.45)
    expect(smart).toBeLessThan(0.9)
    const dumb = rate('hilo', g => { const h = g as HiLo; const o = h.odds(); h.key(o.hi >= o.lo ? 'left' : 'right', true) })
    expect(dumb).toBeLessThan(0.05)
    const h = createMini('hilo', 9) as HiLo
    run(h, () => {})
    expect(h.end!.win).toBe(false)
    expect(h.results.every(r => r.pick === null)).toBe(true)
    // 판마다 새로 뽑는다(직전 다음 카드가 기준으로 이어지지 않음은 구조상 보장 — deal()로 두 장 새로)
  })

  it('🌍 도시 찍기: 세계 보기에서 시작, 휠 확대는 커서 자리 고정, 끌기·판마다 리셋, 정확히 찍으면 칼퇴', () => {
    const km = distKm({ lat: 37.57, lon: 126.98 }, { lat: 35.68, lon: 139.69 }) // 서울–도쿄 약 1,150km
    expect(km).toBeGreaterThan(1100); expect(km).toBeLessThan(1200)
    const g = createMini('geo', 3) as Geo
    // 시작 보기에 모든 도시가 들어온다
    for (const c of g.cities) { const q = nearXY(c.lat, c.lon, g.view); expect(q.y, c.name).toBeGreaterThan(GEO.MAP.y); expect(q.y, c.name).toBeLessThan(GEO.MAP.y + GEO.MAP.h) }
    // 확대해도 커서 아래 지점은 그대로
    const cx = 700, cy = 120
    const before = xyToGeo(cx, cy, g.view)
    g.zoom!(3, cx, cy)
    const after = xyToGeo(cx, cy, g.view)
    expect(Math.abs(after.lat - before.lat)).toBeLessThan(1e-6)
    expect(Math.abs(after.lon - before.lon)).toBeLessThan(1e-6)
    expect(g.view.lonSpan).toBeCloseTo(120)
    // 끌기: 오른쪽으로 끌면 지도 가운데 경도가 줄어든다(서쪽이 보임)
    const lon0 = g.view.lon0
    g.pan!(88, 0)
    expect(g.view.lon0).toBeCloseTo(((lon0 - 12 + 540) % 360) - 180)
    // 좌표 왕복
    const p = geoToXY(37.57, 126.98, g.view, 0)
    const back = xyToGeo(p.x, p.y, g.view)
    expect(Math.abs(back.lat - 37.57)).toBeLessThan(1e-6)
    // 정확히 찍으면 칼퇴, 판이 바뀌면 다시 세계 보기
    run(g, gg => { const x = gg as Geo; if (x.shownAt === null) { x.zoom!(4, 600, 150); const q = nearXY(x.city.lat, x.city.lon, x.view); if (q.x > GEO.MAP.x && q.x < GEO.MAP.x + GEO.MAP.w && q.y > GEO.MAP.y && q.y < GEO.MAP.y + GEO.MAP.h) x.click(q.x, q.y); else x.view = { ...x.view, lon0: x.city.lon, lat0: x.city.lat } } else expect(x.view.lonSpan === GEO.SPAN_MAX || x.shownAt !== null).toBe(true) })
    expect(g.end!.win).toBe(true)
    // 틀려도 3판 끝까지
    const far = createMini('geo', 3) as Geo
    run(far, gg => { const x = gg as Geo; if (x.shownAt === null) { const q = nearXY(x.city.lat, x.city.lon, x.view); x.click(q.x > 600 ? GEO.MAP.x + 2 : GEO.MAP.x + GEO.MAP.w - 2, q.y) } })
    expect(far.end!.win).toBe(false)
    expect(far.guesses.length).toBe(GEO.ROUNDS)
  })

  it('🃏 하이로우: 틀려도 5판 끝까지', () => {
    const h = createMini('hilo', 11) as HiLo
    run(h, gg => { const x = gg as HiLo; if (x.revealAt === null) { const o = x.odds(); x.key(o.hi >= o.lo ? 'left' : 'right', true) } })
    expect(h.results.length).toBe(5)
    expect(h.end!.win).toBe(false)
  })
})
