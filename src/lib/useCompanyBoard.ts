'use client'

// 🎲 회사 한 바퀴 — 저장·실시간 연결. 판은 company_board_games 한 행(가장 최근 판), 쓰기는 DB 함수로만(add_company_board.sql).
// 행동: 엔진(act)으로 새 상태 계산 → 화면 먼저 반영 → company_board_commit(version). CONFLICT면 최신을 다시 받아 같은 행동을 한 번 더 시도.
// 차례가 근무시간 4시간 넘게 멈추면, 판을 보고 있는 아무 화면이 autoAct로 대신 진행(1분마다 확인).

import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useMembers } from '@/lib/useMembers'
import { useCurrentMember } from '@/lib/useCurrentMember'
import { displayName } from '@/lib/members'
import { getServerOffset } from '@/lib/serverClock'
import { act, autoAct, isStale, newBoard, type Action, type BoardState } from '@/lib/companyBoard'

type Row = { id: number; state: BoardState; version: number; ended_at: string | null }
const PALETTE = ['#3B82F6', '#EF4444', '#10B981', '#F59E0B', '#EC4899', '#14B8A6', '#F97316', '#64748B']

export function useCompanyBoard() {
  const { members } = useMembers()
  const { me } = useCurrentMember()
  const [row, setRow] = useState<Row | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rowRef = useRef<Row | null>(null)
  useEffect(() => { rowRef.current = row }, [row])
  const offsetRef = useRef(0)
  useEffect(() => { void getServerOffset().then(o => { offsetRef.current = o }) }, [])
  const now = () => Date.now() + offsetRef.current

  const nameOf = useCallback((id: string) => displayName(members.find(m => m.id === id)) || '?', [members])
  const colorOf = useCallback((id: string) => PALETTE[(members.find(m => m.id === id)?.color_key ?? 0) % PALETTE.length], [members])

  const fetchLatest = useCallback(async () => {
    const { data, error: e } = await createClient().from('company_board_games').select('id, state, version, ended_at').order('id', { ascending: false }).limit(1).maybeSingle()
    if (e) { setError('판을 불러오지 못했어요'); setLoaded(true); return null }
    setError(null)
    setRow((data as Row | null) ?? null)
    setLoaded(true)
    return (data as Row | null) ?? null
  }, [])

  // 처음 불러오기 + 실시간
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 서버에서 받은 뒤(비동기)에만 상태를 바꾼다
    void fetchLatest()
    const sb = createClient()
    const ch = sb.channel('company-board')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'company_board_games' }, payload => {
        const r = payload.new as Row | undefined
        if (!r?.id) return
        const cur = rowRef.current
        if (!cur || r.id > cur.id || (r.id === cur.id && r.version > cur.version)) setRow(r)
      })
      .subscribe(st => { if (st === 'SUBSCRIBED') void fetchLatest() })
    return () => { void sb.removeChannel(ch) }
  }, [fetchLatest])

  // 상태 바꾸기(내 행동·자동 진행) — version 충돌이면 최신으로 다시 계산해 한 번 더
  const commit = useCallback(async (make: (s: BoardState) => BoardState) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const cur = attempt === 0 ? rowRef.current : await fetchLatest()
      if (!cur || cur.ended_at) return
      const next = make(cur.state)
      if (next === cur.state) return
      setRow({ ...cur, state: next }) // 화면 먼저
      setBusy(true)
      const { data, error: e } = await createClient().rpc('company_board_commit', { p_id: cur.id, p_version: cur.version, p_state: next, p_over: next.phase === 'over' })
      setBusy(false)
      if (!e && data) { setRow(data as Row); return }
      if (!e?.message?.includes('CONFLICT')) { setError('저장에 실패했어요 — 다시 시도해 주세요'); await fetchLatest(); return }
    }
  }, [fetchLatest])

  const onAct = useCallback((a: Action) => {
    if (!me) return
    void commit(s => act(s, me.id, a, now(), nameOf))
     
  }, [me, commit, nameOf])

  const newGame = useCallback(async () => {
    const ids = members.map(m => m.id)
    if (ids.length < 2) { setError('2명 이상이어야 시작할 수 있어요'); return }
    // 순서는 섞어서
    const order = [...ids].sort(() => Math.random() - 0.5)
    setBusy(true)
    const { data, error: e } = await createClient().rpc('company_board_new', { p_state: newBoard(order, now()) })
    setBusy(false)
    if (e) { setError(e.message.includes('ACTIVE') ? '이미 진행 중인 판이 있어요' : '새 판을 만들지 못했어요'); await fetchLatest(); return }
    setRow(data as Row)
     
  }, [members, fetchLatest])

  // 멈춘 차례 자동 진행(1분마다)
  useEffect(() => {
    const t = setInterval(() => {
      const cur = rowRef.current
      if (!cur || cur.ended_at || !isStale(cur.state, now())) return
      void commit(s => autoAct(s, now(), Math.random, nameOf))
    }, 60_000)
    return () => clearInterval(t)
     
  }, [commit, nameOf])

  return { state: row?.state ?? null, ended: !!row?.ended_at, loaded, busy, error, meId: me?.id ?? null, people: { nameOf, colorOf }, onAct, newGame }
}
