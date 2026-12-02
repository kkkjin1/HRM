'use client'

// 홈 "한 판" 카드의 🎲 회사 한 바퀴 탭 — 상태 한 줄 + 큰 버튼 하나, 판은 모달에서(2026-11-30, 🎯 한 발 자리).
// v2: 멤버를 골라 판을 여러 개 — 내가 참가한 판이 둘 이상이면 위에 판 칩, [+ 새 판]은 멤버 고르기.
import { useEffect, useState } from 'react'
import CompanyBoardView, { CompanyBoardModal, CompanyBoardSummary, type BoardPeople } from '@/components/CompanyBoardView'
import { useCompanyBoard } from '@/lib/useCompanyBoard'
import { LAP_CHOICES, LAPS, TITLE_MAX, canAct, current } from '@/lib/companyBoard'

// 만든 시각 — 오늘이면 시:분, 아니면 월/일(요일) 시:분
export function madeAt(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  const hm = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
  const today = new Date().toDateString() === d.toDateString()
  return today ? `오늘 ${hm}` : `${d.getMonth() + 1}/${d.getDate()}(${'일월화수목금토'[d.getDay()]}) ${hm}`
}

export default function CompanyBoard({ focusId = null }: { focusId?: number | null }) {
  const g = useCompanyBoard()
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const [delAsk, setDelAsk] = useState<number | null>(null) // 지우기 한 번 더 확인할 판
  const delBtn = (id: number) => (delAsk === id ? (
    <span className="flex shrink-0 items-center gap-1">
      <button type="button" disabled={g.busy} onClick={() => { setDelAsk(null); void g.removeGame(id) }} className="rounded-lg bg-[#DC2626] px-2 py-1 text-[11.5px] font-black text-white disabled:opacity-50">지우기</button>
      <button type="button" onClick={() => setDelAsk(null)} className="rounded-lg bg-[#F5F5F4] px-2 py-1 text-[11.5px] font-bold text-[#57534E]">취소</button>
    </span>
  ) : (
    <button type="button" title="이 판 지우기(만든 사람·팀장)" onClick={() => setDelAsk(id)} className="shrink-0 rounded-lg px-1.5 py-1 text-[14px] text-[#A8A29E] hover:bg-[#FEE2E2] hover:text-[#DC2626]">🗑</button>
  ))
  // 초대 알림의 [들어가기] — 그 판을 골라 바로 판 창을 연다(판 목록이 아직 안 왔으면 온 뒤에)
  const [focused, setFocused] = useState<number | null>(null)
  const focusReady = focusId != null && focusId !== focused && g.games.some(x => x.id === focusId)
  useEffect(() => {
    if (!focusReady || focusId == null) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 판 목록을 받은 뒤 한 번만 고른다
    setFocused(focusId); g.pick(focusId); g.hold(focusId); setOpen(true)
  }, [focusReady, focusId, g])
  // 모달을 연 동안엔 그 판에 고정, 닫으면 다시 "내 차례인 판 먼저"
  // 판 창으로 보는 판은 끝나도 창을 닫을 때까지 결과를 보여 준다(hold)
  const openBoard = () => { g.pick(g.gameId); g.hold(g.gameId); setOpen(true) }
  const closeBoard = () => { setOpen(false); g.pick(null); g.hold(null) }
  // 보던 판이 지워지면(방장·팀장) 다른 판으로 슬쩍 바뀌지 않게 창을 닫고 알린다
  const [gone, setGone] = useState(false)
  const viewingGone = open && g.loaded && (g.pickedGone || g.gameId == null)
  useEffect(() => {
    if (!viewingGone) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 보던 판이 사라진 걸 안 뒤 한 번 닫는다
    setOpen(false); setGone(true); g.pick(null); g.hold(null)
  }, [viewingGone, g])
  // 판 창을 열어 둔 판을 생중계로 알린다(상대 화면에 "👀 보는 중")
  const viewId = open ? g.gameId : null
  const { setViewing } = g
  useEffect(() => { setViewing(viewId); return () => setViewing(null) }, [viewId, setViewing])
  if (!g.loaded) return <div className="h-[220px] w-full rounded-xl bg-[#F4F4F1]" />
  // 판 이름 = 방제, 없으면(예전 판) "만든 사람의 판"
  const nameOfGame = (x: { title: string | null; host: string | null }) => x.title || (x.host ? `${g.people.nameOf(x.host)}의 판` : '이름 없는 판')
  const goneNote = gone && <p className="text-center text-[12px] font-bold text-[#A8A29E]">보던 판이 지워졌어요</p>

  // 팀장만: 내가 없는 진행 중인 판(지우기용)
  const othersBlock = g.isLead && g.others.length > 0 && (
    <div className="flex w-full flex-col gap-1.5">
      <p className="pt-1 text-center text-[11.5px] font-bold text-[#A8A29E]">다른 사람들 판 {g.others.length}개</p>
      {g.others.map(x => {
        const turnId = current(x.state)?.id
        return (
          <div key={x.id} className="flex items-center gap-1">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-[#FAFAF9] px-2.5 py-1.5">
              <span className="flex min-w-0 flex-1 -space-x-1.5 overflow-hidden">
                {x.state.players.map(p => (
                  <span key={p.id} title={g.people.nameOf(p.id)} className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-white text-[9px] font-black text-white ${p.id === turnId ? 'ring-2 ring-[#F97316]' : ''}`}
                    style={{ background: g.people.colorOf(p.id) }}>{g.people.badgeOf(p.id)}</span>
                ))}
              </span>
              <span className="min-w-0 shrink truncate text-[12px] font-bold text-[#57534E]">{nameOfGame(x)} · {madeAt(x.createdAt)} · {g.people.nameOf(turnId ?? '')} 차례</span>
            </div>
            {delBtn(x.id)}
          </div>
        )
      })}
    </div>
  )
  const fullNote = <p className="text-center text-[11.5px] font-bold text-[#A8A29E]">진행 중인 판은 {g.maxGames}개까지 — 판이 끝나거나 방장·팀장이 🗑 지우면 새 판</p>

  const picker = picking && g.meId && (
    <MemberPicker meId={g.meId} ids={g.members.map(m => m.id)} people={g.people} busy={g.busy}
      onCancel={() => setPicking(false)} onStart={(ids, laps, title) => { void g.newGame(ids, laps, title).then(() => setPicking(false)) }} />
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
            {!g.canCreate && fullNote}
            {goneNote}
            {othersBlock}
          </>
        )}
        {g.error && <p className="text-[12px] text-red-500">{g.error}</p>}
      </div>
    )
  }
  return (
    <div>
      {/* 내가 들어가 있는 판(2026-12-01): 한 개여도 늘 보인다 — 판마다 같이 하는 얼굴·누구 차례인지, 내 차례인 판은 주황으로 크게.
          누르면 아래 카드가 그 판으로 바뀌고 "▶ 보는 중" 표시 */}
      <div className="flex flex-col gap-1.5 px-1 pt-1">
        <p className="text-center text-[12px] font-bold text-[#78716C]">내가 들어가 있는 판 {g.games.filter(x => !x.ended).length}개{g.games.some(x => !x.ended && !!g.meId && canAct(x.state, g.meId)) ? ' · 🎲 내 차례인 판이 있어요' : ''}</p>
        {g.games.map(x => {
          const myTurn = !x.ended && !!g.meId && canAct(x.state, g.meId)
          const viewing = x.id === g.gameId
          const turnId = current(x.state)?.id
          const canDel = !x.ended && !!g.meId && (x.host === g.meId || g.isLead)
          return (
            <div key={x.id} className="flex items-center gap-1">
            <button type="button" onClick={() => g.pick(x.id)}
              className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl border-2 px-2.5 py-1.5 text-left transition-colors ${viewing ? 'border-[#1C1917]' : 'border-transparent'} ${myTurn ? 'bg-[#FFEDD5] hover:bg-[#FED7AA]' : x.ended ? 'bg-[#F5F5F4] opacity-70' : 'bg-[#FAFAF9] hover:bg-[#F5F5F4]'}`}>
              {/* 방제 + 만든 시각 / 아래 줄에 같이 하는 얼굴 */}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex min-w-0 items-baseline gap-1.5">
                  <span className="truncate text-[13.5px] font-black text-[#1C1917]">{nameOfGame(x)}</span>
                  <span className="shrink-0 text-[11px] font-bold text-[#A8A29E]">{madeAt(x.createdAt)}</span>
                </span>
                <span className="flex min-w-0 -space-x-1 overflow-hidden">
                  {x.state.players.map(p => (
                    <span key={p.id} title={g.people.nameOf(p.id)} className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-white text-[8px] font-black text-white ${p.id === turnId && !x.ended ? 'ring-2 ring-[#F97316]' : ''}`}
                      style={{ background: g.people.colorOf(p.id) }}>{g.people.badgeOf(p.id)}</span>
                  ))}
                </span>
              </span>
              <span className={`max-w-[42%] shrink-0 truncate rounded-full px-2 py-0.5 text-[12px] font-black ${myTurn ? 'bg-[#F97316] text-white' : 'text-[#57534E]'}`}>
                {x.ended ? '🏆 끝' : myTurn ? '🎲 내 차례!' : `${g.people.nameOf(turnId ?? '')} 차례`}
              </span>
            </button>
            {/* 방장·팀장: 진행 중인 판 지우기(한 번 더 눌러 확인) */}
            {canDel && delBtn(x.id)}
            </div>
          )
        })}
        {othersBlock}
        {goneNote}
        {g.canCreate
          ? <button type="button" onClick={() => setPicking(true)} className="self-center rounded-full border border-dashed border-[#D6D3D1] px-3 py-1 text-[12px] font-bold text-[#78716C] hover:bg-[#F5F5F4]">+ 새 판 만들기</button>
          : fullNote}
      </div>
      <CompanyBoardSummary s={g.state} meId={g.meId ?? ''} people={g.people} onOpen={openBoard} />
      {g.error && <p className="text-center text-[12px] text-red-500">{g.error}</p>}
      <CompanyBoardModal open={open} onClose={closeBoard} title={g.info ? nameOfGame(g.info) : ''}
        sub={[g.info?.createdAt ? `${madeAt(g.info.createdAt)} 시작` : '', g.state.players.map(p => g.people.nameOf(p.id)).join(' · ')].filter(Boolean).join(' · ')}>
        {/* 다른 판도 내 차례면 알려만 준다(저절로 넘어가지 않음) */}
        {(() => {
          const other = g.games.findIndex(x => x.id !== g.gameId && !x.ended && !!g.meId && canAct(x.state, g.meId))
          return other >= 0 && (
            <div className="mb-2 flex justify-center">
              <button type="button" onClick={() => { g.pick(g.games[other].id); g.hold(g.games[other].id) }} className="rounded-full bg-[#FFEDD5] px-3 py-1 text-[12px] font-bold text-[#C2410C] hover:bg-[#FED7AA]">🎲 「{nameOfGame(g.games[other])}」도 내 차례예요 → 가기</button>
            </div>
          )
        })()}
        <CompanyBoardView key={g.gameId} s={g.state} meId={g.meId ?? ''} people={g.people} onAct={g.onAct} busy={g.busy}
          live={{ gameId: g.gameId, presence: g.presence, rollingBy: g.rollingBy, onRollStart: g.startRoll }}
          onNewGame={g.ended && g.canCreate ? () => { closeBoard(); setPicking(true) } : undefined} />
      </CompanyBoardModal>
    </div>
  )
}

// 같이 할 멤버 고르기 — 얼굴을 눌러 켜고 끄기(나는 늘 포함)
function MemberPicker({ meId, ids, people, busy, onCancel, onStart }: { meId: string; ids: string[]; people: BoardPeople; busy: boolean; onCancel: () => void; onStart: (ids: string[], laps: number, title: string) => void }) {
  const [sel, setSel] = useState<Set<string>>(() => new Set(ids))
  const [laps, setLaps] = useState(LAPS)
  const [title, setTitle] = useState('')
  const toggle = (id: string) => setSel(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const chosen = [meId, ...ids.filter(id => id !== meId && sel.has(id))]
  return (
    <div className="flex w-full flex-col items-center gap-3">
      {/* 방제 — 판 목록에서 어떤 판인지 알아보게(비우면 "○○의 판") */}
      <input value={title} onChange={e => setTitle(e.target.value.slice(0, TITLE_MAX))} placeholder={`방 이름 (예: 점심 내기) — 비우면 「${people.nameOf(meId)}의 판」`}
        className="w-full max-w-[320px] rounded-xl border-2 border-[#E7E5E4] bg-white px-3 py-2 text-center text-[14px] font-bold text-[#1C1917] outline-none placeholder:text-[12px] placeholder:font-medium focus:border-[#F97316]" />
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
        <button type="button" disabled={busy || chosen.length < 2} onClick={() => onStart(chosen, laps, title)} className="rounded-2xl bg-[#F97316] px-6 py-2.5 text-[15px] font-black text-white shadow-md active:scale-95 disabled:opacity-40">🎲 {chosen.length}명으로 시작</button>
        <button type="button" onClick={onCancel} className="rounded-2xl bg-[#F5F5F4] px-4 py-2.5 text-[14px] font-bold text-[#57534E]">취소</button>
      </div>
    </div>
  )
}
