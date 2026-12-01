import { describe, expect, it } from 'vitest'
import { CAT_KINDS, CAT_MS, CAT_SLOT, catEventAt, catSlot } from './petMeetEvents'

describe('호떡 만나기 · 돌발 고양이 일정', () => {
  const day = '2026-12-01'
  const base = Date.UTC(2026, 11, 1, 1, 0)

  it('같은 날짜·시각이면 누구 화면에서든 같은 고양이', () => {
    for (let t = base; t < base + 600_000; t += 1000) expect(catEventAt(day, t)).toEqual(catEventAt(day, t))
  })
  it('이벤트는 자기 칸 안에서 7초, 3분이면 보통 2~6번', () => {
    let total = 0
    for (let d = 0; d < 30; d++) {
      const dd = `2026-12-${String(d + 1).padStart(2, '0')}`
      let n = 0
      const s0 = Math.floor(base / CAT_SLOT)
      for (let k = 0; k < 6; k++) {
        const ev = catSlot(dd, s0 + k)
        if (!ev) continue
        n++
        expect(ev.start).toBeGreaterThanOrEqual((s0 + k) * CAT_SLOT)
        expect(ev.start + CAT_MS).toBeLessThanOrEqual((s0 + k + 1) * CAT_SLOT)
        expect(catEventAt(dd, ev.start + 100)?.kind).toBe(ev.kind)
        expect(catEventAt(dd, ev.start + CAT_MS)).toBeNull()
      }
      total += n
    }
    expect(total / 30).toBeGreaterThan(2)
    expect(total / 30).toBeLessThan(6)
  })
  it('네 종류가 다 나온다', () => {
    const seen = new Set<string>()
    for (let k = 0; k < 200; k++) { const ev = catSlot(day, k); if (ev) seen.add(ev.kind) }
    expect([...seen].sort()).toEqual([...CAT_KINDS].sort())
  })
})
