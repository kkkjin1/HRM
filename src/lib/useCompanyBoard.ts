'use client'

// 🎲 회사 한 바퀴 — 저장·실시간 연결. 판 = company_board_games 한 행, 쓰기는 DB 함수로만(add_company_board.sql · _v2.sql).
// 2026-11-30 v2: 멤버를 골라 판을 여러 개 동시에(지금 최대 2판). 화면엔 내가 참가한 진행 중인 판만(끝난 판은 보던 중일 때만, 2026-12-02).
// 행동: 엔진(act)으로 새 상태 계산 → 화면 먼저 반영 → company_board_commit(version). CONFLICT면 최신을 다시 받아 같은 행동을 한 번 더 시도.
// 차례가 근무시간 4시간 넘게 멈추면, 그 판의 다른 참가자 화면이 autoAct로 대신 진행(1분마다 확인). 내 차례는 내 화면이 대신 굴리지 않는다.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { sharedChannel } from '@/lib/realtimeHub'
import { liveSend, liveSubscribe, liveView, type Presence } from '@/lib/boardLive'
import { useMembers } from '@/lib/useMembers'
import { useCurrentMember } from '@/lib/useCurrentMember'
import { displayName } from '@/lib/members'
import { getServerOffset } from '@/lib/serverClock'
import { act, autoAct, badgeFrom, canAct, isStale, newBoard, type Action, type BoardState } from '@/lib/companyBoard'

type Row = { id: number; state: BoardState; version: number; ended_at: string | null; created_by?: string | null; created_at?: string; local?: boolean } // local = 내가 화면에 먼저 반영한 값(저장 응답 전)
// 서버에서 온 값이 지금 화면 값을 덮어도 되는지 — 더 옛 버전, 또는 내가 먼저 반영한 값과 같은 버전(= 반영 전 상태)이면 안 덮는다
const keepCur = (cur: Row | undefined, r: Row) => !!cur && (cur.version > r.version || (!!cur.local && !r.local && cur.version >= r.version))
const PALETTE = ['#3B82F6', '#EF4444', '#10B981', '#F59E0B', '#EC4899', '#14B8A6', '#F97316', '#64748B']
export const MAX_ACTIVE_GAMES = 2 // 진행 중인 판은 동시에 2개까지(2026-12-01, company_board_delete_limit.sql)
const RECENT_MS = 7 * 86400_000
const COLS = 'id, state, version, ended_at, created_by, created_at'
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
  // 판마다 마지막으로 바뀐 순번(새로 받음·지움) — 늦게 온 목록 응답이 그 뒤에 생긴 판을 지우거나 지운 판을 되살리지 않게(Codex R2-6)
  const tickRef = useRef(0)
  const touched = useRef(new Map<number, { at: number; del: boolean }>())
  const touch = (id: number, del: boolean) => { touched.current.set(id, { at: ++tickRef.current, del }) }
  const dropRow = useCallback((id: number) => {
    touch(id, true)
    serverRows.current.delete(id)
    setRows(list => list.filter(x => x.id !== id))
  }, [])
  const putRow = useCallback((r: Row, force = false) => {
    if (touched.current.get(r.id)?.del) return // 지운 판은 다시 넣지 않는다
    touch(r.id, false)
    noteServer(r)
    setRows(list => {
      const cur = list.find(x => x.id === r.id)
      if (!force && keepCur(cur, r)) return list
      const next = cur ? list.map(x => (x.id === r.id ? r : x)) : [r, ...list]
      return next.sort((a, b) => b.id - a.id)
    })
  }, [])

  const fetchSeq = useRef(0), fetchApplied = useRef(0)
  const fetchAll = useCallback(async () => {
    const since = new Date(Date.now() - RECENT_MS).toISOString()
    const start = tickRef.current
    const my = ++fetchSeq.current
    const { data, error: e } = await createClient().from('company_board_games').select(COLS)
      .or(`ended_at.is.null,ended_at.gt.${since}`).order('id', { ascending: false }).limit(20)
    // 나중에 시작한 목록 조회가 이미 반영됐으면 이 응답은 옛것 — 그 사이 지워진 판을 되살리지 않게 버린다(Codex R3-4)
    if (my < fetchApplied.current) return [] as Row[]
    fetchApplied.current = my
    if (e) { setError('판을 불러오지 못했어요'); setLoaded(true); return [] as Row[] }
    setError(null)
    // 지운 판은 응답에 남아 있어도 버린다
    const list = ((data as Row[] | null) ?? []).filter(r => !touched.current.get(r.id)?.del)
    list.forEach(noteServer)
    // 받는 사이 저장 응답·실시간이 먼저 왔으면 그 값을 지킨다(옛 목록이 최신 화면을 덮지 않게).
    // 조회를 시작한 뒤에 새로 들어온 판(방금 만든 판 등)은 응답에 없어도 남긴다
    setRows(prev => {
      const merged = list.map(r => { const cur = prev.find(x => x.id === r.id); return keepCur(cur, r) ? cur! : r })
      for (const x of prev) {
        const t = touched.current.get(x.id)
        if (t && !t.del && t.at > start && !merged.some(m => m.id === x.id)) merged.push(x)
      }
      return merged.sort((a, b) => b.id - a.id)
    })
    setLoaded(true)
    return list
  }, [])
  // 화면을 서버 확정 행으로 되돌린다 — 미리보기(local)는 걷어 내되, 이미 더 새 확정 행이 보이고 있으면 덮지 않는다(Codex R3-2)
  const restore = useCallback((r: Row) => {
    if (touched.current.get(r.id)?.del) return
    noteServer(r)
    setRows(list => {
      const cur = list.find(x => x.id === r.id)
      if (cur && !cur.local && cur.version > r.version) return list
      return (cur ? list.map(x => (x.id === r.id ? r : x)) : [r, ...list]).sort((a, b) => b.id - a.id)
    })
  }, [])
  // 저장이 안 된 뒤: 알고 있는 최신 확정 행으로 바로 걷고, 서버에서 다시 받아 한 번 더 맞춘다(받기 실패해도 미리보기는 이미 걷혔다)
  const repair = useCallback(async (id: number) => {
    const known = serverRows.current.get(id)
    if (known) restore(known)
    const { data } = await createClient().from('company_board_games').select(COLS).eq('id', id).maybeSingle()
    if (data) restore(data as Row)
  }, [restore])

  // 처음 불러오기 + 실시간(공용 채널 realtimeHub — 끊김·재연결·모바일 복귀는 허브가 맡는다)
  const liveRef = useRef(false) // 실시간이 지금 붙어 있는지
  const waitingRef = useRef(false) // 내가 들어간 진행 중인 판에서 남의 차례를 기다리는 중인지(빨리 다시 받기)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 서버에서 받은 뒤(비동기)에만 상태를 바꾼다
    void fetchAll()
    const ch = sharedChannel('company-board')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'company_board_games' }, payload => {
        // 방장이 판을 지우면 DELETE — 옛 행은 id만 온다
        if (payload.eventType === 'DELETE') { const id = (payload.old as { id?: number } | undefined)?.id; if (id) dropRow(id); return }
        const r = payload.new as Row | undefined
        if (r?.id && r.state) putRow(r)
      })
      // 다시 붙을 때마다 그사이 놓친 걸 받는다. 끊겨 있는 동안은 아래 5초 다시 받기
      .subscribe(st => { liveRef.current = st === 'SUBSCRIBED'; if (st === 'SUBSCRIBED') void fetchAll() })
    // 화면으로 돌아오면 바로 다시 받기(모바일 백그라운드에서 놓친 움직임)
    const onVis = () => { if (!document.hidden) void fetchAll() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('online', onVis)
    // 안전망: 보이는 동안 다시 받기 — 실시간이 끊겼거나 남의 차례를 기다리는 중이면 5초, 아니면 15초마다
    let tick = 0
    const poll = setInterval(() => {
      tick++
      if (document.hidden) return
      if (!liveRef.current || waitingRef.current || tick % 3 === 0) void fetchAll()
    }, 5_000)
    return () => {
      ch.unsubscribe()
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('online', onVis)
      clearInterval(poll)
    }
  }, [fetchAll, putRow, dropRow])

  // 생중계(boardLive): 저장된 행을 바로 받고, 상대가 주사위 흔드는 순간·누가 어느 판을 보는지
  const [presence, setPresence] = useState<Presence>({})
  const [rolling, setRolling] = useState<Record<number, { by: string; at: number; v: number }>>({})
  useEffect(() => {
    if (!me?.id) return
    return liveSubscribe(me.id, e => {
      if ('row' in e) {
        // 생중계 행은 "미리 보기"로만(Codex R1-1): 화면에 먼저 보여 주되 저장 바탕(serverRows)에는 넣지 않고(local),
        // 곧바로 DB 에서 그 판을 다시 받아 확정 행으로 덮는다 — 이상한 값·높은 가짜 버전이 와도 DB 값이 이긴다
        const r = e.row as Row
        const known = serverRows.current.get(r.id)?.version ?? 0
        if (r.version <= known || touched.current.get(r.id)?.del) return
        putRow({ ...r, local: true })
        setRolling(m => (m[r.id] && r.version > m[r.id].v ? Object.fromEntries(Object.entries(m).filter(([k]) => Number(k) !== r.id)) : m))
        // 다시 받기가 실패하거나 비면(지워짐 등) 마지막 확정 행으로 되돌린다(Codex R2-2)
        const back = () => { const k = serverRows.current.get(r.id); if (k) restore(k); else setRows(list => list.filter(x => !(x.id === r.id && x.local))) }
        void createClient().from('company_board_games').select(COLS).eq('id', r.id).maybeSingle()
          .then(({ data }) => { if (data) restore(data as Row); else back() }, back)
      } else if ('rolling' in e) {
        const v = e.rolling.v ?? serverRows.current.get(e.rolling.gid)?.version ?? 0
        setRolling(m => ({ ...m, [e.rolling.gid]: { by: e.rolling.by, at: e.rolling.at, v } }))
      } else setPresence(e.presence)
    })
  }, [me?.id, putRow, restore])
  // 흔들기 표시는 받은 때부터 4초 뒤 저절로 끝(저장이 실패했거나 행을 놓쳤을 때) — 판마다 따로, 가장 먼저 끝나는 것에 맞춰(Codex R1-3)
  useEffect(() => {
    const list = Object.values(rolling)
    if (!list.length) return
    const next = Math.min(...list.map(x => x.at)) + 4000
    const t = setTimeout(() => setRolling(m => Object.fromEntries(Object.entries(m).filter(([, x]) => Date.now() - x.at < 4000))), Math.max(0, next - Date.now()) + 20)
    return () => clearTimeout(t)
  }, [rolling])

  // 내가 참가한 판만 — 끝난 판은 목록에서 뺀다(2026-12-02). 지금 보고 있는 판은 끝나도 닫을 때까지 남긴다(결과 보기)
  const myId = me?.id ?? null
  const [hold, setHold] = useState<number | null>(null) // 판 창으로 보고 있는 판 — 끝나도 창을 닫을 때까지 목록에 남긴다(Codex R2-7: 목록에서 고르기만 한 판은 아님)
  const mine = useMemo(() => rows.filter(r => myId && r.state.players.some(p => p.id === myId) && (!r.ended_at || r.id === hold)), [rows, myId, hold])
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

  // 저장은 판마다 한 줄로 차례대로(2026-12-01): 사고 바로 투자처럼 저장 중에 다음 동작을 눌러도 기다리지 않게 화면은 먼저 바꾸고,
  // 저장은 앞 저장이 끝난 뒤 그 응답(새 version)을 바탕으로 다시 계산해 보낸다
  // 저장 바탕 = 서버가 확인한 최신 행(2026-12-02 수정). 예전엔 화면 값(rowsRef)을 바탕으로 써서, 페이지를 연 뒤 첫 동작은 이미 반영된 화면 상태에서
  // 다시 계산 → "바뀐 것 없음"으로 저장을 건너뛰었다 → 내 화면에서만 움직이고 상대에게는 안 보였다(7f2540f 부터)
  const baseOf = (id: number) => serverRows.current.get(id) ?? null
  // 동작마다 "눌렀을 때 바탕이 된 버전"을 들고 간다(Codex R2-2·R3-1). 줄의 첫 동작은 누른 순간의 확정 버전, 다음 동작은 앞 동작이 저장한 버전.
  // 저장할 때 서버 최신 버전이 그와 다르면(다른 기기·자동 진행이 끼어듦) 그 동작과 뒤에 줄 선 동작은 버리고 화면을 서버 최신으로 맞춘다
  // — 예전엔 같은 동작을 최신 상태에 다시 적용해서 엉뚱한 칸을 사거나 실패한 미리보기가 남았다
  const tails = useRef(new Map<number, Promise<number | null>>())
  const commit = useCallback(async (id: number, make: (s: BoardState) => BoardState, expect?: number | null): Promise<number | null> => {
    if (expect === null) { const k = serverRows.current.get(id); if (k) restore(k); return null } // 앞 동작이 취소됐다 — 이 동작의 바탕도 사라졌다, 미리보기도 걷는다
    const cur = baseOf(id)
    if (!cur || cur.ended_at) { await repair(id); return null }
    if (expect !== undefined && cur.version !== expect) {
      setError('다른 화면에서 먼저 움직였어요 — 최신 판으로 맞췄어요')
      await repair(id)
      return null
    }
    const next = make(cur.state)
    if (next === cur.state) { await repair(id); return null } // 서버 기준으론 할 수 없는 동작 — 미리보기를 걷는다
    // 화면 먼저(자동 진행처럼 onAct 를 안 거친 동작) — 이미 화면에 먼저 반영돼 있으면(onAct) 뒤에 누른 동작까지 보이는 그 화면을 둔다
    if (!rowsRef.current.find(r => r.id === id)?.local) putRow({ ...cur, state: next, local: true })
    setBusy(true)
    const { data, error: e } = await createClient().rpc('company_board_commit', { p_id: cur.id, p_version: cur.version, p_state: next, p_over: next.phase === 'over' })
    setBusy(false)
    if (!e && data) { putRow(data as Row); liveSend('row', data as Row); return (data as Row).version }
    setError(e?.message?.includes('CONFLICT') ? '다른 화면에서 먼저 움직였어요 — 최신 판으로 맞췄어요' : '저장에 실패했어요 — 다시 시도해 주세요')
    await repair(id)
    return null
  }, [repair, restore, putRow]) // baseOf 는 ref 만 읽는다

  const onAct = useCallback((a: Action) => {
    if (!me || !game) return
    setPicked(game.id) // 굴린 판에 머문다 — 안 고정하면 내 차례가 끝나는 순간 "내 차례인 다른 판"으로 화면이 바뀐다
    // 화면은 지금 보이는 값에서 바로(저장 중이어도) — 같은 동작을 두 번 눌러도 act 가 단계·차례를 확인해 무시한다
    const shownRow = rowsRef.current.find(r => r.id === game.id)
    if (!shownRow || shownRow.ended_at) return
    const opt = act(shownRow.state, me.id, a, now(), nameOf)
    if (opt === shownRow.state) return // 지금 화면에서 할 수 없는 동작(두 번 누름 등)은 저장 줄에 넣지 않는다(Codex R2-1)
    const r = { ...shownRow, state: opt, local: true }
    rowsRef.current = rowsRef.current.map(x => (x.id === r.id ? r : x))
    putRow(r, true)
    const id = game.id
    const prev = tails.current.get(id)
    const base = serverRows.current.get(id)?.version
    const job: Promise<number | null> = (prev ?? Promise.resolve(base ?? null))
      .then(expect => commit(id, s => act(s, me.id, a, now(), nameOf), expect))
      .catch(() => null)
    tails.current.set(id, job)
    void job.finally(() => { if (tails.current.get(id) === job) tails.current.delete(id) }) // 줄이 비면 다음 동작은 그때의 확정 버전부터
  }, [me, game, commit, nameOf, putRow])

  // 고른 멤버로 새 판(나는 꼭 포함)
  const newGame = useCallback(async (ids: string[], laps: number, title = '') => {
    if (!me) return
    const set = [...new Set([me.id, ...ids])]
    if (set.length < 2) { setError('2명 이상이어야 시작할 수 있어요'); return }
    const order = [...set].sort(() => Math.random() - 0.5)
    setBusy(true)
    const { data, error: e } = await createClient().rpc('company_board_new', { p_state: newBoard(order, now(), laps, title) })
    setBusy(false)
    if (e) { setError(e.message.includes('TOO_MANY') ? `판은 동시에 ${MAX_ACTIVE_GAMES}개까지예요` : '새 판을 만들지 못했어요'); await fetchAll(); return }
    putRow(data as Row)
    liveSend('row', data as Row)
    setPicked((data as Row).id)
  }, [me, fetchAll, putRow])

  // 방장이 진행 중인 판 지우기
  const removeGame = useCallback(async (id: number) => {
    setBusy(true)
    const { error: e } = await createClient().rpc('company_board_delete', { p_id: id })
    setBusy(false)
    if (e) { setError(e.message.includes('NOT_HOST') ? '판을 만든 사람이나 팀장만 지울 수 있어요' : e.message.includes('ENDED') ? '끝난 판은 지울 수 없어요' : '판을 지우지 못했어요'); return }
    dropRow(id)
    setPicked(p => (p === id ? null : p))
  }, [dropRow])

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

  // 주사위 흔들기 시작을 상대에게(저장 전)
  const startRoll = useCallback(() => { if (me && game) liveSend('rolling', { gid: game.id, by: me.id, v: game.version }) }, [me, game])
  const roll = game ? rolling[game.id] : undefined
  const rollingBy = roll && game && roll.v === game.version ? roll.by : null
  const info = (r: Row) => ({ title: r.state.title ?? null, createdAt: r.created_at ?? null, host: r.created_by ?? null })

  return {
    pickedGone, presence, rollingBy, startRoll, setViewing: liveView,
    games: mine.map(r => ({ id: r.id, state: r.state, ended: !!r.ended_at, ...info(r) })),
    others: others.map(r => ({ id: r.id, state: r.state, ...info(r) })), isLead,
    info: game ? info(game) : null,
    gameId: game?.id ?? null, pick: setPicked, hold: setHold,
    state: game?.state ?? null, ended: !!game?.ended_at,
    canCreate: activeCount < MAX_ACTIVE_GAMES,
    members: members.map(m => ({ id: m.id })),
    loaded, busy, error, meId: myId, people: { nameOf, colorOf, badgeOf }, onAct, newGame, removeGame, maxGames: MAX_ACTIVE_GAMES,
  }
}
