import { describe, expect, it } from 'vitest'
import { baseHolidays, eventOfWeek, mondayOf, weekStatus, weekTarget, weeksOfYear, MONTH_EVENTS } from './weeklyEvents'

describe('팀 나무 주간 이벤트', () => {
  it('월요일 찾기·올해 주 수', () => {
    expect(mondayOf('2026-11-30')).toBe('2026-11-30')
    expect(mondayOf('2026-12-06')).toBe('2026-11-30')
    expect(weeksOfYear(2026).length).toBe(53) // 2026은 목요일로 시작 → 53주
    expect(weeksOfYear(2027).length).toBe(52)
    expect(weeksOfYear(2027)[0]).toBe('2027-01-04')
  })
  it('달·몇째 주로 이벤트, 설·추석·크리스마스는 덮어쓰기', () => {
    expect(eventOfWeek('2026-11-23').title).toBe('김장') // 11/26 목 = 4째
    expect(eventOfWeek('2026-12-21').title).toBe('크리스마스')
    expect(eventOfWeek('2026-02-16').title).toBe('설날')
    expect(eventOfWeek('2026-09-21').title).toBe('추석')
    expect(eventOfWeek('2028-01-24').title).toBe('설날') // 1월 설
    expect(eventOfWeek('2026-10-26').title).toBe('할로윈') // 10/29 목 = 5째 → 목록 마지막
  })
  it('목표 = 월~목 영업일 × 인원 × 80%, 공휴일 빼기', () => {
    expect(weekTarget('2026-11-30', 5, new Set())).toBe(16)
    const h = new Set(baseHolidays(2026))
    expect(weekTarget('2026-09-21', 5, h)).toBe(12) // 9/24 목 추석 연휴 → 3일
    expect(weekTarget('2026-12-21', 5, h)).toBe(16) // 12/25는 금요일
  })
  it('월~목 진행 / 금~일 성공·평범', () => {
    const c = new Map([['2026-11-30', 5], ['2026-12-01', 5], ['2026-12-02', 4], ['2026-12-03', 2]])
    expect(weekStatus('2026-12-02', 5, c, new Set()).phase).toBe('progress')
    expect(weekStatus('2026-12-04', 5, c, new Set()).phase).toBe('complete')
    c.set('2026-12-03', 1)
    expect(weekStatus('2026-12-05', 5, c, new Set()).phase).toBe('plain')
  })
  it('목록 52+2개 이상, 아이템 있음', () => {
    expect(MONTH_EVENTS.flat().length).toBeGreaterThanOrEqual(52)
    for (const e of MONTH_EVENTS.flat()) expect(e.items.length).toBeGreaterThan(0)
  })
})
