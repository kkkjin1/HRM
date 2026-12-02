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

// 탭 작은 그림(인라인 SVG, 이모지 대신) — 고른 탭은 남색 바탕 위 금색, 나머지는 회청색 선
const Ico = ({ t, on }: { t: Tab | 'title'; on: boolean }) => {
  const c = on ? '#D9B878' : '#7D8796'
  if (t === 'tower') return <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke={c} strokeWidth="1.4" strokeLinejoin="round"><path d="M5 14.5h6M6 14.5l1-9h2l1 9M7.2 9.5h1.6M8 5.5V2.5" /></svg>
  if (t === 'roulette') return <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke={c} strokeWidth="1.4"><circle cx="8" cy="8" r="6" /><path d="M8 2v12M2 8h12M3.8 3.8l8.4 8.4M12.2 3.8l-8.4 8.4" strokeWidth=".9" /><circle cx="8" cy="8" r="1.4" fill={c} /></svg>
  return <svg viewBox="0 0 16 16" width={t === 'title' ? 16 : 13} height={t === 'title' ? 16 : 13} aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" rx="3" fill={t === 'title' ? '#F4F6FA' : 'none'} stroke={t === 'title' ? '#C5A064' : c} strokeWidth="1.3" />{[[5, 5], [11, 5], [8, 8], [5, 11], [11, 11]].map(([x, y], k) => <circle key={k} cx={x} cy={y} r="1.15" fill={t === 'title' ? '#19243B' : c} />)}</svg>
}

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
  // 고른 탭만 남색·금색(이그니스 부동산게임과 같은 색), 나머지는 차분한 회청색 글자
  const tabCls = (t: Tab) => `inline-flex items-center gap-1 text-[12px] px-2.5 py-1 rounded-full transition-colors ${tab === t ? 'bg-[#19243B] text-[#F4F6FA] font-bold shadow-[inset_0_0_0_1px_#C5A064]' : 'text-[#7D8796] font-semibold hover:text-[#19243B] hover:bg-[#EEF1F5]'}`

  return (
    // 한 바퀴 탭일 때만 카드 바탕을 게임판과 같은 밝은 회색·옅은 테두리로(다른 탭 화면은 그대로)
    <div className={`rounded-2xl p-5 h-full flex flex-col border ${tab === 'board' ? 'bg-[#F5F7FA] border-[#DCE1E8]' : 'bg-white border-[#E8E8E4]'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 flex-shrink-0">
        <p className="inline-flex items-center gap-1.5 text-[14px] font-bold text-[#19243B]"><Ico t="title" on={false} />한 판</p>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => pick('tower')} className={tabCls('tower')}><Ico t="tower" on={tab === 'tower'} />서류탑</button>
          <button type="button" onClick={() => pick('board')} className={`relative ${tabCls('board')}`}>
            <Ico t="board" on={tab === 'board'} />한 바퀴
            {invites.length > 0 && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-[#EF4444]" />}
          </button>
          <button type="button" onClick={() => pick('roulette')} className={tabCls('roulette')}><Ico t="roulette" on={tab === 'roulette'} />룰렛</button>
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
