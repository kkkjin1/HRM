'use client'

// 🎲 회사 한 바퀴 생중계(2026-12-02) — DB 를 거치지 않는 broadcast·presence 채널 하나(페이지에 한 번만 만들고 닫지 않는다).
// - row: 저장이 끝난 판 행을 바로 다른 사람에게(DB 변경 알림이 늦거나 "Too many database timeouts"로 끊겨도 상대 움직임이 바로 보이게)
//   받는 쪽은 미리 보기로만 쓰고 곧바로 DB 에서 다시 받아 확정한다(useCompanyBoard) — 저장 정합성은 서버(version)가 맡는다
// - rolling: 주사위를 흔드는 순간(저장 전) — 상대 화면에서도 주사위가 흔들린다
// - presence: 누가 홈에 있고 어느 판 창을 보고 있는지 — "판 보는 중 / 아직 안 들어옴"
// 채널 이름이 고정이라 지우고 바로 다시 만들면 supabase 가 지우는 중인 예전 채널을 돌려준다(94592c2) → 모듈에 하나만 두고 계속 쓰고,
// 계정이 바뀔 때만 지우기가 끝난 뒤 새로 만든다.

import type { RealtimeChannel } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { N_TILES } from '@/lib/companyBoard'

export type LiveRow = { id: number; state: unknown; version: number; ended_at: string | null; created_by?: string | null; created_at?: string }
export type Rolling = { gid: number; by: string; at: number; v?: number }
export type Presence = Record<string, { gid: number | null }> // 멤버 id → 보고 있는 판(창 닫혀 있으면 null)
type Ev = { row: LiveRow } | { rolling: Rolling } | { presence: Presence }

let ch: RealtimeChannel | null = null
let myKey: string | null = null
let joined = false
let mine: { gid: number | null } = { gid: null }
let pres: Presence = {}
let removing: Promise<unknown> = Promise.resolve()
const subs = new Set<(e: Ev) => void>()
const emit = (e: Ev) => { for (const f of subs) { try { f(e) } catch (err) { console.error(err) } } }

const posInt = (x: unknown) => { const n = Number(x); return Number.isInteger(n) && n > 0 ? n : 0 }
// 판 행 모양 확인(Codex R1-1) — 화면이 바로 쓰는 칸만이라도 맞아야 받는다
export function okRow(p: unknown): LiveRow | null {
  const r = p as Partial<LiveRow> | null
  const id = posInt(r?.id), version = posInt(r?.version)
  const st = r?.state as { players?: unknown; phase?: unknown; owners?: unknown; turn?: unknown; log?: unknown; dice?: unknown; title?: unknown } | undefined
  if (!id || !version || !st || typeof st !== 'object') return null
  const tile = (x: unknown) => Number.isInteger(x) && (x as number) >= 0 && (x as number) < N_TILES
  type P = { id?: unknown; pos?: unknown; cash?: unknown; laps?: unknown; skip?: unknown; pass?: unknown; out?: unknown }
  if (!Array.isArray(st.players) || st.players.length < 2 || st.players.length > 12) return null
  if (!st.players.every((p: P) => p && typeof p.id === 'string' && tile(p.pos) && [p.cash, p.laps, p.skip, p.pass].every(Number.isFinite) && typeof p.out === 'boolean')) return null
  // 차례·단계·칸 주인·기록 — 화면이 바로 읽는 것(Codex R2-1: 차례 번호가 범위 밖이면 current() 가 undefined)
  if (!Number.isInteger(st.turn) || (st.turn as number) < 0 || (st.turn as number) >= st.players.length) return null
  if (!['roll', 'buy', 'trip', 'over'].includes(st.phase as string)) return null
  if (!st.owners || typeof st.owners !== 'object' || Array.isArray(st.owners)) return null
  if (!Object.entries(st.owners).every(([k, o]) => tile(Number(k)) && o && typeof (o as { id?: unknown }).id === 'string' && Number.isFinite((o as { lv?: unknown }).lv))) return null
  if (!Array.isArray(st.log) || !st.log.every(l => l && typeof (l as { text?: unknown }).text === 'string')) return null
  if (st.dice != null && !(Array.isArray(st.dice) && st.dice.length === 2 && st.dice.every(d => Number.isInteger(d) && d >= 1 && d <= 6))) return null
  if (st.title != null && typeof st.title !== 'string') return null
  return { id, version, state: st, ended_at: typeof r?.ended_at === 'string' ? r.ended_at : null, created_by: typeof r?.created_by === 'string' ? r.created_by : null, created_at: typeof r?.created_at === 'string' ? r.created_at : undefined }
}

function build(meId: string) {
  const c = createClient().channel('company-board-live', { config: { broadcast: { self: false }, presence: { key: meId } } })
  const live = () => ch === c // 바뀐 예전 채널의 소식은 버린다
  c.on('broadcast', { event: 'row' }, ({ payload }) => { if (!live()) return; const r = okRow(payload); if (r) emit({ row: r }) })
    .on('broadcast', { event: 'rolling' }, ({ payload }) => {
      if (!live()) return
      const r = payload as Partial<Rolling> | null
      const gid = posInt(r?.gid), v = posInt(r?.v)
      if (gid && typeof r?.by === 'string') emit({ rolling: { gid, by: r.by, at: Date.now(), ...(v ? { v } : {}) } })
    })
    .on('presence', { event: 'sync' }, () => {
      if (!live()) return
      const st = c.presenceState<{ gid: number | null }>()
      const next: Presence = {}
      for (const [k, metas] of Object.entries(st)) next[k] = { gid: posInt(metas.find(m => m.gid != null)?.gid) || null }
      pres = next
      emit({ presence: pres })
    })
    .subscribe(st => {
      if (!live()) return
      joined = st === 'SUBSCRIBED'
      if (joined) void c.track(mine) // 다시 붙을 때마다 내가 보는 판을 다시 알린다
    })
  ch = c
}

function ensure(meId: string) {
  if (myKey === meId) return
  myKey = meId
  // 계정이 바뀜(드묾): 예전 채널·캐시를 버리고, 지우기가 끝난 뒤 같은 이름으로 새로 붙는다(Codex R1-2)
  const old = ch
  ch = null; joined = false; pres = {}
  if (old) removing = createClient().removeChannel(old).catch(() => {})
  void removing.then(() => { if (myKey === meId && !ch) build(meId) })
}

export function liveSubscribe(meId: string, f: (e: Ev) => void) {
  ensure(meId)
  subs.add(f)
  if (Object.keys(pres).length) f({ presence: pres })
  return () => { subs.delete(f) }
}
export function liveSend(event: 'row' | 'rolling', payload: LiveRow | Omit<Rolling, 'at'>) {
  if (ch && joined) void ch.send({ type: 'broadcast', event, payload })
}
// 내가 보고 있는 판(창 열면 그 판 id, 닫으면 null)
export function liveView(gid: number | null) {
  if (mine.gid === gid) return
  mine = { gid }
  if (ch && joined) void ch.track(mine)
}
