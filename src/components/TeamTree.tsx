'use client'

// 팀 나무. 팀 전체에 한 그루뿐이고, 하루에 한 번 누구든 물을 주면 자란다 — 개인 성과가 아니라
// "다 같이 매일 조금씩" 쌓이는 걸 보여주는 게 목적이라 개인별 진행률이 아니라 팀 전체 누적으로만 큰다.
// 거목(최고 단계) 이후에는 주간 이벤트(lib/weeklyEvents.ts): 매주 이벤트 하나, 월~목 물주기 합이 목표(영업일 × 인원 × 80%)를 넘으면
// 그 주 금~일에 상단 메뉴줄이 화려해지고(SeasonTheme), 올해 달력에 그 주 도장이 찍힌다. 월~목은 진행률만큼 조금씩 물든다.
// (2026-11-30 계절 도감 24칸 → 주간 이벤트로 전환. DB는 그대로 — 물주기 기록만으로 계산)

import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { rpcTodayDate } from '@/lib/serverToday'
import { useAllMembers } from '@/lib/useMembers'
import { useCurrentMember } from '@/lib/useCurrentMember'
import { displayNameFull } from '@/lib/members'
import ClickableAvatar from '@/components/ClickableAvatar'
import { publishSeasonTheme, setSeasonThemeOff, useSeasonThemeOff } from '@/lib/seasonTheme'
import { baseHolidays, eventOfWeek, weekCount, weekStatus, weekTarget, weeksOfYear, type WeekStatus } from '@/lib/weeklyEvents'
import { sharedChannel } from '@/lib/realtimeHub'

type Stage = { min: number; emoji: string; label: string }
type WaterRow = { member_id: string; watered_date: string }

const STAGES: Stage[] = [
  { min: 0, emoji: '🌰', label: '씨앗' },
  { min: 1, emoji: '🌱', label: '새싹' },
  { min: 7, emoji: '🌿', label: '어린 나무' },
  { min: 21, emoji: '🪴', label: '나무' },
  { min: 50, emoji: '🌳', label: '무성한 나무' },
  { min: 100, emoji: '🌲', label: '거목' },
]
const MAX_STAGE_THRESHOLD = STAGES[STAGES.length - 1].min
const RANK_ICONS = ['🥇', '🥈', '🥉', '🎖️', '🌟']

function stageOf(total: number) {
  let idx = 0
  for (let i = 0; i < STAGES.length; i++) if (total >= STAGES[i].min) idx = i
  return idx
}

// 올해 달력 — 목요일이 올해에 드는 주(52~53칸). 성공한 주는 그 주 아이콘 도장, 이번 주는 테두리, 지난 실패 주는 흐린 점.
function YearCalendar({ year, thisMonday, isWin }: { year: number; thisMonday: string; isWin: (monday: string) => boolean }) {
  const [open, setOpen] = useState(false)
  const themeOff = useSeasonThemeOff()
  const weeks = weeksOfYear(year)
  const wins = weeks.filter(m => m < thisMonday && isWin(m)).length + (isWin(thisMonday) ? 1 : 0)
  return (
    <div className="mt-2.5">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between text-[11px] text-[#9C9C96] hover:text-[#5B54C4]">
        <span className="flex items-center gap-1.5">
          <span>📅 {year} 달력</span>
          <span className="font-semibold text-[#4A4A46]">{wins}/{weeks.length}</span>
        </span>
        <span>{open ? '접기 ▴' : '펼치기 ▾'}</span>
      </button>
      {open && (
        <>
          <div className="mt-2 grid grid-cols-13 gap-[3px]" style={{ gridTemplateColumns: 'repeat(13, minmax(0, 1fr))' }}>
            {weeks.map(m => {
              const ev = eventOfWeek(m)
              const past = m < thisMonday
              const now = m === thisMonday
              const win = (past || now) && isWin(m)
              return (
                <div key={m} title={`${Number(m.slice(5, 7))}/${Number(m.slice(8, 10))} 주 · ${ev.title}${win ? ' ✓' : ''}`}
                  className={`flex aspect-square items-center justify-center rounded-md text-[12px] leading-none ${
                    win ? 'bg-[#EEF1FE]' : now ? 'bg-white' : 'bg-[#F7F7F5]'
                  } ${now ? 'ring-2 ring-[#5B54C4]' : ''}`}>
                  {win ? ev.emoji : past ? <span className="h-1 w-1 rounded-full bg-[#D6D5D0]" /> : ev.special ? <span className="opacity-25 grayscale">{ev.emoji}</span> : ''}
                </div>
              )
            })}
          </div>
          <div className="mt-1.5 flex justify-end">
            <button onClick={() => setSeasonThemeOff(!themeOff)} className="text-[10.5px] text-[#B0B0AA] underline underline-offset-2 hover:text-[#5B54C4]">
              {themeOff ? '메뉴줄 꾸밈 켜기' : '메뉴줄 꾸밈 끄기'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}


function StagePath({ stageIdx }: { stageIdx: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {STAGES.map((s, i) => (
        <div key={s.label} className="flex items-center gap-0.5">
          {i > 0 && <span className={`w-2 h-px ${i <= stageIdx ? 'bg-[#5B54C4]' : 'bg-[#E0DFDB]'}`} />}
          <span
            title={i <= stageIdx ? s.label : `${s.label} (누적 ${s.min}회)`}
            className={`text-[15px] leading-none ${i <= stageIdx ? '' : 'opacity-25 grayscale'}`}
          >
            {s.emoji}
          </span>
        </div>
      ))}
    </div>
  )
}


export default function TeamTree() {
  // 단계 간격(팀원 수 × 영업일)은 등록된 팀원 전체 기준 — 입사 예정자 제외 명단을 쓰면 인원이 바뀔 때마다 계절 단계가 다시 계산돼 튄다.
  const { members, loaded: membersLoaded } = useAllMembers()
  const { me } = useCurrentMember()
  const [treeId, setTreeId] = useState<string | null>(null)
  const [plantedAt, setPlantedAt] = useState<string | null>(null)
  const [waterRows, setWaterRows] = useState<WaterRow[]>([])
  const [today, setToday] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [teamHolidays, setTeamHolidays] = useState<string[]>([])
  const treeIdRef = useRef<string | null>(null)
  const todayRef = useRef<string | null>(null)
  const meIdRef = useRef<string | null>(null)

  useEffect(() => {
    meIdRef.current = me?.id ?? null
  }, [me])

  useEffect(() => {
    let active = true
    const supabase = createClient()

    ;(async () => {
      const { data: dateData } = await rpcTodayDate()
      const dateStr = dateData as string | null
      if (!active || !dateStr) return
      setToday(dateStr)
      todayRef.current = dateStr

      void fetch('/api/holidays').then(r => r.json()).then(j => { if (active && j?.ok) setTeamHolidays((j.holidays as { date: string }[]).map(h => h.date)) }).catch(() => {})
      const { data: tree } = await supabase.from('team_tree').select('id, planted_at').limit(1).maybeSingle()
      if (!active || !tree) { setLoaded(true); return }
      setTreeId(tree.id)
      treeIdRef.current = tree.id
      setPlantedAt(tree.planted_at)

      const { data: allRows } = await supabase
        .from('team_tree_waterings')
        .select('member_id, watered_date')
        .eq('tree_id', tree.id)
      if (!active) return
      setWaterRows(allRows ?? [])
      setLoaded(true)
    })()

    const channel = sharedChannel(`fun-team-tree-${Math.random().toString(36).slice(2)}`) // 공용 실시간 채널(realtimeHub)에 붙는다
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'team_tree_waterings' }, payload => {
        const row = payload.new as { tree_id: string; member_id: string; watered_date: string }
        if (row.tree_id !== treeIdRef.current) return
        if (row.member_id === meIdRef.current) return // 내 물주기는 water()에서 이미 낙관적으로 반영됨 — 중복 카운트 방지
        setWaterRows(prev => [...prev, { member_id: row.member_id, watered_date: row.watered_date }])
      })
      .subscribe()

    return () => {
      active = false
      channel.unsubscribe()
    }
  }, [])

  const todayWaterers = useMemo(
    () => [...new Set(waterRows.filter(r => r.watered_date === today).map(r => r.member_id))],
    [waterRows, today],
  )

  const currentMonth = today?.slice(0, 7) ?? null // 매달 새로 시작 — 역전의 기회를 위해 전체 누적이 아닌 이번 달 집계만 랭킹에 반영
  const ranking = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of waterRows) {
      if (r.watered_date.slice(0, 7) !== currentMonth) continue
      counts.set(r.member_id, (counts.get(r.member_id) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
  }, [waterRows, currentMonth])

  // 주간 목표 인원은 지금 근무 중인 팀원(입사 예정자 제외)
  const people = members.filter(m => !m.hired_at || !today || m.hired_at <= today).length || members.length
  const countByDate = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of waterRows) m.set(r.watered_date, (m.get(r.watered_date) ?? 0) + 1)
    return m
  }, [waterRows])
  const holidaySet = useMemo(() => {
    const y = today ? Number(today.slice(0, 4)) : new Date().getFullYear()
    return new Set([...baseHolidays(y - 1), ...baseHolidays(y), ...baseHolidays(y + 1), ...teamHolidays])
  }, [today, teamHolidays])
  const week: WeekStatus | null = useMemo(() => (today ? weekStatus(today, people, countByDate, holidaySet) : null), [today, people, countByDate, holidaySet])

  // 상단 메뉴줄에 이번 주 상태를 알린다(거목 이후에만)
  const grown = waterRows.length >= MAX_STAGE_THRESHOLD
  useEffect(() => {
    if (!week || !grown) { publishSeasonTheme(null); return }
    publishSeasonTheme({ month: week.month, event: week.event, pct: week.pct, phase: week.phase })
  }, [week, grown])

  async function water() {
    if (!me || !today || !treeId || busy || todayWaterers.includes(me.id)) return
    setBusy(true)
    setWaterRows(prev => [...prev, { member_id: me.id, watered_date: today }]) // 낙관적 업데이트 — 실패해도 realtime/새로고침으로 곧 정정된다
    const supabase = createClient()
    const { error } = await supabase.from('team_tree_waterings').insert({ tree_id: treeId, member_id: me.id, watered_date: today })
    if (error) {
      setWaterRows(prev => {
        const idx = prev.findIndex(r => r.member_id === me.id && r.watered_date === today)
        if (idx === -1) return prev
        return [...prev.slice(0, idx), ...prev.slice(idx + 1)]
      })
    }
    setBusy(false)
  }

  if (!loaded || !membersLoaded) return <div className="bg-white border border-[#E8E8E4] rounded-2xl p-5"><p className="text-[13px] text-[#9C9C96]">불러오는 중...</p></div>
  if (!treeId) return null

  const total = waterRows.length
  const stageIdx = stageOf(total)
  const stage = STAGES[stageIdx]
  const next = STAGES[stageIdx + 1]
  const iHaveWatered = !!me && todayWaterers.includes(me.id)
  const waterers = todayWaterers.map(id => members.find(m => m.id === id)).filter((m): m is NonNullable<typeof m> => !!m)

  // 거목 전: 성장 단계 / 거목 후: 이번 주 이벤트
  const weekly = !next && week
  const featured = weekly ? { emoji: week.event.emoji, label: `${week.event.title} 주간` } : { emoji: stage.emoji, label: stage.label }
  const progressPct = weekly
    ? Math.round(week.pct * 100)
    : next ? Math.min(100, Math.round(((total - stage.min) / (next.min - stage.min)) * 100)) : 100
  const subtext = weekly
    ? week.phase === 'progress'
      ? `💧 목요일까지 ${week.count}/${week.target}${week.count >= week.target ? ' · 금요일에 열려요 🔓' : ''}`
      : week.phase === 'complete' ? `🎉 이번 주 성공 ${week.count}/${week.target}` : `💧 이번 주 ${week.count}/${week.target} · 월요일에 새로 시작`
    : next ? `🌿 다음 단계(${next.label})까지 ${next.min - total}회` : ''
  const isWin = (monday: string) => weekCount(monday, countByDate) >= weekTarget(monday, people, holidaySet)

  return (
    <div className="bg-white border border-[#E8E8E4] rounded-2xl p-5">
      <div className="flex items-center justify-between mb-3">
        <p className="text-[14px] font-semibold text-[#1F1F1D]">🌳 팀 나무</p>
        {plantedAt && (
          <span className="text-[11px] text-[#B0B0AA]">
            {new Date(plantedAt).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })}에 심음
          </span>
        )}
      </div>

      {/* 좁은 칸(노트북 4칸 배치)에서는 물 주기 버튼이 아래 줄로 내려간다 — 옆에 붙여 두면 이름·횟수가 세로로 한 글자씩 쪼개졌다. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="text-[42px] leading-none flex-shrink-0" title={featured.label}>{featured.emoji}</div>
        <div className="flex-1 min-w-[150px]">
          <div className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-[15px] font-semibold text-[#1F1F1D] whitespace-nowrap">{featured.label}</span>
            <span className="text-[11.5px] text-[#9C9C96] whitespace-nowrap">누적 물주기 {total}회</span>
          </div>
          <div className="mt-2 h-2 bg-[#F0EFEC] rounded-full overflow-hidden">
            <div className="h-full rounded-full bg-[#5B54C4]" style={{ width: `${progressPct}%`, transition: 'width .35s' }} />
          </div>
          <p className="text-[10.5px] text-[#B0B0AA] mt-1">{subtext}</p>
        </div>
        <button
          onClick={water}
          disabled={!me || busy || iHaveWatered}
          className={`flex-shrink-0 whitespace-nowrap text-[13px] font-medium rounded-full px-4 py-2.5 transition-colors ${
            iHaveWatered
              ? 'bg-[#EEF1FE] text-[#5B54C4] cursor-default'
              : 'bg-[#5B54C4] text-white hover:bg-[#4A44A8] disabled:opacity-40'
          }`}
        >
          {iHaveWatered ? '오늘 물 줬어요 ✅' : <>물 주기 💧 <span className="opacity-80 text-[11.5px]">🪙+1</span></>}
        </button>
      </div>

      {weekly && today ? (
        <div className="mt-3 pt-3 border-t border-[#E8E8E4]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#9C9C96] whitespace-nowrap">이번 주</span>
            <div className="flex items-center gap-1">
              {[week.event.emoji, ...week.event.items].map((e, i) => (
                <span key={i} className={`text-[15px] leading-none ${week.phase === 'complete' || week.pct >= (i + 1) / 4 ? '' : 'opacity-25 grayscale'}`}>{e}</span>
              ))}
            </div>
          </div>
          <YearCalendar year={Number(week.monday.slice(0, 4))} thisMonday={week.monday} isWin={isWin} />
        </div>
      ) : (
        <div className="mt-3 pt-3 border-t border-[#E8E8E4] flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#9C9C96]">성장 단계</span>
          <StagePath stageIdx={stageIdx} />
        </div>
      )}

      {waterers.length > 0 && (
        <div className="flex items-center gap-1.5 mt-4 pt-3 border-t border-[#E8E8E4] flex-wrap">
          <span className="text-[11px] text-[#9C9C96] mr-0.5">💧 오늘 물 준 사람</span>
          {waterers.map(m => (
            <div key={m.id} className="flex items-center gap-1" title={displayNameFull(m)}>
              <ClickableAvatar member={m} size={20} />
            </div>
          ))}
        </div>
      )}

      {ranking.length > 0 && (
        <div className="mt-4 pt-3 border-t border-[#E8E8E4]">
          <p className="text-[11px] text-[#9C9C96] mb-2">🏆 {currentMonth ? Number(currentMonth.slice(5, 7)) : ''}월 물주기 랭킹</p>
          <div className="space-y-1.5">
            {ranking.slice(0, 5).map(([memberId, count], i) => {
              const m = members.find(mm => mm.id === memberId)
              if (!m) return null
              return (
                <div key={memberId} className="flex items-center justify-between text-[12.5px]">
                  <div className="flex items-center gap-2">
                    <span className="w-4 text-center text-[13px]">{RANK_ICONS[i]}</span>
                    <ClickableAvatar member={m} size={18} />
                    <span className="text-[#4A4A46]">{displayNameFull(m)}</span>
                  </div>
                  <span className="text-[#9C9C96]">💧 {count}회</span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
