'use client'

// 🎲 회사 한 바퀴 초대 알림(2026-12-01) — 운동장 레이싱·포격전처럼 "○○님이 판을 열었어요"를 홈 "한 판" 카드에서 알린다.
// 대상: 내가 참가자로 들어간 진행 중인 판 중 남이 연 것(created_by = 연 사람, 서버가 기록). 확인(들어가기·한 바퀴 탭 열기)하면 다시 안 띄운다.
// 그 순간 접속해 있지 않았어도 다음에 홈을 열면 보인다(최근 3일 안에 열린 판, 이 브라우저에 확인 기록이 없는 것).
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useCurrentMember } from '@/lib/useCurrentMember'
import { sharedChannel } from '@/lib/realtimeHub'

export type BoardInvite = { id: number; host: string; count: number; title: string | null }
type InviteRow = { id: number; created_by: string | null; created_at: string; ended_at: string | null; state: { players?: { id: string }[]; title?: string } }

const SEEN_KEY = 'hrm_board_seen_invites'
const RECENT_MS = 3 * 86400_000
const readSeen = (): number[] => { try { const v = JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? '[]'); return Array.isArray(v) ? v.filter(Number.isFinite) : [] } catch { return [] } }
const writeSeen = (ids: number[]) => { try { window.localStorage.setItem(SEEN_KEY, JSON.stringify(ids.slice(-50))) } catch {} }

export function useBoardInvites() {
  const { me } = useCurrentMember()
  const myId = me?.id ?? null
  const [invites, setInvites] = useState<BoardInvite[]>([])

  useEffect(() => {
    if (!myId) return
    const take = (r: InviteRow) => {
      if (r.ended_at || !r.created_by || r.created_by === myId) return null
      if (!r.state?.players?.some(p => p.id === myId)) return null
      if (Date.now() - Date.parse(r.created_at) > RECENT_MS || readSeen().includes(r.id)) return null
      return { id: r.id, host: r.created_by, count: r.state.players.length, title: r.state.title ?? null }
    }
    const add = (list: BoardInvite[]) => setInvites(prev => [...list.filter(x => !prev.some(p => p.id === x.id)), ...prev].sort((a, b) => b.id - a.id))
    const sb = createClient()
    void sb.from('company_board_games').select('id, created_by, created_at, ended_at, state').is('ended_at', null)
      .gt('created_at', new Date(Date.now() - RECENT_MS).toISOString()).order('id', { ascending: false }).limit(10)
      .then(({ data }) => add(((data as InviteRow[] | null) ?? []).map(take).filter((x): x is BoardInvite => !!x)))
    const ch = sharedChannel(`company-board-invite-${Math.random().toString(36).slice(2)}`) // 구독마다 새 이름(같은 이름이면 지우는 중인 채널을 돌려받아 끊김)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'company_board_games' }, payload => {
        const inv = take(payload.new as InviteRow)
        if (inv) add([inv])
      })
      // 판이 끝나면 알림에서 뺀다
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'company_board_games' }, payload => {
        const r = payload.new as InviteRow
        if (r?.ended_at) setInvites(prev => prev.filter(x => x.id !== r.id))
      })
      // 방장이 판을 지우면 알림에서도 뺀다(옛 행은 id만 온다)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'company_board_games' }, payload => {
        const id = (payload.old as { id?: number } | undefined)?.id
        if (id) setInvites(prev => prev.filter(x => x.id !== id))
      })
      .subscribe()
    return () => { void ch.unsubscribe() }
  }, [myId])

  // 확인했으면 다시 안 띄운다(id 하나 또는 전부)
  const dismiss = useCallback((id?: number) => {
    setInvites(prev => {
      const gone = id == null ? prev : prev.filter(x => x.id === id)
      writeSeen([...readSeen(), ...gone.map(x => x.id)])
      return id == null ? [] : prev.filter(x => x.id !== id)
    })
  }, [])
  return { invites, dismiss }
}
