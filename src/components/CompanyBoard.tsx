'use client'

// 홈 "한 판" 카드의 🎲 회사 한 바퀴(이그니스 부동산게임) 탭 — 판 목록 카드 + 고른 판 상세 + 판 창(모달).
// 2026-12-03 메뉴 개편: 남색·아이보리·금 게임판과 같은 디자인, 판 끝 규칙 같은 긴 안내는 기본 화면에서 뺐다(규칙·로직은 그대로).
// 목록 카드는 고르기만, 들어가기는 아래 상세 칸의 버튼 하나.
import { useEffect, useState } from 'react'
import CompanyBoardView, { CompanyBoardModal, CompanyBoardSummary, type BoardPeople } from '@/components/CompanyBoardView'
import { Critter, CritterBadge, critterAt, critterOf } from '@/components/companyBoard/Critter'
import { DieGlyph } from '@/components/companyBoard/BoardArt'
import st from '@/components/companyBoard/board.module.css'
import { useCompanyBoard } from '@/lib/useCompanyBoard'
import { LAP_CHOICES, LAPS, TITLE_MAX, canAct, current, type BoardState } from '@/lib/companyBoard'

// 만든 시각 — 오늘이면 시:분, 아니면 월/일(요일) 시:분
export function madeAt(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  const hm = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
  const today = new Date().toDateString() === d.toDateString()
  return today ? `오늘 ${hm}` : `${d.getMonth() + 1}/${d.getDate()}(${'일월화수목금토'[d.getDay()]}) ${hm}`
}

const Trash = () => (
  <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 6h12M8 6V4.5h4V6M5.5 6l.8 10h7.4l.8-10M8.5 9v4.5M11.5 9v4.5" />
  </svg>
)
const Laurel = ({ flip }: { flip?: boolean }) => (
  <svg viewBox="0 0 16 20" width="11" height="14" aria-hidden="true" style={{ transform: flip ? 'scaleX(-1)' : undefined }}>
    <path d="M12 19C6 16 4 10 6 3" fill="none" stroke="#C5A064" strokeWidth="1.3" strokeLinecap="round" />
    {[[5.2, 6, -40], [4.6, 10, -30], [5.6, 14, -20], [8.6, 17, -5]].map(([x, y, r], k) => <ellipse key={k} cx={x} cy={y} rx="2.6" ry="1.3" fill="#C5A064" transform={`rotate(${r} ${x} ${y})`} />)}
  </svg>
)

// 참가자 얼굴 줄(겹쳐서) — 판 자리 순서 = 캐릭터 순서
function Faces({ s, size = 24, max = 5 }: { s: BoardState; size?: number; max?: number }) {
  const turnId = s.phase === 'over' ? null : current(s)?.id
  const shown = s.players.slice(0, max)
  return (
    <span className="flex shrink-0 items-center" style={{ paddingLeft: size * 0.3 }}>
      {shown.map(p => (
        <span key={p.id} style={{ marginLeft: -size * 0.3, zIndex: p.id === turnId ? 5 : 1, opacity: p.out ? 0.45 : 1 }}>
          <CritterBadge info={critterOf(s.players, p.id)} size={size} ring={p.id === turnId} />
        </span>
      ))}
      {s.players.length > max && <span className="ml-1 text-[11px] font-black text-[#7D8796]">+{s.players.length - max}</span>}
    </span>
  )
}

export default function CompanyBoard({ focusId = null }: { focusId?: number | null }) {
  const g = useCompanyBoard()
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const [delAsk, setDelAsk] = useState<number | null>(null) // 지우기 한 번 더 확인할 판
  const [fullNote, setFullNote] = useState(false) // 판이 가득 찬 상태에서 [+ 새 판]을 눌렀을 때만 안내
  const [showOthers, setShowOthers] = useState(false)
  const delBtn = (id: number) => (delAsk === id ? (
    <span className="flex shrink-0 flex-col items-stretch justify-center gap-1">
      <button type="button" disabled={g.busy} onClick={() => { setDelAsk(null); void g.removeGame(id) }} className="rounded-lg bg-[#9E3B36] px-2 py-1 text-[11.5px] font-black text-white disabled:opacity-50">지우기</button>
      <button type="button" onClick={() => setDelAsk(null)} className="rounded-lg bg-[#E9EDF2] px-2 py-1 text-[11.5px] font-bold text-[#566173]">취소</button>
    </span>
  ) : (
    <button type="button" title="이 판 지우기(만든 사람·팀장)" aria-label="이 판 지우기" onClick={() => setDelAsk(id)} className={`${st.iconBtn} h-8 w-7 shrink-0 self-center`}><Trash /></button>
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
  if (!g.loaded) return <div className="h-[220px] w-full rounded-xl bg-[#EEF1F5]" />
  // 판 이름 = 방제, 없으면(예전 판) "만든 사람의 판"
  const nameOfGame = (x: { title: string | null; host: string | null }) => x.title || (x.host ? `${g.people.nameOf(x.host)}의 판` : '이름 없는 판')
  const goneNote = gone && <p className="text-center text-[12px] font-bold text-[#A7B0BD]">보던 판이 지워졌어요</p>
  const active = g.games.filter(x => !x.ended).length
  const onNew = () => { if (g.canCreate) { setFullNote(false); setPicking(true) } else setFullNote(true) }

  // 머리줄: 진행 중인 게임 N/최대 · [+ 새 판]
  const head = (
    <div className="flex items-center gap-2 px-0.5">
      <span className={`${st.menuHead} flex items-center gap-1 text-[13.5px]`}>
        <Laurel />진행 중인 게임 <span className={st.menuCount}>{active}/{g.maxGames}</span><Laurel flip />
      </span>
      <button type="button" onClick={onNew} disabled={!g.meId || g.busy}
        className={`${st.btnGhost} ml-auto px-3 py-1 text-[12px] ${g.canCreate ? '' : 'opacity-60'}`}>+ 새 판</button>
    </div>
  )
  const full = fullNote && !g.canCreate && (
    <p className="rounded-lg bg-[#EAEFF6] px-3 py-1.5 text-center text-[12px] font-bold text-[#566173]">진행 중인 판이 {g.maxGames}개예요 — 판이 끝나거나 방장·팀장이 지우면 새로 만들 수 있어요</p>
  )

  // 팀장만: 내가 없는 진행 중인 판(지우기용) — 접어 둔다
  const othersBlock = g.isLead && g.others.length > 0 && (
    <div className="flex w-full flex-col gap-1.5">
      <button type="button" onClick={() => setShowOthers(v => !v)} className="self-center text-[11.5px] font-bold text-[#7D8796] hover:text-[#2B3445]">
        다른 사람들 판 {g.others.length}개 {showOthers ? '▲' : '▼'}
      </button>
      {showOthers && g.others.map(x => {
        const turnId = current(x.state)?.id
        return (
          <div key={x.id} className="flex items-stretch gap-1">
            <div className={`${st.gameCard} !py-2`}>
              <Faces s={x.state} size={22} />
              <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-[#566173]">{nameOfGame(x)} · {madeAt(x.createdAt)} · {g.people.nameOf(turnId ?? '')} 차례</span>
            </div>
            {delBtn(x.id)}
          </div>
        )
      })}
    </div>
  )

  const picker = picking && g.meId && (
    <MemberPicker meId={g.meId} ids={g.members.map(m => m.id)} people={g.people} busy={g.busy}
      onCancel={() => setPicking(false)} onStart={(ids, laps, title) => { void g.newGame(ids, laps, title).then(() => setPicking(false)) }} />
  )

  if (!g.state || picking) {
    return (
      <div className={`${st.root} flex flex-col gap-3 py-1`}>
        {picker || (
          <>
            {head}
            {full}
            <div className={`${st.detail} flex flex-col items-center gap-2 px-4 py-6 text-center`}>
              <span className="flex items-end gap-1"><Critter info={critterAt(0)} size={40} /><DieGlyph size={30} /><Critter info={critterAt(1)} size={40} /></span>
              <p className={`${st.title} text-[22px]`}>이그니스 부동산게임</p>
              <p className="text-[12.5px] font-bold text-[#7D8796]">주사위 굴려 땅 사고, 남이 서면 통행료 받기</p>
              <button type="button" disabled={g.busy || !g.meId} onClick={onNew} className={`${st.btn} mt-1 px-8 py-3 text-[17px]`}>새 판 만들기<span aria-hidden className="text-[#D9B878]">›</span></button>
            </div>
            {goneNote}
            {othersBlock}
          </>
        )}
        {g.error && <p className="text-center text-[12px] text-[#9E3B36]">{g.error}</p>}
      </div>
    )
  }
  return (
    <div className={`${st.root} flex flex-col gap-2 pt-0.5`}>
      {head}
      {full}
      {/* 내가 들어가 있는 판 — 누르면 아래 상세가 그 판으로. 내 차례인 판은 왼쪽 남색 줄 + "내 차례" */}
      <div className="flex flex-col gap-1.5">
        {g.games.map(x => {
          const myTurn = !x.ended && !!g.meId && canAct(x.state, g.meId)
          const viewing = x.id === g.gameId
          const turnId = current(x.state)?.id
          const canDel = !x.ended && !!g.meId && (x.host === g.meId || g.isLead)
          return (
            <div key={x.id} className="flex items-stretch gap-1">
              <button type="button" onClick={() => g.pick(x.id)} aria-pressed={viewing}
                className={`${st.gameCard} ${viewing ? st.gameCardOn : ''} ${myTurn ? st.gameCardTurn : ''} ${x.ended ? st.gameCardEnded : ''}`}>
                {/* 좁은 홈 칸에서도 방제가 보이게: 윗줄 방제, 아랫줄 얼굴·만든 시각 */}
                <span className="flex min-w-0 flex-1 flex-col gap-1 leading-tight">
                  <span className="truncate text-[14px] font-black text-[#19243B]">{nameOfGame(x)}</span>
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Faces s={x.state} size={20} max={4} />
                    <span className="truncate text-[11px] font-bold text-[#7D8796]">{madeAt(x.createdAt)}</span>
                  </span>
                </span>
                {x.ended ? <span className={`${st.tag} ${st.tagOver} shrink-0 text-[11px]`}>종료</span>
                  : myTurn ? <span className={`${st.turnPill} shrink-0 px-2.5 py-1 text-[11.5px]`}>내 차례</span>
                  : (
                    <span className="flex max-w-[42%] shrink-0 flex-col items-center gap-0.5">
                      <CritterBadge info={critterOf(x.state.players, turnId ?? '')} size={22} />
                      <span className="max-w-full truncate text-[10.5px] font-bold text-[#566173]">{g.people.nameOf(turnId ?? '')} 차례</span>
                    </span>
                  )}
              </button>
              {canDel && delBtn(x.id)}
            </div>
          )
        })}
      </div>
      {othersBlock}
      {goneNote}
      <CompanyBoardSummary s={g.state} meId={g.meId ?? ''} people={g.people} onOpen={openBoard} />
      {g.error && <p className="text-center text-[12px] text-[#9E3B36]">{g.error}</p>}
      <CompanyBoardModal open={open} onClose={closeBoard} title={g.info ? nameOfGame(g.info) : ''}
        sub={[g.info?.createdAt ? `${madeAt(g.info.createdAt)} 시작` : '', `${g.state.players.length}명`].filter(Boolean).join(' · ')}>
        {/* 다른 판도 내 차례면 알려만 준다(저절로 넘어가지 않음) */}
        {(() => {
          const other = g.games.findIndex(x => x.id !== g.gameId && !x.ended && !!g.meId && canAct(x.state, g.meId))
          return other >= 0 && (
            <div className="mb-3 flex justify-center">
              <button type="button" onClick={() => { g.pick(g.games[other].id); g.hold(g.games[other].id) }} className={`${st.btnGhost} px-3.5 py-1.5 text-[12.5px]`}>「{nameOfGame(g.games[other])}」도 내 차례예요 → 가기</button>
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

// 같이 할 멤버 고르기 — 얼굴을 눌러 켜고 끄기(나는 늘 포함). 캐릭터는 판을 만들 때 섞인 차례 순서(1P·2P…)로 정해진다
function MemberPicker({ meId, ids, people, busy, onCancel, onStart }: { meId: string; ids: string[]; people: BoardPeople; busy: boolean; onCancel: () => void; onStart: (ids: string[], laps: number, title: string) => void }) {
  const [sel, setSel] = useState<Set<string>>(() => new Set(ids))
  const [laps, setLaps] = useState(LAPS)
  const [title, setTitle] = useState('')
  const toggle = (id: string) => setSel(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const chosen = [meId, ...ids.filter(id => id !== meId && sel.has(id))]
  return (
    <div className={`${st.detail} flex w-full flex-col items-center gap-3 px-3 py-4`}>
      <p className={`${st.title} text-[19px]`}>새 판 만들기</p>
      {/* 방제 — 판 목록에서 어떤 판인지 알아보게(비우면 "○○의 판") */}
      <input value={title} onChange={e => setTitle(e.target.value.slice(0, TITLE_MAX))} placeholder={`방 이름 (예: 점심 내기) — 비우면 「${people.nameOf(meId)}의 판」`}
        className={`${st.input} w-full max-w-[320px] px-3 py-2 text-center text-[14px] placeholder:text-[12px] placeholder:font-medium placeholder:text-[#A7B0BD]`} />
      <p className="text-[13px] font-black text-[#566173]">누구랑 할까요? <span className="font-bold text-[#A7B0BD]">{chosen.length}명</span></p>
      <div className="flex flex-wrap justify-center gap-1.5">
        {[meId, ...ids.filter(id => id !== meId)].map(id => {
          const on = chosen.includes(id)
          return (
            <button key={id} type="button" disabled={id === meId} onClick={() => toggle(id)}
              className={`flex w-[64px] flex-col items-center gap-0.5 px-1 py-1.5 transition-opacity ${on ? st.pickOn : st.pickOff}`}>
              <span className={`flex h-9 w-9 items-center justify-center rounded-full text-[12px] font-black ${on ? 'bg-[#19243B] text-[#F4F6FA] shadow-[inset_0_0_0_1.5px_#C5A064]' : 'bg-[#DFE4EA] text-[#7D8796]'}`}>{people.badgeOf(id)}</span>
              <span className="max-w-full truncate text-[11.5px] font-bold text-[#19243B]">{people.nameOf(id)}{id === meId ? ' (나)' : ''}</span>
            </button>
          )
        })}
      </div>
      {/* 판 끝: 정한 바퀴를 먼저 돌거나, 파산 인원(4명 이상 2명 · 3명 이하 1명) */}
      <div className="flex items-center gap-1.5">
        {LAP_CHOICES.map(n => (
          <button key={n} type="button" onClick={() => setLaps(n)} className={`${st.tab} px-3 py-1 text-[13px] ${laps === n ? st.tabOn : 'bg-[#E9EDF2]'}`}>{n}바퀴</button>
        ))}
      </div>
      <p className="text-[11.5px] font-bold text-[#7D8796]">{laps}바퀴 먼저 돌거나 파산 {chosen.length >= 4 ? 2 : 1}명이면 끝 · 차례와 캐릭터는 시작할 때 정해져요</p>
      <div className="flex gap-2">
        <button type="button" disabled={busy || chosen.length < 2} onClick={() => onStart(chosen, laps, title)} className={`${st.btn} px-6 py-2.5 text-[15px]`}>{chosen.length}명으로 시작</button>
        <button type="button" onClick={onCancel} className={`${st.btnGhost} px-4 py-2.5 text-[14px]`}>취소</button>
      </div>
    </div>
  )
}
