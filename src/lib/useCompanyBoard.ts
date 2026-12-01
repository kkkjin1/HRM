'use client'

// 🎲 회사 한 바퀴 — 저장·실시간 연결. 판 = company_board_games 한 행, 쓰기는 DB 함수로만(add_company_board.sql · _v2.sql).
// 2026-11-30 v2: 멤버를 골라 판을 여러 개 동시에(최대 5판). 화면엔 내가 참가한 판만 — 진행 중 + 최근 7일 안에 끝난 판.
// 행동: 엔진(act)으로 새 상태 계산 → 화면 먼저 반영 → company_board_commit(version). CONFLICT면 최신을 다시 받아 같은 행동을 한 번 더 시도.
// 차례가 근무시간 4시간 넘게 멈추면, 그 판의 다른 참가자 화면이 autoAct로 대신 진행(1분마다 확인). 내 차례는 내 화면이 대신 굴리지 않는다.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useMembers } from '@/lib/useMembers'
import { useCurrentMember } from '@/lib/useCurrentMember'
import { displayName } from '@/lib/members'
import { getServerOffset } from '@/lib/serverClock'
import { act, autoAct, badgeFrom, canAct, isStale, newBoard, type Action, type BoardState } from '@/lib/companyBoard'

type Row = { id: number; state: BoardState; version: number; ended_at: string | null; created_by?: string | null; local?: boolean } // local = 내가 화면에 먼저 반영한 값(저장 응답 전)
// 서버에서 온 값이 지금 화면 값을 덮어도 되는지 — 더 옛 버전, 또는 내가 먼저 반영한 값과 같은 버전(= 반영 전 상태)이면 안 덮는다
const keepCur = (cur: Row | undefined, r: Row) => !!cur && (cur.version > r.version || (!!cur.local && !r.local && cur.version >= r.version))
const PALETTE = ['#3B82F6', '#EF4444', '#10B981', '#F59E0B', '#EC4899', '#14B8A6', '#F97316', '#64748B']
export const MAX_ACTIVE_GAMES = 2 // 진행 중인 판은 동시에 2개까지(2026-12-01, company_board_delete_limit.sql)
const RECENT_MS = 7 * 86400_000
const COLS = 'id, state, version, ended_at, created_by'
// 판 위 얼굴에 쓰는 짧은 이름(2026-12-01 사용자 지정). 이름 대신 멤버 id로 — 없으면 별명에서 자동(badgeFrom)
const BADGE: Record<string, string> = {
  '3cbb4fe6-d831-4385-b125-8ebe624c7dd4': '특그',
  '8c2de749-0239-490c-b219-05ef45aaecda': '강정',
  '9be2967c-a5cb-4830-acd3-e917f3bf38f2': '요미',
  '11bdc4fa-9c29-434c-a974-fd6aa3c6ccdf': '뤂',
  '1a3b6dc7-7de5-43c1-95db-760c6c315c02': '주디',
}

export function useCompanyBoard() {
  const { members } = useMembers()
  const { me } = useCurrentMember()
  const [rows, setRows] = useState<Row[]>([])
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const rowsRef = useRef<Row[]>([])
  useEffect(() => { rowsRef.current = rows }, [rows])
  const offsetRef = useRef(0)
  useEffect(() => { void getServerOffset().then(o => { offsetRef.current = o }) }, [])
  const now = () => Date.now() + offsetRef.current

  const nameOf = useCallback((id: string) => displayName(members.find(m => m.id === id)) || '?', [members])
  const badgeOf = useCallback((id: string) => BADGE[id] ?? badgeFrom(displayName(members.find(m => m.id === id)) || '?'), [members])
  const colorOf = useCallback((id: string) => PALETTE[(members.find(m => m.id === id)?.color_key ?? 0) % PALETTE.length], [members])

  const putRow = useCallback((r: Row, force = false) => {
    setRows(list => {
      const cur = list.find(x => x.id === r.id)
      if (!force && keepCur(cur, r)) return list
      const next = cur ? list.map(x => (x.id === r.id ? r : x)) : [r, ...list]
      return next.sort((a, b) => b.id - a.id)
    })
  }, [])

  const fetchAll = useCallback(async () => {
    const since = new Date(Date.now() - RECENT_MS).toISOString()
    const { data, error: e } = await createClient().from('company_board_games').select(COLS)
      .or(`ended_at.is.null,ended_at.gt.${since}`).order('id', { ascending: false }).limit(20)
    if (e) { setError('판을 불러오지 못했어요'); setLoaded(true); return [] as Row[] }
    setError(null)
    const list = (data as Row[] | null) ?? []
    // 받는 사이 저장 응답·실시간이 먼저 왔으면 그 값을 지킨다(옛 목록이 최신 화면을 덮지 않게)
    setRows(prev => list.map(r => { const cur = prev.find(x => x.id === r.id); return keepCur(cur, r) ? cur! : r }))
    setLoaded(true)
    return list
  }, [])
  const fetchOne = useCallback(async (id: number, force = false) => {
    const { data } = await createClient().from('company_board_games').select(COLS).eq('id', id).maybeSingle()
    if (data) putRow(data as Row, force)
    return (data as Row | null) ?? null
  }, [putRow])

  // 처음 불러오기 + 실시간
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 서버에서 받은 뒤(비동기)에만 상태를 바꾼다
    void fetchAll()
    const sb = createClient()
    // 채널 이름은 구독마다 새로(2026-12-01) — 같은 이름이면 supabase가 지우는 중인 예전 채널을 돌려줘서 탭을 오간 뒤 실시간이 끊겼다
    const ch = sb.channel(`company-board-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'company_board_games' }, payload => {
        // 방장이 판을 지우면 DELETE — 옛 행은 id만 온다
        if (payload.eventType === 'DELETE') { const id = (payload.old as { id?: number } | undefined)?.id; if (id) setRows(list => list.filter(x => x.id !== id)); return }
        const r = payload.new as Row | undefined
        if (r?.id) putRow(r)
      })
      .subscribe(st => { if (st === 'SUBSCRIBED') void fetchAll() })
    // 안전망: 화면이 다시 보일 때 + 보이는 동안 15초마다 다시 받기(실시간이 끊겨도 판이 멈춰 보이지 않게)
    const onVis = () => { if (!document.hidden) void fetchAll() }
    document.addEventListener('visibilitychange', onVis)
    const poll = setInterval(onVis, 15_000)
    return () => { void sb.removeChannel(ch); document.removeEventListener('visibilitychange', onVis); clearInterval(poll) }
  }, [fetchAll, putRow])

  // 내가 참가한 판만
  const myId = me?.id ?? null
  const mine = useMemo(() => rows.filter(r => myId && r.state.players.some(p => p.id === myId)), [rows, myId])
  const activeCount = rows.filter(r => !r.ended_at).length
  // 팀장은 자기가 없는 진행 중인 판도 보고 지울 수 있다
  const isLead = me?.role === 'lead'
  const others = useMemo(() => (isLead ? rows.filter(r => !r.ended_at && !(myId && r.state.players.some(p => p.id === myId))) : []), [rows, myId, isLead])
  // 고른 판 → 없으면 내 차례인 판 → 진행 중인 판 → 최근 끝난 판
  const game = mine.find(r => r.id === picked)
    ?? mine.find(r => !r.ended_at && myId && canAct(r.state, myId))
    ?? mine.find(r => !r.ended_at)
    ?? mine[0] ?? null

  // 저장은 한 줄로 차례대로(2026-12-01): 사고 바로 투자처럼 저장 중에 다음 동작을 눌러도 기다리지 않게 화면은 먼저 바꾸고,
  // 저장은 앞 저장이 끝난 뒤 그 응답(새 version)을 바탕으로 다시 계산해 보낸다
  const chain = useRef<Promise<void>>(Promise.resolve())
  const confirmed = useRef(new Map<number, Row>()) // 내 저장 응답으로 확정된 최신 행(rowsRef 는 렌더 뒤에야 바뀌므로)
  const baseOf = (id: number) => {
    const a = rowsRef.current.find(r => r.id === id), b = confirmed.current.get(id)
    return b && (!a || b.version >= a.version) ? b : a ?? null
  }
  const commit = useCallback(async (id: number, make: (s: BoardState) => BoardState) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const cur = attempt === 0 ? baseOf(id) : await fetchOne(id, true)
      if (!cur || cur.ended_at) return
      const next = make(cur.state)
      if (next === cur.state) return
      putRow({ ...cur, state: next, local: true }) // 화면 먼저 — 저장 응답(version+1)이 오면 덮인다
      setBusy(true)
      const { data, error: e } = await createClient().rpc('company_board_commit', { p_id: cur.id, p_version: cur.version, p_state: next, p_over: next.phase === 'over' })
      setBusy(false)
      if (!e && data) { confirmed.current.set(id, data as Row); putRow(data as Row); return }
      confirmed.current.delete(id)
      if (!e?.message?.includes('CONFLICT')) { setError('저장에 실패했어요 — 다시 시도해 주세요'); await fetchOne(id, true); return }
    }
  }, [fetchOne, putRow]) // baseOf 는 ref 만 읽는다

  const onAct = useCallback((a: Action) => {
    if (!me || !game) return
    setPicked(game.id) // 굴린 판에 머문다 — 안 고정하면 내 차례가 끝나는 순간 "내 차례인 다른 판"으로 화면이 바뀐다
    // 화면은 지금 보이는 값에서 바로(저장 중이어도) — 같은 동작을 두 번 눌러도 act 가 단계·차례를 확인해 무시한다
    const shownRow = rowsRef.current.find(r => r.id === game.id)
    if (shownRow && !shownRow.ended_at) {
      const opt = act(shownRow.state, me.id, a, now(), nameOf)
      if (opt !== shownRow.state) { const r = { ...shownRow, state: opt, local: true }; rowsRef.current = rowsRef.current.map(x => (x.id === r.id ? r : x)); putRow(r, true) }
    }
    const id = game.id
    chain.current = chain.current.then(() => commit(id, s => act(s, me.id, a, now(), nameOf))).catch(() => {})
  }, [me, game, commit, nameOf, putRow])

  // 고른 멤버로 새 판(나는 꼭 포함)
  const newGame = useCallback(async (ids: string[], laps: number) => {
    if (!me) return
    const set = [...new Set([me.id, ...ids])]
    if (set.length < 2) { setError('2명 이상이어야 시작할 수 있어요'); return }
    const order = [...set].sort(() => Math.random() - 0.5)
    setBusy(true)
    const { data, error: e } = await createClient().rpc('company_board_new', { p_state: newBoard(order, now(), laps) })
    setBusy(false)
    if (e) { setError(e.message.includes('TOO_MANY') ? `판은 동시에 ${MAX_ACTIVE_GAMES}개까지예요` : '새 판을 만들지 못했어요'); await fetchAll(); return }
    putRow(data as Row)
    setPicked((data as Row).id)
  }, [me, fetchAll, putRow])

  // 방장이 진행 중인 판 지우기
  const removeGame = useCallback(async (id: number) => {
    setBusy(true)
    const { error: e } = await createClient().rpc('company_board_delete', { p_id: id })
    setBusy(false)
    if (e) { setError(e.message.includes('NOT_HOST') ? '판을 만든 사람이나 팀장만 지울 수 있어요' : e.message.includes('ENDED') ? '끝난 판은 지울 수 없어요' : '판을 지우지 못했어요'); return }
    setRows(list => list.filter(x => x.id !== id))
    setPicked(p => (p === id ? null : p))
  }, [])

  // 멈춘 차례 자동 진행(1분마다, 내가 참가한 진행 중인 판)
  useEffect(() => {
    const t = setInterval(() => {
      for (const r of rowsRef.current) {
        if (r.ended_at || !myId || !r.state.players.some(p => p.id === myId) || canAct(r.state, myId) || !isStale(r.state, now())) continue
        void commit(r.id, s => autoAct(s, now(), Math.random, nameOf))
      }
    }, 60_000)
    return () => clearInterval(t)
  }, [commit, nameOf, myId])

  return {
    games: mine.map(r => ({ id: r.id, state: r.state, ended: !!r.ended_at, host: r.created_by ?? null })),
    others: others.map(r => ({ id: r.id, state: r.state, host: r.created_by ?? null })), isLead,
    gameId: game?.id ?? null, pick: setPicked,
    state: game?.state ?? null, ended: !!game?.ended_at,
    canCreate: activeCount < MAX_ACTIVE_GAMES,
    members: members.map(m => ({ id: m.id })),
    loaded, busy, error, meId: myId, people: { nameOf, colorOf, badgeOf }, onAct, newGame, removeGame, maxGames: MAX_ACTIVE_GAMES,
  }
}
