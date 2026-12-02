'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { rpcTodayDate } from '@/lib/serverToday'
import { useMembers } from '@/lib/useMembers'
import { isHiredBy } from '@/lib/members'
import { useCurrentMember } from '@/lib/useCurrentMember'
import {
  WEATHER_OPTIONS, LOTTERY_MOOD_OPTIONS, LOTTERY_PRESETS,
  type Weather, type LotteryMood, type LotteryPreset,
} from '@/lib/data'
import { shuffleBagIndex } from '@/lib/shuffleBag'
import { sharedChannel } from '@/lib/realtimeHub'

type MoodEntry = { member_id: string; mood: LotteryMood }
type LotteryVotes = Record<string, LotteryMood>

function getDominantMood(votes: LotteryVotes): LotteryMood {
  const counts: Record<string, number> = {}
  for (const m of Object.values(votes)) counts[m] = (counts[m] ?? 0) + 1
  const entries = Object.entries(counts)
  if (entries.length === 0) return 'neutral'
  return entries.reduce((a, b) => (b[1] > a[1] ? b : a))[0] as LotteryMood
}

// 기분(mood)만으로 후보를 추리고, 그 안에서 셔플백으로 뽑는다 — 예전에는 기분+날씨
// 교집합을 먼저 쓰는 바람에 후보가 2~5개로 줄어들어 며칠 안에 같은 문구가 반복됐다.
// 기분 기준 후보는 보통 20~40개라 셔플백 사이클(=후보 개수일)이 훨씬 길어진다.
function pickResult(votes: LotteryVotes, dateStr: string): LotteryPreset {
  const mood = getDominantMood(votes)
  const byMood = LOTTERY_PRESETS.filter(p => p.moods.includes(mood))
  const pool = byMood.length > 0 ? byMood : LOTTERY_PRESETS
  const idx = shuffleBagIndex(`team-lottery:${mood}`, pool.length, dateStr)
  return pool[idx]
}

export default function TeamLottery() {
  const { members, loaded: membersLoaded } = useMembers()
  const { me } = useCurrentMember()
  const [today, setToday] = useState<string | null>(null)
  const [weather, setWeather] = useState<Weather>('clear')
  const [votes, setVotes] = useState<LotteryVotes>({})
  const [absentIds, setAbsentIds] = useState<string[]>([])
  const todayRef = useRef<string | null>(null)

  useEffect(() => {
    let active = true
    const supabase = createClient()
    ;(async () => {
      const { data: dateData } = await rpcTodayDate()
      const dateStr = dateData as string | null
      if (!dateStr) return
      todayRef.current = dateStr

      const { data: dayData } = await supabase
        .from('day_state')
        .select('weather, lottery_moods, absent_ids')
        .eq('date', dateStr)
        .maybeSingle()

      if (!active) return
      setToday(dateStr)
      if (dayData?.weather) setWeather(dayData.weather as Weather)
      const entries: MoodEntry[] = Array.isArray((dayData as Record<string,unknown> | null)?.lottery_moods)
        ? (dayData as Record<string,unknown>).lottery_moods as MoodEntry[]
        : []
      const voteMap: LotteryVotes = {}
      for (const e of entries) voteMap[e.member_id] = e.mood
      setVotes(voteMap)
      if (Array.isArray((dayData as Record<string,unknown> | null)?.absent_ids)) {
        setAbsentIds((dayData as Record<string,unknown>).absent_ids as string[])
      }
    })()

    const channel = sharedChannel(`team-lottery-${Math.random().toString(36).slice(2)}`) // 공용 실시간 채널(realtimeHub)에 붙는다
      .on('postgres_changes', { event: '*', schema: 'public', table: 'day_state' }, payload => {
        const row = payload.new as Record<string, unknown> | undefined
        if (!row || row.date !== todayRef.current) return
        if (row.weather) setWeather(row.weather as Weather)
        if (Array.isArray(row.lottery_moods)) {
          const voteMap: LotteryVotes = {}
          for (const e of row.lottery_moods as MoodEntry[]) voteMap[e.member_id] = e.mood
          setVotes(voteMap)
        }
        if (Array.isArray(row.absent_ids)) setAbsentIds(row.absent_ids as string[])
      })
      .subscribe()

    return () => { active = false; channel.unsubscribe() }
  }, [])

  async function changeWeather(key: Weather) {
    if (!today) return
    const supabase = createClient()
    await supabase.from('day_state').upsert({ date: today, weather: key, weather_by: me?.id ?? null })
    setWeather(key)
  }

  async function selectMood(mood: LotteryMood) {
    if (!me || !today) return
    const supabase = createClient()

    // 현재 배열을 읽어서 내 항목만 교체/제거
    const { data: row } = await supabase
      .from('day_state')
      .select('lottery_moods')
      .eq('date', today)
      .maybeSingle()

    const existing: MoodEntry[] = Array.isArray((row as Record<string,unknown> | null)?.lottery_moods)
      ? (row as Record<string,unknown>).lottery_moods as MoodEntry[]
      : []
    const filtered = existing.filter(e => e.member_id !== me.id)

    if (votes[me.id] === mood) {
      // 같은 거 다시 누르면 취소
      await supabase.from('day_state').upsert({ date: today, lottery_moods: filtered })
      setVotes(prev => { const n = { ...prev }; delete n[me.id]; return n })
    } else {
      const updated = [...filtered, { member_id: me.id, mood }]
      await supabase.from('day_state').upsert({ date: today, lottery_moods: updated })
      setVotes(prev => ({ ...prev, [me.id]: mood }))
    }
  }

  async function toggleAbsent(memberId: string) {
    if (!today) return
    const supabase = createClient()
    const next = absentIds.includes(memberId)
      ? absentIds.filter(id => id !== memberId)
      : [...absentIds, memberId]
    await supabase.from('day_state').upsert({ date: today, absent_ids: next })
    setAbsentIds(next)
  }

  // 입사일 전인 사람(예정된 신규 입사자)은 팀 운세 대상에서 아예 뺀다 — 참여 인원·분모·명단 모두.
  const teamMembers = useMemo(
    () => (today ? members.filter(m => isHiredBy(m, today)) : members),
    [members, today]
  )
  const activeMembers = useMemo(
    () => teamMembers.filter(m => !absentIds.includes(m.id)),
    [teamMembers, absentIds]
  )
  const participated = useMemo(
    () => activeMembers.filter(m => votes[m.id]),
    [activeMembers, votes]
  )
  const ratio = activeMembers.length > 0 ? participated.length / activeMembers.length : 0
  const isRevealed = ratio >= 1 && activeMembers.length > 0
  const blurPx = isRevealed ? 0 : Math.max(3, Math.round(18 * (1 - ratio)))

  const result = useMemo(
    () => (today ? pickResult(votes, today) : LOTTERY_PRESETS[0]),
    [votes, today]
  )

  const myMood = me ? (votes[me.id] ?? null) : null

  if (!membersLoaded) return null

  // 홈 2행의 한 칸(가로 1/4) — 좁아서 기분·참여자와 팀 운세 결과를 위아래로 쌓는다.
  // 오늘의 운세는 DailyFortuneCard로 따로 뺐다(홈 1행).
  return (
    <div className="bg-white border border-[#E8E8E4] rounded-2xl p-5 h-full flex flex-col">
      <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
        <div className="flex items-center gap-x-2 flex-wrap">
          <span className="text-[14px] font-semibold text-[#1F1F1D]">🎴 오늘의 팀 운세</span>
          <span className="text-[12px] text-[#9C9C96]">
            {isRevealed
              ? '전원 참여 완료 🎉'
              : activeMembers.length < teamMembers.length
                ? `${participated.length}/${activeMembers.length}명 참여해야 공개 (연차 ${teamMembers.length - activeMembers.length}명 제외)`
                : `${participated.length}/${activeMembers.length}명 참여해야 공개`}
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          {WEATHER_OPTIONS.map(w => (
            <button
              key={w.key}
              onClick={() => changeWeather(w.key)}
              title={w.label}
              className={`text-[13px] px-2 py-1 rounded-full transition-colors ${
                weather === w.key ? 'bg-[#5B54C4] text-white' : 'text-[#6B6B66] hover:bg-[#F7F7F5]'
              }`}
            >
              {w.icon}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 flex flex-col gap-4">
        <div className="flex flex-col gap-3">
          <div>
            <p className="text-[11px] text-[#9C9C96] mb-1.5">내 기분 <span className="text-[#E8614D]">*필수</span></p>
            <div className="flex flex-wrap gap-1.5">
              {LOTTERY_MOOD_OPTIONS.map(opt => (
                <button
                  key={opt.key}
                  onClick={() => selectMood(opt.key)}
                  disabled={!me}
                  className={`text-[12px] px-2.5 py-1 rounded-full transition-colors disabled:opacity-40 ${
                    myMood === opt.key
                      ? 'bg-[#5B54C4] text-white'
                      : 'bg-[#F7F7F5] text-[#6B6B66] hover:bg-[#EEEDFE]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            {teamMembers.map(m => {
              const isAbsent = absentIds.includes(m.id)
              const voted = !isAbsent && !!votes[m.id]
              const moodLabel = LOTTERY_MOOD_OPTIONS.find(o => o.key === votes[m.id])?.label
              return (
                <div key={m.id} className="flex items-center gap-1.5 group">
                  <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 transition-colors ${isAbsent ? 'bg-[#E8E8E4]' : voted ? 'bg-[#5B54C4]' : 'bg-[#E8E8E4]'}`} />
                  <span className={`text-[12px] ${isAbsent ? 'text-[#C4C4BC] line-through' : voted ? 'text-[#1F1F1D]' : 'text-[#B0B0AB]'}`}>{m.name}</span>
                  {isAbsent
                    ? <span className="text-[10px] text-[#B45309] bg-[#FEF3C7] rounded px-1">연차</span>
                    : voted && moodLabel && <span className="text-[10px] text-[#9C9C96]">{moodLabel}</span>}
                  <button
                    onClick={() => toggleAbsent(m.id)}
                    className="ml-auto text-[10px] text-[#D0D0CB] hover:text-[#9C9C96] opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    {isAbsent ? '복귀' : '연차'}
                  </button>
                </div>
              )
            })}
          </div>
        </div>

        <div className="flex-1 overflow-hidden rounded-xl bg-gradient-to-br from-[#EEEDFE] to-[#F3F2FF] p-4 min-h-[110px] flex items-center">
          <div
            className="w-full"
            style={{ filter: `blur(${blurPx}px)`, transition: 'filter 1.2s ease', userSelect: 'none' }}
          >
            <div className="flex items-baseline gap-2 mb-3">
              <span className="text-[30px] font-bold text-[#1F1F1D] tracking-widest">{result.phrase}</span>
              <span className="text-[13px] text-[#5B54C4] font-medium">{result.hanja}</span>
            </div>
            <p className="text-[13px] text-[#4B4B46] leading-relaxed">{result.sub}</p>
          </div>
        </div>

      </div>
    </div>
  )
}
