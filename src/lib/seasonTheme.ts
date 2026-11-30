'use client'

// 팀 나무 주간 이벤트 → 상단 메뉴줄 "이번 주 풍경"(2026-11-30, 계절 도감에서 전환).
// 팀 나무 카드(TeamTree)가 이번 주 상태(weekStatus)를 여기에 알리고, 상단 메뉴줄(SeasonHeaderBand)·글자색(useSeasonHeaderDark)이 그린다.
// 둘이 page.tsx 안에서 멀리 떨어져 있어서 props로 끌고 다니지 않고 작은 공용 저장소로 잇는다.
// 테마 끄기는 사람마다 다르게 원할 수 있어 내 브라우저(localStorage)에만 저장한다.

import { useSyncExternalStore } from 'react'
import type { WeekEvent } from '@/lib/weeklyEvents'

export type SeasonThemeState = {
  month: number // 1~12 — 배경
  event: WeekEvent
  pct: number // 0~1 — 월~목 진행률
  phase: 'progress' | 'complete' | 'plain'
}

const OFF_KEY = 'hrm.seasonTheme.off'

let state: SeasonThemeState | null = null
let off = false
let offLoaded = false

const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

function readOff() {
  if (!offLoaded) {
    offLoaded = true
    try { off = window.localStorage.getItem(OFF_KEY) === '1' } catch {}
  }
  return off
}

export function publishSeasonTheme(next: SeasonThemeState | null) {
  const key = (s: SeasonThemeState | null) => (s ? `${s.month}:${s.event.title}:${s.pct.toFixed(3)}:${s.phase}` : '')
  if (key(state) === key(next)) return
  state = next
  emit()
}

export function setSeasonThemeOff(v: boolean) {
  off = v
  offLoaded = true
  try {
    if (v) window.localStorage.setItem(OFF_KEY, '1')
    else window.localStorage.removeItem(OFF_KEY)
  } catch {}
  emit()
}

export function useSeasonTheme(): SeasonThemeState | null {
  return useSyncExternalStore(subscribe, () => state, () => null)
}

export function useSeasonThemeOff(): boolean {
  return useSyncExternalStore(subscribe, readOff, () => false)
}

// 끄지 않았고, 성공한 금~일이거나 월~목에 조금이라도 물을 줬을 때만 켜진다(실패한 금~일은 평범한 메뉴줄).
export function useActiveSeasonTheme(): (SeasonThemeState & { complete: boolean }) | null {
  const s = useSeasonTheme()
  const isOff = useSeasonThemeOff()
  if (!s || isOff || s.phase === 'plain' || (s.phase === 'progress' && s.pct <= 0)) return null
  return { ...s, complete: s.phase === 'complete' }
}
