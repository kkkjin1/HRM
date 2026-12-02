'use client'

// 실시간(postgres_changes) 공용 채널 하나(2026-12-02).
// 예전엔 홈 카드마다 채널을 따로 열어 한 화면에 20개 남짓 → Supabase Realtime 이 "Too many database timeouts"로 구독을 자주 거절했다.
// 이제 데이터 변경 구독은 전부 이 허브의 채널 하나에 모은다(같은 표·조건은 한 번만 구독하고 받은 소식을 나눠 준다).
// - 쓰는 법은 supabase 채널과 같다: sharedChannel('이름').on('postgres_changes', {...}, cb).subscribe(status => ...) / 정리는 .unsubscribe()
// - 새 표·조건이 생기면 잠깐(0.4~1초, 최대 2초) 모았다가 채널을 한 번 다시 만든다. 다시 붙으면 모두에게 status 'SUBSCRIBED' 를 다시 알려 준다(그 사이 놓친 걸 다시 받게)
// - 끊기거나 서버가 거절하면 20~40초 뒤 다시(빨리 다시 붙으면 서버 부담만 늘어난다). 30초 넘게 화면을 떠났다 오거나 네트워크가 돌아오면 바로 다시
// - 사람끼리 주고받는 broadcast·presence 채널(게임·회의 칸 잠금 등)은 여기 넣지 않는다

import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'

type Payload = RealtimePostgresChangesPayload<{ [key: string]: any }> // eslint-disable-line @typescript-eslint/no-explicit-any -- 표마다 모양이 달라 받는 쪽에서 좁힌다
type Spec = { event: '*' | 'INSERT' | 'UPDATE' | 'DELETE'; schema: string; table: string; filter?: string }
export type HubStatus = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED'
type Binding = { key: string; spec: Spec; cb: (p: Payload) => void }

const keyOf = (s: Spec) => `${s.event}|${s.schema}|${s.table}|${s.filter ?? ''}`
const subs = new Set<HubSub>()
let ch: RealtimeChannel | null = null
let bound = new Set<string>()
let live = false
let buildTimer: ReturnType<typeof setTimeout> | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
let hiddenAt = 0
let listening = false

export const isRealtimeLive = () => live

function notify(st: HubStatus, only?: HubSub) {
  for (const s of only ? [only] : subs) { try { s.status?.(st) } catch (e) { console.error(e) } }
}

function down(st: HubStatus) {
  const was = live
  live = false
  if (was || st !== 'CLOSED') notify(st)
  if (!retryTimer && subs.size) retryTimer = setTimeout(() => { retryTimer = null; build() }, 20_000 + Math.random() * 20_000)
}

function build() {
  buildTimer = null
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null }
  const sb = createClient()
  const want = new Map<string, Spec>()
  for (const s of subs) for (const b of s.bindings) want.set(b.key, b.spec)
  const old = ch
  // 갈아 끼우는 동안은 끊긴 것 — 알려 줘야 "붙어 있을 때만 캐시를 믿는" 쪽(회의 캐시 무효화)이 그 틈을 믿지 않는다
  if (old && live) { live = false; notify('CLOSED') }
  if (!want.size) { ch = null; bound = new Set(); live = false; if (old) void sb.removeChannel(old); return }
  const mine = sb.channel(`hub-${Math.random().toString(36).slice(2)}`)
  for (const [key, spec] of want) {
    mine.on('postgres_changes', spec, (p: Payload) => {
      if (ch !== mine) return // 갈아 끼운 예전 채널의 소식은 버린다(두 번 받지 않게)
      for (const s of subs) for (const b of s.bindings) if (b.key === key) { try { b.cb(p) } catch (e) { console.error(e) } }
    })
  }
  // SUBSCRIBED 뒤에 서버가 DB 구독 실패를 따로 알려 준다(status: error) — 그러면 실시간이 안 온다
  mine.on('system', {}, (m: { status?: string; extension?: string }) => {
    if (ch === mine && m?.extension === 'postgres_changes' && m.status !== 'ok') down('CHANNEL_ERROR')
  })
  mine.subscribe(st => {
    if (ch !== mine) return
    if (st === 'SUBSCRIBED') { live = true; notify('SUBSCRIBED') }
    else down(st as HubStatus)
  })
  ch = mine
  bound = new Set(want.keys())
  if (old) void sb.removeChannel(old)
}

// 새 구독 조건이 들어오면 조금 모았다가 한 번에(처음 0.4초, 채널이 이미 있으면 1초 — 카드들이 늦게 뜨며 조건이 하나씩 늘 때마다 다시 붙지 않게).
// 계속 들어와도 처음 요청부터 2초 안에는 만든다
let firstAsk = 0
const schedule = (ms = 400) => {
  const now = Date.now()
  if (!buildTimer) firstAsk = now
  else clearTimeout(buildTimer)
  buildTimer = setTimeout(build, Math.max(0, Math.min(ms, firstAsk + 2000 - now)))
}

function listen() {
  if (listening || typeof window === 'undefined') return
  listening = true
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = hiddenAt || Date.now(); return }
    const away = hiddenAt ? Date.now() - hiddenAt : 0
    hiddenAt = 0
    // 모바일 백그라운드·잠금 뒤엔 연결이 겉으로만 살아 있을 수 있다
    if (subs.size && (!live || away >= 30_000)) schedule(0)
  })
  window.addEventListener('online', () => { if (subs.size) schedule(0) })
  window.addEventListener('pageshow', e => { if (e.persisted && subs.size) schedule(0) })
}

export class HubSub {
  bindings: Binding[] = []
  status?: (st: HubStatus) => void
  private on_ = false
  constructor(readonly name: string) {}
  on(_type: 'postgres_changes', spec: Spec, cb: (p: Payload) => void): this {
    this.bindings.push({ key: keyOf(spec), spec, cb })
    return this
  }
  subscribe(status?: (st: HubStatus) => void): this {
    if (this.on_) return this
    this.on_ = true
    this.status = status
    listen()
    subs.add(this)
    if (this.bindings.some(b => !bound.has(b.key)) || !ch) schedule(ch ? 1000 : 400)
    else if (live) queueMicrotask(() => { if (subs.has(this)) notify('SUBSCRIBED', this) })
    return this
  }
  unsubscribe() {
    if (!subs.delete(this)) return
    // 구독 조건은 남겨 둔다(화면을 오갈 때마다 채널을 다시 만들지 않게). 아무도 안 쓰면 잠시 뒤 닫는다
    if (!subs.size) setTimeout(() => { if (!subs.size && !buildTimer) build() }, 5000)
  }
}

export function sharedChannel(name: string) {
  return new HubSub(name)
}
