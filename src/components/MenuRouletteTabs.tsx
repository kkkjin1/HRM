'use client'

// 홈 2행의 한 칸 "한 판" — 🗼 서류탑(PaperTower)·🎲 회사 한 바퀴(CompanyBoard)·🎡 룰렛을 카드 하나에 탭으로 넣는다.
// (🎯 오늘의 한 발(DailyShot)은 쓰는 사람이 줄어 2026-11-30 화면에서 뺐다. 파일·daily_shots 표는 그대로.)
// (예전 "식사" 칸의 오늘의 메뉴(LunchLadder)는 거의 안 써서 2026-11-09 화면에서 뺐다. 파일·DB는 그대로.)
// 예전엔 위아래 2단으로 쌓아 이 칸 때문에 2행 전체가 길어졌다(노트북에서 특히) — 한 번에 하나만 보이게 한다.
// 두 컴포넌트는 탭을 바꿔도 상태(사다리 진행·룰렛 결과)가 유지되도록 숨기기만 한다.
// 안쪽 두 컴포넌트의 자체 카드 테두리·여백은 지워 바깥 카드 하나로 보이게 한다.

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
// 서류탑(물리 엔진 포함)은 따로 받는다 — 홈 다른 칸이 먼저 뜨게
const PaperTower = dynamic(() => import('@/components/PaperTower'), { ssr: false, loading: () => <div className="w-full rounded-xl bg-[#F4F4F1]" style={{ aspectRatio: '480/400' }} /> })
const CompanyBoard = dynamic(() => import('@/components/CompanyBoard'), { ssr: false, loading: () => <div className="w-full rounded-xl bg-[#F4F4F1]" style={{ aspectRatio: '1/1' }} /> })
import Roulette from '@/components/Roulette'
import { useBoardInvites } from '@/lib/useBoardInvites'
import { useMembers } from '@/lib/useMembers'
import { displayName } from '@/lib/members'

// 안쪽 컴포넌트의 루트 카드(bg-white border rounded-2xl p-5)를 바깥 카드에 녹인다.
const UNWRAP = '[&>div]:border-0 [&>div]:bg-transparent [&>div]:rounded-none [&>div]:p-0'
const TAB_KEY = 'hrm_meal_tab'

type Tab = 'tower' | 'board' | 'roulette'

export default function MenuRouletteTabs() {
  const [tab, setTab] = useState<Tab>('tower')
  // 마지막에 보던 탭 — 서버 렌더와 어긋나지 않게 마운트 뒤에 읽는다.
  useEffect(() => {
    try {
      const v = window.localStorage.getItem(TAB_KEY)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저 저장값은 마운트 뒤에만 읽을 수 있다
      if (v === 'roulette' || v === 'board') setTab(v)
      else if (v === 'shot') setTab('board') // 예전 한 발 탭을 보던 사람은 한 바퀴로
    } catch {}
  }, [])
  function pick(t: Tab) {
    setTab(t)
    try { window.localStorage.setItem(TAB_KEY, t) } catch {}
  }
  // 🎲 남이 연 회사 한 바퀴 판 알림 — 어느 탭을 보고 있어도 카드 위 띠 + 탭에 빨간 점
  const { invites, dismiss } = useBoardInvites()
  const { members } = useMembers()
  const [focusGame, setFocusGame] = useState<number | null>(null)
  const invite = invites[0]
  const joinInvite = (id: number) => { setFocusGame(id); pick('board'); dismiss(id) }
  // 한 바퀴 탭을 보고 있으면 판 목록이 보이니 알림은 확인한 것으로
  useEffect(() => { if (tab === 'board' && invites.length) dismiss() }, [tab, invites.length, dismiss])
  const tabCls = (t: Tab) => `text-[12px] px-2.5 py-1 rounded-full transition-colors ${tab === t ? 'bg-[#EEF1FE] text-[#5B54C4] font-semibold' : 'text-[#9C9C96] hover:text-[#5B54C4]'}`

  return (
    <div className="bg-white border border-[#E8E8E4] rounded-2xl p-5 h-full flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 flex-shrink-0">
        <p className="text-[14px] font-semibold text-[#1F1F1D]">🎲 한 판</p>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => pick('tower')} className={tabCls('tower')}>🗼 서류탑</button>
          <button type="button" onClick={() => pick('board')} className={`relative ${tabCls('board')}`}>
            🎲 한 바퀴
            {invites.length > 0 && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-[#EF4444]" />}
          </button>
          <button type="button" onClick={() => pick('roulette')} className={tabCls('roulette')}>🎡 룰렛</button>
        </div>
      </div>
      {invite && tab !== 'board' && (
        <div className="mb-3 flex flex-shrink-0 items-center gap-2 rounded-xl bg-[#FFEDD5] px-3 py-2">
          <span className="animate-bounce text-[18px] leading-none">🎲</span>
          <p className="min-w-0 flex-1 text-[13px] font-bold text-[#7C2D12]">
            {displayName(members.find(m => m.id === invite.host)) || '누군가'}님이 {invite.title ? `「${invite.title}」` : '회사 한 바퀴'} 판을 열었어요! <span className="font-semibold text-[#C2410C]">· {invite.count}명{invites.length > 1 ? ` · 외 ${invites.length - 1}판` : ''}</span>
          </p>
          <button type="button" onClick={() => joinInvite(invite.id)} className="flex-shrink-0 rounded-lg bg-[#F97316] px-3 py-1.5 text-[12.5px] font-extrabold text-white hover:bg-[#EA580C]">들어가기</button>
          <button type="button" onClick={() => dismiss(invite.id)} aria-label="알림 닫기" className="flex-shrink-0 px-1 text-[14px] text-[#C2410C] hover:text-[#7C2D12]">✕</button>
        </div>
      )}
      <section className={tab === 'tower' ? '' : 'hidden'}>
        <PaperTower />
      </section>
      {/* 🎲 회사 한 바퀴 — 탭을 처음 열 때 받는다 */}
      {tab === 'board' && <section><CompanyBoard focusId={focusGame} /></section>}
      {/* 메뉴 투표가 룰렛으로 스크롤할 때 찾는 앵커 */}
      <section id="fun-roulette" className={tab === 'roulette' ? '' : 'hidden'}>
        <div className={UNWRAP}><Roulette /></div>
      </section>
    </div>
  )
}
