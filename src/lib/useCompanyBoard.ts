'use client'

// 🎲 회사 한 바퀴 — 저장·실시간 연결. 판 = company_board_games 한 행, 쓰기는 DB 함수로만(add_company_board.sql · _v2.sql).
// 2026-11-30 v2: 멤버를 골라 판을 여러 개 동시에(지금 최대 2판). 화면엔 내가 참가한 진행 중인 판만(끝난 판은 보던 중일 때만, 2026-12-02).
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

  // 서버에서 받은 최신 행(화면에 먼저 반영한 local 값은 넣지 않는다) — 저장은 늘 이 값을 바탕으로 다시 계산한다
  const serverRows = useRef(new Map<number, Row>())
  const noteServer = (r: Row) => { if (r.local) return; const c = serverRows.current.get(r.id); if (!c || r.version >= c.version) serverRows.current.set(r.id, r) }
  const putRow = useCallback((r: Row, force = false) => {
    noteServer(r)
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
    list.forEach(noteServer)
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
  const liveRef = useRef(false) // 실시간이 지금 붙어 있는지
  const waitingRef = useRef(false) // 내가 들어간 진행 중인 판에서 남의 차례를 기다리는 중인지(빨리 다시 받기)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 서버에서 받은 뒤(비동기)에만 상태를 바꾼다
    void fetchAll()
    const sb = createClient()
    let ch: ReturnType<typeof sb.channel> | null = null
    let dead = false
    let retry: ReturnType<typeof setTimeout> | null = null
    // 채널 이름은 구독마다 새로(2026-12-01) — 같은 이름이면 supabase가 지우는 중인 예전 채널을 돌려줘서 탭을 오간 뒤 실시간이 끊겼다
    // 다시 붙기는 20~40초 뒤(2026-12-02) — Realtime 서버가 "Too many database timeouts"로 구독을 거절하는 때가 있어, 빨리 다시 붙으면 서버 부담만 늘린다. 그동안은 5초마다 다시 받기
    const later = () => { liveRef.current = false; if (!retry && !dead) retry = setTimeout(() => { retry = null; connect() }, 20_000 + Math.random() * 20_000) }
    const connect = () => {
      if (dead) return
      if (retry) { clearTimeout(retry); retry = null }
      if (ch) void sb.removeChannel(ch)
      const mine = sb.channel(`company-board-${Math.random().toString(36).slice(2)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'company_board_games' }, payload => {
          // 방장이 판을 지우면 DELETE — 옛 행은 id만 온다
          if (payload.eventType === 'DELETE') { const id = (payload.old as { id?: number } | undefined)?.id; if (id) { serverRows.current.delete(id); setRows(list => list.filter(x => x.id !== id)) } return }
          const r = payload.new as Row | undefined
          if (r?.id && r.state) putRow(r)
        })
        // SUBSCRIBED 뒤에 서버가 DB 구독 실패를 따로 알려 준다(status: error) — 그러면 실시간이 안 오니 끊긴 것으로
        .on('system', {}, (m: { status?: string; extension?: string }) => { if (ch === mine && m?.extension === 'postgres_changes' && m.status !== 'ok') later() })
        .subscribe(st => {
          if (ch !== mine || dead) return // 갈아 끼운 예전 채널의 소식은 무시
          if (st === 'SUBSCRIBED') { liveRef.current = true; void fetchAll(); return }
          // 끊김(오류·시간 초과·닫힘) → 잠시 뒤 새 채널로 다시
          later()
        })
      ch = mine
    }
    connect()
    // 화면으로 돌아오면(모바일 백그라운드·잠금 해제·네트워크 복구) 예전 연결은 겉으로만 살아 있을 수 있어 새로 붙고 바로 다시 받는다(2026-12-02)
    // 잠깐 다른 탭에 갔다 온 정도(30초 미만)면 다시 받기만, 오래 떠나 있었거나 끊겨 있으면 새로 붙는다
    let lastWake = 0, hiddenAt = 0
    const wake = (force = false) => {
      if (document.hidden) { hiddenAt = hiddenAt || Date.now(); return }
      if (Date.now() - lastWake < 2000) return
      lastWake = Date.now()
      const away = hiddenAt ? Date.now() - hiddenAt : 0
      hiddenAt = 0
      void fetchAll()
      if (force || !liveRef.current || away >= 30_000) connect()
    }
    const onVis = () => wake()
    const onShow = (e: PageTransitionEvent) => wake(e.persisted) // 뒤로가기 캐시에서 돌아옴 = 연결이 죽어 있다
    const onOnline = () => wake(true) // 네트워크가 돌아옴 = 연결이 죽어 있다
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pageshow', onShow)
    window.addEventListener('online', onOnline)
    // 안전망: 보이는 동안 다시 받기 — 실시간이 끊겼거나 남의 차례를 기다리는 중이면 5초, 아니면 15초마다
    let tick = 0
    const poll = setInterval(() => {
      tick++
      if (document.hidden) return
      if (!liveRef.current || waitingRef.current || tick % 3 === 0) void fetchAll()
    }, 5_000)
    return () => {
      dead = true
      if (retry) clearTimeout(retry)
      if (ch) void sb.removeChannel(ch)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pageshow', onShow)
      window.removeEventListener('online', onOnline)
      clearInterval(poll)
    }
  }, [fetchAll, putRow])

  // 내가 참가한 판만 — 끝난 판은 목록에서 뺀다(2026-12-02). 지금 보고 있는 판은 끝나도 닫을 때까지 남긴다(결과 보기)
  const myId = me?.id ?? null
  const mine = useMemo(() => rows.filter(r => myId && r.state.players.some(p => p.id === myId) && (!r.ended_at || r.id === picked)), [rows, myId, picked])
  useEffect(() => { waitingRef.current = mine.some(r => !r.ended_at && !!myId && !canAct(r.state, myId)) }, [mine, myId])
  const activeCount = rows.filter(r => !r.ended_at).length
  // 팀장은 자기가 없는 진행 중인 판도 보고 지울 수 있다
  const isLead = me?.role === 'lead'
  const others = useMemo(() => (isLead ? rows.filter(r => !r.ended_at && !(myId && r.state.players.some(p => p.id === myId))) : []), [rows, myId, isLead])
  // 고른 판 → 없으면 내 차례인 판 → 진행 중인 판(끝난 판은 고른 경우에만)
  const game = mine.find(r => r.id === picked)
    ?? mine.find(r => !r.ended_at && myId && canAct(r.state, myId))
    ?? mine.find(r => !r.ended_at)
    ?? null

  // 저장은 한 줄로 차례대로(2026-12-01): 사고 바로 투자처럼 저장 중에 다음 동작을 눌러도 기다리지 않게 화면은 먼저 바꾸고,
  // 저장은 앞 저장이 끝난 뒤 그 응답(새 version)을 바탕으로 다시 계산해 보낸다
  const chain = useRef<Promise<void>>(Promise.resolve())
  // 저장 바탕 = 서버가 확인한 최신 행(2026-12-02 수정). 예전엔 화면 값(rowsRef)을 바탕으로 써서, 세션 첫 동작은 이미 반영된 화면 상태에서
  // 다시 계산 → "바뀐 것 없음"으로 저장을 건너뛰었다 → 내 화면에서만 움직이고 상대에게는 안 보였다(7f2540f 부터)
  const baseOf = (id: number) => serverRows.current.get(id) ?? null
  const commit = useCallback(async (id: number, make: (s: BoardState) => BoardState) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const cur = attempt === 0 ? baseOf(id) : await fetchOne(id, true)
      if (!cur || cur.ended_at) return
      const next = make(cur.state)
      if (next === cur.state) return
      // 화면 먼저(자동 진행처럼 onAct 를 안 거친 동작) — 이미 화면에 먼저 반영돼 있으면(onAct) 뒤에 누른 동작까지 보이는 그 화면을 둔다
      if (!rowsRef.current.find(r => r.id === id)?.local) putRow({ ...cur, state: next, local: true })
      setBusy(true)
      const { data, error: e } = await createClient().rpc('company_board_commit', { p_id: cur.id, p_version: cur.version, p_state: next, p_over: next.phase === 'over' })
      setBusy(false)
      if (!e && data) { putRow(data as Row); return }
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

  // 고른 판이 목록에서 사라짐(지워짐) — 판 창이 다른 판으로 바뀌지 않게 알려 준다
  const pickedGone = picked != null && loaded && !rows.some(r => r.id === picked)

  return {
    pickedGone,
    games: mine.map(r => ({ id: r.id, state: r.state, ended: !!r.ended_at, host: r.created_by ?? null })),
    others: others.map(r => ({ id: r.id, state: r.state, host: r.created_by ?? null })), isLead,
    gameId: game?.id ?? null, pick: setPicked,
    state: game?.state ?? null, ended: !!game?.ended_at,
    canCreate: activeCount < MAX_ACTIVE_GAMES,
    members: members.map(m => ({ id: m.id })),
    loaded, busy, error, meId: myId, people: { nameOf, colorOf, badgeOf }, onAct, newGame, removeGame, maxGames: MAX_ACTIVE_GAMES,
  }
}
