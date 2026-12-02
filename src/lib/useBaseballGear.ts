'use client'

// 야구 꾸미기 데이터 훅 — 선물 상자·보유 장비·장착 상태·이번 달 물주기(크레딧). 팀원이 4명뿐이라 전부 불러온다.
// 쓰기는 전부 서버 함수(send/admin_send/open/equip)로만 한다 — 잔액 확인과 랜덤 뽑기를 클라이언트가 못 건드리게.
// baseball_gear는 realtime publication에 없어서, 상자가 열릴 때(gift_boxes UPDATE) 다시 불러온다.

import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { getServerOffset, kstDate } from '@/lib/serverClock'
import {
  BOX_COST, NO_EQUIP, applyTrials, equipFromSlots, type GearTrial, gearErrorText, slotOf, type RewardProgress,
  type Equip, type GearPart, type GiftBox, type GiftTicket, type OwnedGear, type TeamKey,
} from '@/lib/baseballGear'
import { sharedChannel } from '@/lib/realtimeHub'

type EquipRow = { member_id: string; slots: unknown; bg_team: TeamKey | null }
type WaterRow = { member_id: string; watered_date: string }

function upsertBox(list: GiftBox[], b: GiftBox) {
  return list.some(x => x.id === b.id) ? list.map(x => (x.id === b.id ? b : x)) : [b, ...list]
}

export function useBaseballGear() {
  const [boxes, setBoxes] = useState<GiftBox[]>([])
  const [gear, setGear] = useState<OwnedGear[]>([])
  const [equipRows, setEquipRows] = useState<EquipRow[]>([])
  const [waterings, setWaterings] = useState<WaterRow[]>([])
  const [tickets, setTickets] = useState<GiftTicket[]>([])
  const [trials, setTrials] = useState<GearTrial[]>([])
  // 일일권 만료 판정용 시계(서버 시각) — 가장 빠른 만료 시각에 한 번 다시 그린다
  const [offset, setOffset] = useState(0)
  const [clock, setClock] = useState(() => Date.now())
  // 이번 달 'YYYY-MM' (서버 시각 KST) — 크레딧이 매달 리셋되는 기준
  const [month, setMonth] = useState(() => kstDate(Date.now()).slice(0, 7))
  const [loaded, setLoaded] = useState(false)
  const instanceId = useId()

  useEffect(() => {
    let active = true
    getServerOffset().then(off => { if (active) { setOffset(off); setMonth(kstDate(Date.now() + off).slice(0, 7)) } })
    return () => { active = false }
  }, [])

  const loadGear = useCallback(async () => {
    const { data } = await createClient().from('baseball_gear').select('member_id, team, part, acquired_at').order('acquired_at')
    if (data) setGear(data as OwnedGear[])
  }, [])

  useEffect(() => {
    let active = true
    const supabase = createClient()

    ;(async () => {
      const [b, g, e, w, tk, tr] = await Promise.all([
        supabase.from('baseball_gift_boxes').select('*').order('created_at', { ascending: false }),
        supabase.from('baseball_gear').select('member_id, team, part, acquired_at').order('acquired_at'),
        supabase.from('baseball_equip').select('member_id, slots, bg_team'),
        supabase.from('team_tree_waterings').select('member_id, watered_date').gte('watered_date', `${month}-01`),
        supabase.from('baseball_gift_tickets').select('*').order('created_at'), // 테이블이 아직 없으면 error → 빈 목록
        supabase.from('baseball_gear_trials').select('*').order('created_at'), // 〃
      ])
      if (!active) return
      if (b.data) setBoxes(b.data as GiftBox[])
      if (g.data) setGear(g.data as OwnedGear[])
      if (e.data) setEquipRows(e.data as EquipRow[])
      if (w.data) setWaterings(w.data as WaterRow[])
      if (tk.data) setTickets(tk.data as GiftTicket[])
      if (tr.data) setTrials(tr.data as GearTrial[])
      setLoaded(true)
    })()

    const channel = sharedChannel(`baseball-gear-${instanceId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'baseball_gift_boxes' }, payload => {
        if (!active || payload.eventType === 'DELETE') return
        setBoxes(prev => upsertBox(prev, payload.new as GiftBox))
        if (payload.eventType === 'UPDATE') loadGear()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'baseball_equip' }, payload => {
        if (!active || payload.eventType === 'DELETE') return
        const row = payload.new as EquipRow
        setEquipRows(prev => [...prev.filter(r => r.member_id !== row.member_id), row])
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'baseball_gift_tickets' }, payload => {
        if (!active || payload.eventType === 'DELETE') return
        const row = payload.new as GiftTicket
        setTickets(prev => [...prev.filter(t => t.id !== row.id), row])
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'baseball_gear_trials' }, payload => {
        if (!active) return
        const row = payload.new as GearTrial
        setTrials(prev => [...prev.filter(t => t.id !== row.id), row])
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'team_tree_waterings' }, payload => {
        if (!active) return
        const row = payload.new as WaterRow
        setWaterings(prev => [...prev, { member_id: row.member_id, watered_date: row.watered_date }])
      })
      .subscribe()

    return () => {
      active = false
      channel.unsubscribe()
    }
  }, [instanceId, loadGear, month])

  const nowMs = clock + offset
  useEffect(() => {
    const next = Math.min(...trials.map(t => Date.parse(t.expires_at)).filter(ms => ms > nowMs))
    if (!Number.isFinite(next)) return
    const id = setTimeout(() => setClock(Date.now()), Math.min(next - nowMs + 500, 2 ** 31 - 1))
    return () => clearTimeout(id)
  }, [trials, nowMs])

  // 만료된 일일권 아이템은 그릴 때 걸러 이전 장비로 되돌린다
  const equipMap = useMemo(
    () => new Map<string, Equip>(equipRows.map(r => {
      const mine = trials.filter(t => t.member_id === r.member_id)
      const owns = (team: string, part: string) => gear.some(g => g.member_id === r.member_id && g.team === team && g.part === part)
      return [r.member_id, equipFromSlots(applyTrials(r.slots, mine, owns, nowMs))]
    })),
    [equipRows, trials, gear, nowMs],
  )
  // 지금 쓸 수 있는 일일권(오늘 자정 전)
  const activeTrialsOf = useCallback(
    (memberId: string) => trials.filter(t => t.member_id === memberId && Date.parse(t.expires_at) > nowMs),
    [trials, nowMs],
  )
  const equipOf = useCallback((memberId: string | null | undefined): Equip => (memberId ? equipMap.get(memberId) ?? NO_EQUIP : NO_EQUIP), [equipMap])
  const bgChoiceOf = useCallback(
    (memberId: string | null | undefined): TeamKey | null => equipRows.find(r => r.member_id === memberId)?.bg_team ?? null,
    [equipRows],
  )

  // 서버 baseball_credit_balance와 같은 식 — 화면 표시용(실제 차감 가능 여부는 서버가 다시 확인)
  const waterCountOf = useCallback(
    (memberId: string) => waterings.filter(w => w.member_id === memberId && w.watered_date.slice(0, 7) === month).length,
    [waterings, month],
  )
  const sentThisMonthOf = useCallback(
    (memberId: string) => boxes.filter(b => b.kind === 'credit' && b.sender_id === memberId && kstDate(Date.parse(b.created_at)).slice(0, 7) === month).length,
    [boxes, month],
  )
  const balanceOf = useCallback(
    (memberId: string) => waterCountOf(memberId) - sentThisMonthOf(memberId) * BOX_COST,
    [waterCountOf, sentThisMonthOf],
  )

  const ticketsOf = useCallback((memberId: string) => tickets.filter(t => t.owner_id === memberId && !t.used_at).length, [tickets])

  const adminGrantTrial = useCallback(async (admin: string, member: string, team: TeamKey | null, part: GearPart | null): Promise<GearTrial | string> => {
    const { data, error } = await createClient().rpc('admin_grant_baseball_trial', { p_admin: admin, p_member: member, p_team: team, p_part: part })
    if (error) return gearErrorText(error.message)
    const row = data as GearTrial
    setTrials(prev => [...prev.filter(t => t.id !== row.id), row])
    return row
  }, [])

  const sendTicketBox = useCallback(async (sender: string, recipient: string, message: string): Promise<string | null> => {
    const { data, error } = await createClient().rpc('send_baseball_ticket_box', { p_sender: sender, p_recipient: recipient, p_message: message })
    if (error) return gearErrorText(error.message)
    const box = data as GiftBox
    setBoxes(prev => upsertBox(prev, box))
    setTickets(prev => {
      const i = prev.findIndex(t => t.owner_id === sender && !t.used_at)
      return i < 0 ? prev : prev.map((t, j) => (j === i ? { ...t, used_at: box.created_at, box_id: box.id } : t))
    })
    return null
  }, [])

  const adminGrantTicket = useCallback(async (admin: string, owner: string): Promise<string | null> => {
    const { data, error } = await createClient().rpc('admin_grant_baseball_ticket', { p_admin: admin, p_owner: owner })
    if (error) return gearErrorText(error.message)
    const row = data as GiftTicket
    setTickets(prev => [...prev.filter(t => t.id !== row.id), row])
    return null
  }, [])

  const sendBox = useCallback(async (sender: string, recipient: string, message: string): Promise<string | null> => {
    const { data, error } = await createClient().rpc('send_baseball_box', { p_sender: sender, p_recipient: recipient, p_message: message })
    if (error) return gearErrorText(error.message)
    setBoxes(prev => upsertBox(prev, data as GiftBox))
    return null
  }, [])

  // team/part를 null로 보내면 상자를 열 때 서버(open_baseball_box)가 랜덤으로 뽑는다
  const adminSendBox = useCallback(async (sender: string, recipient: string, team: TeamKey | null, part: GearPart | null, message: string): Promise<string | null> => {
    const { data, error } = await createClient().rpc('admin_send_baseball_box', {
      p_sender: sender, p_recipient: recipient, p_team: team, p_part: part, p_message: message,
    })
    if (error) return gearErrorText(error.message)
    setBoxes(prev => upsertBox(prev, data as GiftBox))
    return null
  }, [])

  const openBox = useCallback(async (boxId: string, member: string): Promise<{ box: GiftBox } | { error: string }> => {
    const { data, error } = await createClient().rpc('open_baseball_box', { p_box: boxId, p_member: member })
    if (error) return { error: gearErrorText(error.message) }
    const box = data as GiftBox
    setBoxes(prev => upsertBox(prev, box))
    await loadGear()
    return { box }
  }, [loadGear])

  // team null = 그 아이템이 들어가는 슬롯을 비운다(기본 장비로)
  const equip = useCallback(async (member: string, part: GearPart, team: TeamKey | null): Promise<string | null> => {
    const { data, error } = await createClient().rpc('equip_baseball_slot', {
      p_member: member, p_slot: slotOf(part), p_part: team ? part : null, p_team: team,
    })
    if (error) return gearErrorText(error.message)
    const row = data as EquipRow
    setEquipRows(prev => [...prev.filter(r => r.member_id !== row.member_id), row])
    return null
  }, [])

  // 기록 보상 진행도(서버 계산) — 장비 화면을 열 때 부른다
  const rewardProgress = useCallback(async (member: string): Promise<RewardProgress | null> => {
    const { data, error } = await createClient().rpc('baseball_reward_progress', { p_member: member })
    return error ? null : (data as RewardProgress)
  }, [])

  const claimReward = useCallback(async (member: string, part: GearPart, team: TeamKey): Promise<string | null> => {
    const { error } = await createClient().rpc('claim_baseball_reward', { p_member: member, p_part: part, p_team: team })
    if (error) return gearErrorText(error.message)
    await loadGear()
    return null
  }, [loadGear])

  const setBackground = useCallback(async (member: string, team: TeamKey | null): Promise<string | null> => {
    const { data, error } = await createClient().rpc('set_baseball_background', { p_member: member, p_team: team })
    if (error) return gearErrorText(error.message)
    const row = data as EquipRow
    setEquipRows(prev => [...prev.filter(r => r.member_id !== row.member_id), row])
    return null
  }, [])

  return { trials, activeTrialsOf, adminGrantTrial, tickets, ticketsOf, sendTicketBox, adminGrantTicket, boxes, gear, loaded, month, equipOf, bgChoiceOf, setBackground, waterCountOf, sentThisMonthOf, balanceOf, sendBox, adminSendBox, openBox, equip, rewardProgress, claimReward }
}
