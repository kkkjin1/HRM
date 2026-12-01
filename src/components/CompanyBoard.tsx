'use client'

// 홈 "한 판" 카드의 🎲 회사 한 바퀴 탭 — 상태 한 줄 + 큰 버튼 하나, 판은 모달에서(2026-11-30, 🎯 한 발 자리).
// v2: 멤버를 골라 판을 여러 개 — 내가 참가한 판이 둘 이상이면 위에 판 칩, [+ 새 판]은 멤버 고르기.
import { useState } from 'react'
import CompanyBoardView, { CompanyBoardModal, CompanyBoardSummary, type BoardPeople } from '@/components/CompanyBoardView'
import { useCompanyBoard } from '@/lib/useCompanyBoard'
import { LAP_CHOICES, LAPS, canAct } from '@/lib/companyBoard'

export default function CompanyBoard() {
  const g = useCompanyBoard()
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  // 모달을 연 동안엔 그 판에 고정, 닫으면 다시 "내 차례인 판 먼저"
  const openBoard = () => { g.pick(g.gameId); setOpen(true) }
  const closeBoard = () => { setOpen(false); g.pick(null) }
  if (!g.loaded) return <div className="h-[220px] w-full rounded-xl bg-[#F4F4F1]" />

  const picker = picking && g.meId && (
    <MemberPicker meId={g.meId} ids={g.members.map(m => m.id)} people={g.people} busy={g.busy}
      onCancel={() => setPicking(false)} onStart={(ids, laps) => { void g.newGame(ids, laps).then(() => setPicking(false)) }} />
  )

  if (!g.state || picking) {
    return (
      <div className="flex flex-col items-center gap-3 py-5 text-center">
        {picker || (
          <>
            <p className="text-[44px] leading-none">🎲</p>
            <p className="text-[17px] font-black text-[#1C1917]">회사 한 바퀴</p>
            <p className="text-[13px] font-bold text-[#78716C]">주사위 굴려서 땅 사고, 남이 서면 돈 받기</p>
            <button type="button" disabled={g.busy || !g.meId || !g.canCreate} onClick={() => setPicking(true)} className="rounded-2xl bg-[#F97316] px-8 py-3 text-[17px] font-black text-white shadow-md active:scale-95 disabled:opacity-50">시작하기</button>
          </>
        )}
        {g.error && <p className="text-[12px] text-red-500">{g.error}</p>}
      </div>
    )
  }
  return (
    <div>
      {/* 판 칩: 내가 참가한 판이 둘 이상일 때 + 새 판 */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
        {g.games.length > 1 && g.games.map((x, i) => {
          const myTurn = !x.ended && !!g.meId && canAct(x.state, g.meId)
          return (
            <button key={x.id} type="button" onClick={() => g.pick(x.id)}
              className={`rounded-full px-3 py-1 text-[12px] font-bold ${x.id === g.gameId ? 'bg-[#1C1917] text-white' : 'bg-[#F5F5F4] text-[#57534E]'}`}>
              {x.ended ? '🏆' : myTurn ? '🎲' : ''} 판 {g.games.length - i} · {x.state.players.length}명
            </button>
          )
        })}
        {g.canCreate && <button type="button" onClick={() => setPicking(true)} className="rounded-full border border-dashed border-[#D6D3D1] px-3 py-1 text-[12px] font-bold text-[#78716C] hover:bg-[#F5F5F4]">+ 새 판</button>}
      </div>
      <CompanyBoardSummary s={g.state} meId={g.meId ?? ''} people={g.people} onOpen={openBoard} />
      {g.error && <p className="text-center text-[12px] text-red-500">{g.error}</p>}
      <CompanyBoardModal open={open} onClose={closeBoard} title={g.games.length > 1 ? `판 ${g.games.length - g.games.findIndex(x => x.id === g.gameId)} · ${g.state.players.length}명` : undefined}>
        {/* 다른 판도 내 차례면 알려만 준다(저절로 넘어가지 않음) */}
        {(() => {
          const other = g.games.findIndex(x => x.id !== g.gameId && !x.ended && !!g.meId && canAct(x.state, g.meId))
          return other >= 0 && (
            <div className="mb-2 flex justify-center">
              <button type="button" onClick={() => g.pick(g.games[other].id)} className="rounded-full bg-[#FFEDD5] px-3 py-1 text-[12px] font-bold text-[#C2410C] hover:bg-[#FED7AA]">🎲 판 {g.games.length - other}도 내 차례예요 → 가기</button>
            </div>
          )
        })()}
        <CompanyBoardView key={g.gameId} s={g.state} meId={g.meId ?? ''} people={g.people} onAct={g.onAct} busy={g.busy}
          onNewGame={g.ended && g.canCreate ? () => { setOpen(false); setPicking(true) } : undefined} />
      </CompanyBoardModal>
    </div>
  )
}

// 같이 할 멤버 고르기 — 얼굴을 눌러 켜고 끄기(나는 늘 포함)
function MemberPicker({ meId, ids, people, busy, onCancel, onStart }: { meId: string; ids: string[]; people: BoardPeople; busy: boolean; onCancel: () => void; onStart: (ids: string[], laps: number) => void }) {
  const [sel, setSel] = useState<Set<string>>(() => new Set(ids))
  const [laps, setLaps] = useState(LAPS)
  const toggle = (id: string) => setSel(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const chosen = [meId, ...ids.filter(id => id !== meId && sel.has(id))]
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <p className="text-[16px] font-black text-[#1C1917]">누구랑 할까요?</p>
      <div className="flex flex-wrap justify-center gap-2">
        {[meId, ...ids.filter(id => id !== meId)].map(id => {
          const on = id === meId || sel.has(id)
          return (
            <button key={id} type="button" disabled={id === meId} onClick={() => toggle(id)}
              className={`flex flex-col items-center gap-1 rounded-2xl border-2 px-2 py-1.5 transition-opacity ${on ? 'border-[#F97316] bg-[#FFF7ED]' : 'border-transparent opacity-40'}`}>
              <span className="flex h-10 w-10 items-center justify-center rounded-full text-[14px] font-black text-white" style={{ background: people.colorOf(id) }}>{people.badgeOf(id)}</span>
              <span className="text-[12px] font-bold text-[#1C1917]">{people.nameOf(id)}{id === meId ? ' (나)' : ''}</span>
            </button>
          )
        })}
      </div>
      {/* 판 끝: 정한 바퀴를 먼저 돌거나, 파산 인원(4명 이상 2명 · 3명 이하 1명) */}
      <div className="flex items-center gap-1.5">
        {LAP_CHOICES.map(n => (
          <button key={n} type="button" onClick={() => setLaps(n)}
            className={`rounded-full px-3 py-1 text-[13px] font-black ${laps === n ? 'bg-[#1C1917] text-white' : 'bg-[#F5F5F4] text-[#57534E]'}`}>🏁 {n}바퀴</button>
        ))}
      </div>
      <p className="text-[12.5px] font-bold text-[#78716C]">{laps}바퀴 먼저 돌거나 · 💥 파산 {chosen.length >= 4 ? 2 : 1}명이면 끝</p>
      <div className="flex gap-2">
        <button type="button" disabled={busy || chosen.length < 2} onClick={() => onStart(chosen, laps)} className="rounded-2xl bg-[#F97316] px-6 py-2.5 text-[15px] font-black text-white shadow-md active:scale-95 disabled:opacity-40">🎲 {chosen.length}명으로 시작</button>
        <button type="button" onClick={onCancel} className="rounded-2xl bg-[#F5F5F4] px-4 py-2.5 text-[14px] font-bold text-[#57534E]">취소</button>
      </div>
    </div>
  )
}
