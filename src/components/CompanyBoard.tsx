'use client'

// 홈 "한 판" 카드의 🎲 회사 한 바퀴 탭 — 상태 한 줄 + 큰 버튼 하나, 판은 모달에서(2026-11-30, 🎯 한 발 자리).
import { useState } from 'react'
import CompanyBoardView, { CompanyBoardModal, CompanyBoardSummary } from '@/components/CompanyBoardView'
import { useCompanyBoard } from '@/lib/useCompanyBoard'

export default function CompanyBoard() {
  const g = useCompanyBoard()
  const [open, setOpen] = useState(false)
  if (!g.loaded) return <div className="h-[220px] w-full rounded-xl bg-[#F4F4F1]" />
  if (!g.state) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <p className="text-[44px] leading-none">🎲</p>
        <p className="text-[17px] font-black text-[#1C1917]">회사 한 바퀴</p>
        <p className="text-[13px] font-bold text-[#78716C]">주사위 굴려서 땅 사고, 남이 서면 돈 받기</p>
        <button type="button" disabled={g.busy || !g.meId} onClick={() => void g.newGame()} className="rounded-2xl bg-[#F97316] px-8 py-3 text-[17px] font-black text-white shadow-md active:scale-95 disabled:opacity-50">시작하기</button>
        {g.error && <p className="text-[12px] text-red-500">{g.error}</p>}
      </div>
    )
  }
  return (
    <div>
      <CompanyBoardSummary s={g.state} meId={g.meId ?? ''} people={g.people} onOpen={() => setOpen(true)} />
      {g.error && <p className="text-center text-[12px] text-red-500">{g.error}</p>}
      <CompanyBoardModal open={open} onClose={() => setOpen(false)}>
        <CompanyBoardView s={g.state} meId={g.meId ?? ''} people={g.people} onAct={g.onAct} busy={g.busy} onNewGame={g.ended ? () => void g.newGame() : undefined} />
      </CompanyBoardModal>
    </div>
  )
}
