'use client'

// 🎲 회사 한 바퀴 — 판 화면(2026-11-30 전면 개편: "중학생도 바로 할 수 있게" — 설명 문장 대신 큰 버튼·그림·숫자).
// · 홈 카드(CompanyBoardSummary): 지금 상태 한 줄 + 큰 버튼 하나 → 누르면 모달(CompanyBoardModal)에서 판(CompanyBoardView)
// · 판: 가운데에 지금 할 일 하나만(🎲 굴리기 / 사기·안 사기 / 갈 곳 누르기). 말은 한 칸씩 걸어가고, 일어난 일은 큰 그림+한 줄
// · 땅 주인은 칸을 그 사람 색으로 칠한다(글자로 안 씀)
// 규칙·상태는 lib/companyBoard.ts.

import { useEffect, useRef, useState } from 'react'
import { restWhy, INVEST_STEPS, MAX_LEVEL, N_TILES, TILES, TRIP, assetParts, assets, bustCount, bustGoal, canAct, current, feeAt, investRoom, lapGoal, lastPay, monopoly, newFx, payHistory, tierOf, tollOf, tollStats, GROUP_COLORS, type Action, type BoardState, type Fx, type LogLine, type Pay } from '@/lib/companyBoard'

export type BoardPeople = { nameOf: (id: string) => string; colorOf: (id: string) => string; badgeOf: (id: string) => string }

// 칸 번호 → 7×7 격자 자리(열, 행). 출근=오른쪽 아래에서 시계 반대 방향
export function cellOf(i: number): [number, number] {
  if (i === 0) return [6, 6]
  if (i < 6) return [6 - i, 6]
  if (i === 6) return [0, 6]
  if (i < 12) return [0, 12 - i]
  if (i === 12) return [0, 0]
  if (i < 18) return [i - 12, 0]
  if (i === 18) return [6, 0]
  return [6, i - 18]
}

const WHY = { night: '야근', vacation: '연차' } as const
const DIE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅']
const CELL = 84
const ROW_H = 46 // 순위표 한 줄 높이(줄이 자리를 옮기는 애니메이션 기준)
const won = (n: number) => n.toLocaleString('ko-KR')
// 칸 위험도 3단계 — 걸려도 괜찮음 / 아픔 / 망함
const TIER = [
  { bg: '#DCFCE7', ink: '#15803D', label: '😌 약함' },
  { bg: '#FEF3C7', ink: '#B45309', label: '😬 중간' },
  { bg: '#FECACA', ink: '#B91C1C', label: '😱 위험' },
]

// 연출 재생(2026-12-01) — 동작마다 엔진이 남긴 fx(주사위 → 걷기 → 카드 → 카드대로 이동 → 통행료·소식)를
// 모든 화면이 같은 순서로 보여 준다. 실시간으로 여러 동작이 몰려오면 차례로 이어서. 처음 열 땐 다시 보여 주지 않는다.
type RestFx = Extract<Fx, { k: 'rest' }>
type Show = { dice?: [number, number]; card?: { id: string; emoji: string; text: string }; pay?: Pay; say?: string; rest?: RestFx & { by: string | null } }
const posOf = (st: BoardState) => Object.fromEntries(st.players.map(p => [p.id, p.pos])) as Record<string, number>
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
// 연출 서명 — 키 순서와 무관하게(2026-12-02). 서버(jsonb)는 저장하며 객체 키 순서를 바꾼다 → 예전엔 내 미리보기와 서버 값이 "다른 동작"으로 보여
// 방금 본 연출을 처음부터 한 번 더 틀었다(사용자 신고 "야근 가면 똑같은 플레이 한 번 더")
const stable = (v: unknown): unknown => (Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable((v as Record<string, unknown>)[k])])) : v)
export const sigOf = (f?: { ev: Fx[] } | null) => (f ? JSON.stringify(stable(f.ev)) : '')
function useFxPlayer(s: BoardState, meId: string) {
  const [shown, setShown] = useState<Record<string, number>>(() => posOf(s))
  const [show, setShow] = useState<Show>({})
  const [playing, setPlaying] = useState(false)
  const latest = useRef(s)
  const seen = useRef(s.fx?.seq ?? 0)
  // 마지막으로 본 연출의 내용 — 같은 번호인데 내용이 다르면(내 미리보기와 다른 동작이 확정됨) 그 번호부터 다시 보여 준다(Codex R3-3)
  const seenSig = useRef(sigOf(s.fx))
  const queue = useRef<{ by: string | null; ev: Fx[] }[]>([])
  const running = useRef(false)
  const shownRef = useRef(shown)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const setPos = (id: string, to: number) => { shownRef.current = { ...shownRef.current, [id]: to }; setShown(shownRef.current) }
  const run = async () => {
    running.current = true
    setPlaying(true)
    while (queue.current.length) {
      const { by, ev } = queue.current.shift()!
      for (const e of ev) {
        if (!alive.current) return
        if (e.k === 'dice') { setShow({ dice: e.d }); await wait(800) }
        else if (e.k === 'move') {
          setShow({})
          if (e.how === 'jump') { setPos(e.id, e.to); await wait(450) }
          else {
            let cur = shownRef.current[e.id] ?? e.to
            for (let n = 0; cur !== e.to && n < N_TILES; n++) {
              cur = (cur + (e.how === 'back' ? N_TILES - 1 : 1)) % N_TILES
              setPos(e.id, cur)
              await wait(e.how === 'back' ? 230 : 150)
            }
            await wait(300)
          }
        }
        else if (e.k === 'card') { setShow({ card: e }); await wait(2600) }
        else if (e.k === 'pay') { setShow({ pay: e.pay }); await wait(2600) }
        else if (e.k === 'rest') { setShow({ rest: { ...e, by } }); await wait(2800) }
        else { setShow({ say: e.text }); await wait(1700) }
      }
    }
    if (!alive.current) return
    setShow({})
    shownRef.current = posOf(latest.current) // 끝나면 실제 자리로 맞춘다
    setShown(shownRef.current)
    running.current = false
    setPlaying(false)
  }

  useEffect(() => {
    latest.current = s
    const seq = s.fx?.seq ?? 0
    const list = s.fxLog?.length ? s.fxLog : s.fx ? [s.fx] : []
    const atSeen = list.find(f => f.seq === seen.current)
    const from = atSeen && sigOf(atSeen) !== seenSig.current ? seen.current - 1 : seen.current
    if (seq > from && s.fx) {
      // 놓친 동작까지 차례로(2026-12-02) — 모바일이 백그라운드에서 돌아와 한꺼번에 받아도 상대 움직임이 다 보이게.
      // 빠진 동작 없이 이어지고(첫 seq = 본 seq + 1) 4개 이하일 때만 다시 보여 주고, 아니면 연출 없이 바로 지금 자리로(Codex R2-4 — 중간부터 보여 주면 말이 엉뚱한 칸에서 걷는다)
      const all = newFx(s, from)
      const fresh = all.length && all[0].seq === from + 1 && all.length <= 4 ? all : []
      seen.current = seq
      seenSig.current = sigOf(s.fx)
      let added = false
      for (const f of fresh) {
        // 내가 누른 동작의 글 소식(구입·투자 등)은 내 화면에선 건너뛴다 — 1.7초 기다리지 않고 바로 다음 선택(사고 → 투자)
        // 주사위·걷기·카드·통행료 연출은 그대로, 다른 사람 화면에는 소식도 그대로 보인다
        const ev = f.by === meId ? f.ev.filter(e => e.k !== 'say') : f.ev
        if (ev.length) { queue.current.push({ by: f.by, ev }); added = true }
      }
      if (added) {
        if (!running.current) void run()
        return
      }
    }
    if (seq >= seen.current) { seen.current = seq; seenSig.current = sigOf(s.fx) }
    // 새 연출이 없는데 자리가 다르면(연출 없는 이전 판·충돌 뒤 다시 받음) 바로 맞춘다
    if (!running.current && s.players.some(p => shownRef.current[p.id] !== p.pos)) {
      shownRef.current = posOf(s)
      setShown(shownRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run은 ref만 쓴다
  }, [s])
  return { shown, show, playing }
}

export type BoardLive = { gameId: number | null; presence: Record<string, { gid: number | null }>; rollingBy: string | null; onRollStart?: () => void }

export default function CompanyBoardView({ s, meId, people, onAct, onNewGame, busy, live }: {
  s: BoardState
  meId: string
  people: BoardPeople
  onAct: (a: Action) => void
  onNewGame?: () => void
  busy?: boolean
  live?: BoardLive
}) {
  const { shown, show, playing } = useFxPlayer(s, meId)
  const recent = lastPay(s)
  // 저장 중에도 다음 선택을 바로 누를 수 있다(저장은 useCompanyBoard 가 차례대로 보냄)
  const myTurn = canAct(s, meId)
  const cur = current(s)
  const me = s.players.find(p => p.id === meId)
  // 굴릴 때 주사위 흔들기
  const [rolling, setRolling] = useState(false)
  const roll = () => {
    live?.onRollStart?.()
    setRolling(true)
    setTimeout(() => { setRolling(false); onAct({ kind: 'roll', d1: 1 + Math.floor(Math.random() * 6), d2: 1 + Math.floor(Math.random() * 6) }) }, 550)
  }
  const [rollFace, setRollFace] = useState<[number, number]>([1, 1])
  const remoteRolling = !rolling && !playing && !!live?.rollingBy && live.rollingBy === cur.id && live.rollingBy !== meId
  useEffect(() => {
    if (!rolling && !remoteRolling) return
    const t = setInterval(() => setRollFace([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]), 70)
    return () => clearInterval(t)
  }, [rolling, remoteRolling])

  // 화면 폭에 맞게 판 줄이기(모달 안)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => { if (el.clientWidth) setScale(Math.min(1, el.clientWidth / (CELL * 7))) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // 좁은 화면(휴대폰): 판을 줄이면 가운데 버튼·카드 글씨가 너무 작아진다 → 할 일·안내는 판 위 칸(stage)에 원래 크기로
  const narrow = scale < 0.75
  // 상대 상태 — 판 창을 보고 있는지(생중계 presence)
  const seen = (id: string) => (live?.presence[id] ? (live.presence[id].gid === live.gameId ? 'here' : 'on') : 'off')
  // 2명 판 등에서 상대가 쉬어 내가 한 번 더 하는 중
  const extra = myTurn && s.phase === 'roll' && s.fx?.by === meId ? s.fx.ev.filter((e): e is RestFx => e.k === 'rest' && e.when === 'skip' && e.next === meId) : []

  // ── 가운데: 지금 할 일 하나 ──
  // 순위 = 총자산 많은 순(같으면 원래 순서), 파산은 맨 아래
  const rankOrder = [...s.players].sort((a, b) => Number(a.out) - Number(b.out) || assets(s, b.id) - assets(s, a.id)).map(p => p.id)
  const here = me ? TILES[me.pos] : null
  const mine = me ? s.owners[me.pos] : undefined
  let center: React.ReactNode
  if (s.phase === 'over') {
    center = (
      <div className="flex flex-col items-center gap-3">
        <p className="text-[56px] leading-none">🏆</p>
        <p className="text-[24px] font-black text-[#1C1917]">{s.winner ? people.nameOf(s.winner) : '-'} 우승!</p>
        {s.winner && <AssetLine s={s} id={s.winner} />}
        {onNewGame && <BigBtn color="#1C1917" onClick={onNewGame}>새 판 하기</BigBtn>}
      </div>
    )
  } else if (rolling || playing || remoteRolling) {
    const shake = rolling || remoteRolling
    const f = shake ? rollFace : show.dice ?? s.dice ?? [1, 1]
    center = (
      <div className="flex flex-col items-center gap-2">
        <p className={`text-[84px] leading-none ${shake ? 'animate-bounce' : ''}`}>{DIE[f[0]]}{DIE[f[1]]}</p>
        {remoteRolling && <p className="text-[16px] font-black text-[#44403C]">{people.nameOf(cur.id)} 굴리는 중…</p>}
      </div>
    )
  } else if (myTurn && s.phase === 'roll') {
    center = (
      <div className="flex flex-col items-center gap-3">
        {extra.length > 0 ? (
          <p className="rounded-2xl bg-[#EFF6FF] px-3 py-1.5 text-center text-[14px] font-black text-[#1E3A8A]">😴 {extra.map(e => people.nameOf(e.id)).join('·')} {extra[0].why ? `${WHY[extra[0].why]}으로 ` : ''}쉬는 중<br />→ 내가 한 번 더!</p>
        ) : s.dice && <p className="text-[40px] leading-none opacity-30">{DIE[s.dice[0]]}{DIE[s.dice[1]]}</p>}
        <BigBtn color="#F97316" onClick={roll} big>{extra.length ? '🎲 한 번 더' : '🎲 굴리기'}</BigBtn>
      </div>
    )
  } else if (myTurn && s.phase === 'buy' && here?.price && mine?.id === meId) {
    // 내 땅: 투자 — 넣은 돈 × 2만큼 통행료가 오른다
    const mono = monopoly(s, here.group!, meId)
    const fee = tollOf(here.price, mine.lv, mono, mine.inv ?? 0)
    const room = investRoom(here.price, mine)
    center = (
      <div className="flex flex-col items-center gap-2">
        <div className="flex w-[230px] flex-col items-center rounded-2xl border-4 bg-white px-3 pb-3 pt-0 shadow-lg" style={{ borderColor: GROUP_COLORS[here.group!] }}>
          <div className="mb-2 h-3 w-[calc(100%+1.5rem)] rounded-t-xl" style={{ background: GROUP_COLORS[here.group!] }} />
          <p className="text-[40px] leading-none">{here.emoji}</p>
          <p className="mt-1 text-[18px] font-black text-[#1C1917]">{here.name} 💰투자</p>
          <p className="mt-1 text-[14px] font-bold text-[#57534E]">지금 통행료 <b className="text-[#16A34A]">{won(fee)}</b></p>
        </div>
        <div className="flex flex-wrap justify-center gap-1.5">
          {INVEST_STEPS.map(a => {
            const ok = a <= me!.cash && a <= room
            return (
              <button key={a} type="button" disabled={!ok} onClick={() => onAct({ kind: 'invest', amount: a })}
                className="flex flex-col items-center rounded-2xl bg-[#16A34A] px-3 py-1.5 font-black text-white shadow-md active:scale-95 disabled:opacity-30">
                <span className="text-[15px]">+{a}</span>
                <span className="text-[11px] opacity-90">→ {won(fee + a * 2)}</span>
              </button>
            )
          })}
          <BigBtn color="#A8A29E" onClick={() => onAct({ kind: 'pass' })}>그만</BigBtn>
        </div>
      </div>
    )
  } else if (myTurn && s.phase === 'buy' && here?.price) {
    center = (
      <div className="flex flex-col items-center gap-2">
        <div className="flex w-[200px] flex-col items-center rounded-2xl border-4 bg-white px-3 pb-3 pt-0 shadow-lg" style={{ borderColor: GROUP_COLORS[here.group!] }}>
          <div className="mb-2 h-3 w-[calc(100%+1.5rem)] rounded-t-xl" style={{ background: GROUP_COLORS[here.group!] }} />
          <p className="text-[48px] leading-none">{here.emoji}</p>
          <p className="mt-1 text-[20px] font-black text-[#1C1917]">{here.name}</p>
          <p className="mt-1 text-[14px] font-bold text-[#57534E]">남이 서면 <b className="text-[#16A34A]">{tollOf(here.price, 0, false)}</b> 받아요</p>
        </div>
        <div className="flex gap-2">
          <BigBtn color="#16A34A" onClick={() => onAct({ kind: 'buy' })}>사기 💰{won(here.price)}</BigBtn>
          <BigBtn color="#A8A29E" onClick={() => onAct({ kind: 'pass' })}>안 사기</BigBtn>
        </div>
      </div>
    )
  } else if (myTurn && s.phase === 'trip') {
    center = (
      <div className="flex flex-col items-center gap-3">
        <p className="text-[56px] leading-none">✈️</p>
        <p className="text-[22px] font-black text-[#0369A1]">갈 곳을 누르세요</p>
        <BigBtn color="#A8A29E" onClick={() => onAct({ kind: 'pass' })}>안 갈래요</BigBtn>
      </div>
    )
  } else {
    // 남의 차례: 무엇을 하는 중인지 + 판을 보고 있는지(생중계)
    const ct = TILES[cur.pos]
    const doing = s.phase === 'buy' ? (s.owners[cur.pos]?.id === cur.id ? `🤔 ${ct.emoji} ${ct.name} 투자 고민 중` : `🤔 ${ct.emoji} ${ct.name} 살지 고민 중`)
      : s.phase === 'trip' ? '✈️ 출장 갈 곳 고르는 중' : '🎲 굴릴 차례'
    const where = seen(cur.id)
    center = (
      <div className="flex flex-col items-center gap-2">
        {s.dice && s.phase === 'roll' && <p className="text-[40px] leading-none opacity-30">{DIE[s.dice[0]]}{DIE[s.dice[1]]}</p>}
        <Avatar id={cur.id} people={people} size={56} />
        <p className="text-[20px] font-black text-[#44403C]">{busy ? '저장 중…' : `${people.nameOf(cur.id)} 차례`}</p>
        {!busy && <p className="text-[15px] font-bold text-[#57534E]">{doing}</p>}
        {live && !busy && (
          <p className={`rounded-full px-3 py-1 text-[12.5px] font-bold ${where === 'here' ? 'bg-[#DCFCE7] text-[#15803D]' : where === 'on' ? 'bg-[#F5F5F4] text-[#57534E]' : 'bg-[#F5F5F4] text-[#A8A29E]'}`}>
            {where === 'here' ? '👀 지금 이 판을 보고 있어요' : where === 'on' ? '🟢 접속 중 · 판 창은 닫혀 있어요' : '💤 아직 안 들어왔어요'}
          </p>
        )}
        {me && me.skip > 0 && !me.out ? <p className="text-[13px] font-bold text-[#1D4ED8]">😴 나는 다음 차례 한 번 쉬어요{restWhy(me) ? `(${WHY[restWhy(me)!]})` : ''}</p> : null}
      </div>
    )
  }

  const bigDice = (() => { const f = rolling || remoteRolling ? rollFace : show.dice ?? s.dice; return f ? DIE[f[0]] + DIE[f[1]] : '🎲' })()
  const stage = (
    <>
        {center}
        {show.card && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-2xl bg-white">
            <div className="flex w-[220px] flex-col items-center gap-2 rounded-2xl border-4 border-[#38BDF8] bg-[#F0F9FF] px-4 py-5 shadow-lg">
              <p className="text-[13px] font-black text-[#0369A1]">🎁 {people.nameOf(show.card.id)}의 깜짝 카드</p>
              <p className="text-[52px] leading-none">{show.card.emoji}</p>
              <p className="text-center text-[17px] font-black text-[#1C1917]">{show.card.text}</p>
            </div>
          </div>
        )}
        {show.pay && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-2xl bg-white">
            <PayCard line={{ t: 0, text: '', pay: show.pay }} people={people} big />
          </div>
        )}
        {show.rest && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-2xl bg-white">
            <RestCard e={show.rest} meId={meId} people={people} />
          </div>
        )}
        {show.say && (
          <div className="pointer-events-none absolute inset-x-6 bottom-5 flex items-center justify-center">
            <p className="rounded-2xl bg-[#1C1917] px-4 py-2.5 text-center text-[16px] font-bold text-white shadow-xl">{show.say}</p>
          </div>
        )}
    </>
  )

  const board = (
    <div className="relative" style={{ width: CELL * 7, height: CELL * 7 }}>
      {TILES.map((t, i) => {
        const [cx, cy] = cellOf(i)
        const o = s.owners[i]
        const corner = i % 6 === 0
        const pickable = myTurn && s.phase === 'trip' && i !== TRIP && !playing
        const thinking = !myTurn && !playing && s.phase === 'buy' && i === cur.pos // 상대가 지금 살지·투자할지 고르는 칸
        const ownerColor = o ? people.colorOf(o.id) : null
        const fee = t.price && o ? feeAt(s, i) : null
        const tier = t.price ? TIER[tierOf(t.price, fee ?? 0)] : null
        return (
          <button key={i} type="button" disabled={!pickable} onClick={() => pickable && onAct({ kind: 'trip', to: i })}
            className={`absolute flex flex-col items-center justify-center border border-white ${pickable || thinking ? 'animate-pulse' : ''} ${pickable ? 'cursor-pointer hover:brightness-95' : 'cursor-default'}`}
            style={{ left: cx * CELL, top: cy * CELL, width: CELL, height: CELL, borderRadius: 10, background: tier ? tier.bg : corner ? '#E7E5E4' : t.kind === 'card' ? '#E0F2FE' : '#F5F5F4', boxShadow: pickable ? 'inset 0 0 0 3px #0EA5E9' : thinking ? 'inset 0 0 0 4px #F97316' : ownerColor ? `inset 0 0 0 4px ${ownerColor}` : undefined }}>
            {t.group !== undefined && <span className="absolute inset-x-1.5 top-1 h-1.5 rounded-full" style={{ background: GROUP_COLORS[t.group] }} />}
            <span style={{ fontSize: corner ? 34 : 28, lineHeight: 1 }}>{t.emoji}</span>
            <span className="mt-1 text-[11px] font-bold text-[#44403C]">{t.kind === 'place' ? t.name : t.name}</span>
            {t.price && !o && <span className="text-[10.5px] font-bold" style={{ color: tier!.ink }}>💰{t.price}</span>}
            {fee !== null && <span className="text-[11.5px] font-black" style={{ color: tier!.ink }}>💸{fee}{o!.lv > 0 ? ' ' + '★'.repeat(o!.lv) : ''}{(o!.inv ?? 0) > 0 ? ' 📈' : ''}</span>}
            {o && <span className="absolute -right-2 -top-2 z-[5] flex h-[26px] min-w-[26px] items-center justify-center rounded-full border-2 border-white px-0.5 text-[10px] font-black leading-none text-white shadow-md" style={{ background: ownerColor! }} title={`${people.nameOf(o.id)}의 땅`}>{people.badgeOf(o.id)}</span>}
          </button>
        )
      })}
      {/* 말 — 칸 안에서 여럿이면 조금씩 비켜 서기 */}
      {s.players.filter(p => !p.out).map((p, k) => {
        const pos = shown[p.id] ?? p.pos
        const [cx, cy] = cellOf(pos)
        const same = s.players.filter(q => !q.out && (shown[q.id] ?? q.pos) === pos)
        const idx = same.findIndex(q => q.id === p.id)
        const off = (idx - (same.length - 1) / 2) * 15
        return (
          <div key={p.id} className="pointer-events-none absolute transition-all duration-100" style={{ left: cx * CELL + CELL / 2 - 15 + off, top: cy * CELL + 6, zIndex: p.id === meId ? 30 : 10 + k }}>
            {/* 내 말 표시 — 말 위에 통통 튀는 화살표(말과 같이 움직임) */}
            {p.id === meId && (
              <span className="absolute -top-[19px] left-1/2 -translate-x-1/2 animate-bounce whitespace-nowrap rounded-full bg-[#EA580C] px-1.5 text-[10px] font-black leading-[15px] text-white shadow">▼나</span>
            )}
            <Avatar id={p.id} people={people} size={30} ring={p.id === cur.id && s.phase !== 'over'} />
            {p.skip > 0 && <span className="absolute -bottom-1 -right-2 rounded-full bg-[#EFF6FF] px-0.5 text-[12px] leading-none shadow" title="다음 차례 쉼">😴</span>}
          </div>
        )
      })}
      {/* 가운데 — 좁은 화면이면 할 일은 판 위 칸(stage)으로 빼고 여기엔 주사위만 */}
      <div className="absolute flex items-center justify-center rounded-2xl bg-white" style={{ left: CELL, top: CELL, width: CELL * 5, height: CELL * 5 }}>
        {narrow ? <p className="text-[110px] leading-none opacity-80">{bigDice}</p> : stage}
      </div>
    </div>
  )

  // 사람들: 자산(현금 + 장소 + 투자) 많은 순 실시간 — 순위가 바뀌면 줄이 미끄러지듯 자리를 옮긴다.
  // 휴대폰 폭(약 300px)에서도 한 줄에 들어가게: 이름 아래 작은 줄에 땅·바퀴·쉼·면제권, 오른쪽은 돈만
  const ranks = (
    <div className="relative w-full max-w-[588px] overflow-hidden rounded-2xl border border-[#E7E5E4] bg-white" style={{ height: s.players.length * ROW_H }}>
      {s.players.map(p => {
        const i = rankOrder.indexOf(p.id)
        const lands = Object.values(s.owners).filter(o => o.id === p.id).length
        const turnNow = p.id === cur.id && s.phase !== 'over'
        const delta = show.pay ? (show.pay.from === p.id ? -show.pay.amount : show.pay.to === p.id ? show.pay.amount : 0) : 0
        const where = live ? seen(p.id) : null
        return (
          <div key={p.id} className={`absolute inset-x-0 flex items-center gap-1.5 border-b border-[#F5F5F4] px-2 transition-[top] duration-500 ease-out sm:gap-2 sm:px-3 ${p.out ? 'opacity-35' : ''}`}
            style={{ top: i * ROW_H, height: ROW_H, background: turnNow ? '#FFEDD5' : p.id === meId ? '#FFFBF5' : '#FFFFFF' }}>
            <span className="w-4 shrink-0 text-center text-[13px] font-black text-[#A8A29E]">{i + 1}</span>
            <span className="relative shrink-0">
              <Avatar id={p.id} people={people} size={26} ring={turnNow} />
              {where && where !== 'off' && <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${where === 'here' ? 'bg-[#22C55E]' : 'bg-[#A8A29E]'}`} title={where === 'here' ? '이 판 보는 중' : '접속 중'} />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="truncate text-[14px] font-bold text-[#1C1917]">{people.nameOf(p.id)}{p.id === meId ? ' (나)' : ''}{turnNow ? ' 🎲' : ''}</span>
              <span className="flex items-center gap-1.5 truncate text-[11px] font-bold text-[#78716C]">
                <span>🏠{lands}</span><span>🏁{p.laps}/{lapGoal(s)}</span>
                {p.skip > 0 && <span className="rounded bg-[#EFF6FF] px-1 text-[#1D4ED8]">😴 쉼</span>}
                {p.pass > 0 && <span>🎫{p.pass}</span>}
              </span>
            </span>
            {delta !== 0 && <span className={`absolute right-[92px] animate-bounce text-[13px] font-black ${delta > 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>{delta > 0 ? '+' : '−'}{won(Math.abs(delta))}</span>}
            {p.out ? <span className="w-[80px] shrink-0 text-right text-[15px] font-black text-[#16A34A]">파산</span> : (() => {
              const a = assetParts(s, p.id)
              return (
                <span className="flex w-[80px] shrink-0 flex-col items-end leading-tight" title={`자산 ${won(a.total)} = 현금 ${won(a.cash)} + 장소 ${won(a.land)} + 투자 ${won(a.inv)}`}>
                  <span className="text-[15px] font-black text-[#16A34A]">💰{won(a.cash)}</span>
                  <span className="text-[11px] font-bold text-[#57534E]">총 {won(a.total)}</span>
                </span>
              )
            })()}
          </div>
        )
      })}
    </div>
  )
  const boardBox = (
    <div ref={wrapRef} className="w-full" style={{ maxWidth: CELL * 7 }}>
      <div style={{ width: CELL * 7 * scale, height: CELL * 7 * scale }}>
        <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>{board}</div>
      </div>
    </div>
  )
  const legend = (
    <div className="flex flex-wrap justify-center gap-1.5">
      {TIER.map(t => <span key={t.label} className="rounded-full px-2.5 py-0.5 text-[12px] font-bold" style={{ background: t.bg, color: t.ink }}>{t.label}</span>)}
    </div>
  )

  return (
    <div className="flex flex-col items-center gap-3">
      {s.phase !== 'over' && <EndRule s={s} />}
      {/* 휴대폰: 할 일·안내(원래 크기) → 판 → 사람들. 순서는 CSS order 로만 바꾼다 — JSX 자리를 바꾸면 판 상자가 새로 생겨 크기 감지(ResizeObserver)가 끊긴다 */}
      {narrow && <div className="relative order-1 flex min-h-[250px] w-full items-center justify-center rounded-2xl border border-[#E7E5E4] bg-white px-2 py-3">{stage}</div>}
      <div className={`contents ${narrow ? '[&>*]:order-3' : ''}`}>
        {ranks}
        {recent?.pay && <PayCard line={recent} people={people} />}
        <TollHistory s={s} people={people} meId={meId} />
        {legend}
      </div>
      <div className={`flex w-full justify-center ${narrow ? 'order-2' : ''}`}>{boardBox}</div>
    </div>
  )
}

// 야근·연차 큰 안내 — 걸림(land): 다음 차례 쉼 / 건너뜀(skip): 이번 차례 쉬고 누가 대신(2명 판이면 방금 한 사람이 한 번 더)
function RestCard({ e, meId, people }: { e: RestFx & { by: string | null }; meId: string; people: BoardPeople }) {
  const night = e.why !== 'vacation' // 이유 모름(예전 판)은 파랑 기본 색
  const who = e.id === meId ? '나' : people.nameOf(e.id)
  const again = e.when === 'skip' && !!e.next && e.next === e.by
  const nextName = e.next ? (e.next === meId ? '내' : `${people.nameOf(e.next)}`) : ''
  return (
    <div className={`flex w-[250px] flex-col items-center gap-2 rounded-2xl border-4 px-4 py-5 shadow-lg ${night ? 'border-[#2563EB] bg-[#EFF6FF]' : 'border-[#14B8A6] bg-[#F0FDFA]'}`}>
      <p className="text-[56px] leading-none">{e.when === 'land' ? (night ? '🌙' : '🏖') : '😴'}</p>
      {e.when === 'land' ? (
        <>
          <p className={`text-[24px] font-black ${night ? 'text-[#1E3A8A]' : 'text-[#0F766E]'}`}>{night ? '야근 당첨!' : '연차 당첨!'}</p>
          <span className="flex items-center gap-1.5"><Avatar id={e.id} people={people} size={28} /><b className="text-[16px] text-[#1C1917]">{who}</b></span>
          <p className="text-center text-[15px] font-bold text-[#44403C]">다음 차례 한 번 쉬어요</p>
          {!night && <p className="rounded-full bg-white px-3 py-1 text-[13px] font-black text-[#0F766E]">🎫 통행료 면제권 +1</p>}
        </>
      ) : (
        <>
          <span className="flex items-center gap-1.5"><Avatar id={e.id} people={people} size={28} /><b className="text-[16px] text-[#1C1917]">{who}</b></span>
          <p className={`text-center text-[18px] font-black ${night ? 'text-[#1E3A8A]' : 'text-[#0F766E]'}`}>{e.why ? `${WHY[e.why]}이라 ` : ''}이번 차례 쉬어요</p>
          {e.next && <p className="rounded-full bg-[#F97316] px-3 py-1 text-center text-[15px] font-black text-white">{again ? `→ ${nextName === '내' ? '내가' : nextName + '님이'} 한 번 더!` : `→ ${nextName} 차례`}</p>}
        </>
      )}
    </div>
  )
}

// 통행료: [낸 사람] → 💰얼마 → [받은 사람]
function PayCard({ line, people, big }: { line: LogLine; people: BoardPeople; big?: boolean }) {
  const p = line.pay!
  const t = TILES[p.tile]
  const av = big ? 52 : 26
  return (
    <div className={`flex items-center justify-center ${big ? 'flex-col gap-3' : 'max-w-full flex-wrap gap-x-2 gap-y-0.5 rounded-2xl bg-[#FEF2F2] px-3 py-1.5'}`}>
      {big && <p className="text-[18px] font-black text-[#B91C1C]">{t.emoji} {t.name} 통행료!</p>}
      <div className={`flex items-center ${big ? 'gap-4' : 'gap-2'}`}>
        <span className="flex flex-col items-center gap-1"><Avatar id={p.from} people={people} size={av} />{big && <b className="text-[15px] text-[#1C1917]">{people.nameOf(p.from)}</b>}</span>
        {!big && <b className="text-[13px] text-[#1C1917]">{people.nameOf(p.from)}</b>}
        <span className={`font-black text-[#DC2626] ${big ? 'text-[30px]' : 'text-[14px]'}`}>→ 💰{won(p.amount)} →</span>
        {!big && <b className="text-[13px] text-[#1C1917]">{people.nameOf(p.to)}</b>}
        <span className="flex flex-col items-center gap-1"><Avatar id={p.to} people={people} size={av} />{big && <b className="text-[15px] text-[#1C1917]">{people.nameOf(p.to)}</b>}</span>
      </div>
      {!big && <span className="text-[12px] font-bold text-[#78716C]">{t.emoji} {t.name}</span>}
    </div>
  )
}

// 통행료 기록 — 누가 누구한테 걸렸는지. 접어 두고 "💸 통행료 기록 N건"을 누르면 펼침
function TollHistory({ s, people, meId }: { s: BoardState; people: BoardPeople; meId: string }) {
  const [open, setOpen] = useState(false)
  const list = payHistory(s)
  if (!list.length) return null
  const { by, pairs } = tollStats(s)
  const recent = [...list].reverse().slice(0, 30)
  const mine = by[meId]
  return (
    <div className="w-full max-w-[588px] rounded-2xl border border-[#E7E5E4] bg-white">
      <button type="button" onClick={() => setOpen(o => !o)} className="flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2 text-left">
        <span className="text-[14px] font-black text-[#1C1917]">💸 통행료 기록 {list.length}건</span>
        {mine && <span className="text-[12px] font-bold text-[#78716C]">나: 냄 <b className="text-[#DC2626]">{won(mine.paid)}</b> · 받음 <b className="text-[#16A34A]">{won(mine.got)}</b></span>}
        <span className="ml-auto text-[12px] text-[#A8A29E]">{open ? '접기 ▲' : '펼치기 ▼'}</span>
      </button>
      {open && (
        <div className="border-t border-[#F5F5F4] px-3 pb-3 pt-2">
          <p className="mb-1 text-[12px] font-black text-[#78716C]">누가 누구한테 (합계)</p>
          <div className="mb-3 flex flex-col gap-1">
            {pairs.map(x => (
              <div key={x.from + x.to} className="flex items-center gap-1.5 text-[13px]">
                <Avatar id={x.from} people={people} size={22} />
                <b className="text-[#1C1917]">{people.nameOf(x.from)}</b>
                <span className="text-[#A8A29E]">→</span>
                <Avatar id={x.to} people={people} size={22} />
                <b className="text-[#1C1917]">{people.nameOf(x.to)}</b>
                <span className="ml-auto font-black text-[#DC2626]">💰{won(x.amount)}</span>
                <span className="w-[34px] text-right text-[12px] font-bold text-[#78716C]">{x.n}번</span>
              </div>
            ))}
          </div>
          <p className="mb-1 text-[12px] font-black text-[#78716C]">최근 순서</p>
          <div className="flex flex-col gap-0.5">
            {recent.map((p, i) => (
              <div key={i} className="flex items-center gap-1.5 text-[12.5px] text-[#44403C]">
                <span className="w-[30px] text-[11px] text-[#A8A29E]">{p.t ? new Date(p.t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric' }).replace(/\s/g, '') : ''}</span>
                <b>{people.nameOf(p.from)}</b><span className="text-[#A8A29E]">→</span><b>{people.nameOf(p.to)}</b>
                <span className="text-[#78716C]">{TILES[p.tile]?.emoji} {TILES[p.tile]?.name}</span>
                <span className="ml-auto font-black text-[#DC2626]">💰{won(p.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function BigBtn({ color, onClick, children, big }: { color: string; onClick: () => void; children: React.ReactNode; big?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`rounded-2xl font-black text-white shadow-md transition-transform active:scale-95 ${big ? 'px-10 py-5 text-[30px]' : 'px-5 py-2.5 text-[17px]'}`} style={{ background: color }}>
      {children}
    </button>
  )
}

// 판 끝 조건 — 먼저 닿는 쪽에서 끝(🏁 바퀴 · 💥 파산 인원)
// 우승자 자산 한 줄 — 현금 + 장소 + 투자
function AssetLine({ s, id }: { s: BoardState; id: string }) {
  const a = assetParts(s, id)
  return <p className="text-[13px] font-bold text-[#57534E]">자산 <b className="text-[#1C1917]">{won(a.total)}</b> = 💰{won(a.cash)} + 🏠{won(a.land)} + 📈{won(a.inv)}</p>
}
function EndRule({ s }: { s: BoardState }) {
  const top = Math.max(0, ...s.players.filter(p => !p.out).map(p => p.laps))
  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5 text-[12.5px] font-bold">
      <span className="text-[#78716C]">판 끝</span>
      <span className="rounded-full bg-[#F5F5F4] px-2.5 py-0.5 text-[#1C1917]">🏁 {lapGoal(s)}바퀴 먼저 <b className="text-[#EA580C]">{top}/{lapGoal(s)}</b></span>
      <span className="text-[#A8A29E]">또는</span>
      <span className="rounded-full bg-[#F5F5F4] px-2.5 py-0.5 text-[#1C1917]">💥 파산 {bustGoal(s)}명 <b className="text-[#DC2626]">{bustCount(s)}/{bustGoal(s)}</b></span>
      <span className="w-full text-center text-[#78716C]">→ 자산(현금 + 장소 + 투자) 1등 우승</span>
    </div>
  )
}

function Avatar({ id, people, size, ring }: { id: string; people: BoardPeople; size: number; ring?: boolean }) {
  return (
    <span className="flex items-center justify-center rounded-full border-2 border-white font-black text-white shadow"
      style={{ width: size, height: size, fontSize: size * 0.38, background: people.colorOf(id), outline: ring ? '3px solid #F97316' : undefined }}>
      {people.badgeOf(id)}
    </span>
  )
}

// 홈 카드: 지금 상태 한 줄 + 큰 버튼 하나
export function CompanyBoardSummary({ s, meId, people, onOpen }: { s: BoardState; meId: string; people: BoardPeople; onOpen: () => void }) {
  const me = s.players.find(p => p.id === meId)
  const myTurn = canAct(s, meId)
  const cur = current(s)
  const rank = [...s.players].filter(p => !p.out).sort((a, b) => assets(s, b.id) - assets(s, a.id)).findIndex(p => p.id === meId) + 1
  return (
    <div className="flex flex-col items-center gap-3 py-4 text-center">
      {s.phase === 'over' ? (
        <>
          <p className="text-[44px] leading-none">🏆</p>
          <p className="text-[17px] font-black text-[#1C1917]">{s.winner ? people.nameOf(s.winner) : '-'} 우승!</p>
          {s.winner && <AssetLine s={s} id={s.winner} />}
        </>
      ) : myTurn ? (
        <>
          <p className="animate-bounce text-[44px] leading-none">🎲</p>
          <p className="text-[18px] font-black text-[#EA580C]">내 차례예요!</p>
        </>
      ) : (
        <>
          <Avatar id={cur.id} people={people} size={48} />
          <p className="text-[16px] font-black text-[#44403C]">{people.nameOf(cur.id)} 차례</p>
        </>
      )}
      {me && !me.out && me.skip > 0 && s.phase !== 'over' && <p className="rounded-full bg-[#EFF6FF] px-3 py-1 text-[13px] font-black text-[#1D4ED8]">{restWhy(me) === 'vacation' ? '🏖 연차 — ' : restWhy(me) === 'night' ? '🌙 야근 — ' : '😴 '}내 다음 차례는 한 번 쉬어요</p>}
      {me && !me.out && s.phase !== 'over' && <p className="text-[14px] font-bold text-[#57534E]">내 자산 <b className="text-[#1C1917]">{won(assets(s, me.id))}</b> (💰{won(me.cash)}) · {rank}등 · {me.laps}/{lapGoal(s)}바퀴</p>}
      {s.phase !== 'over' && <EndRule s={s} />}
      {/* 방금 일어난 일 한 줄 — 판 창을 안 열어도 상대 움직임이 보이게(2026-12-02) */}
      {s.phase !== 'over' && s.log.length > 1 && <p key={s.log.length} className="max-w-full truncate rounded-full bg-[#F5F5F4] px-3 py-1 text-[12.5px] font-bold text-[#57534E]">{s.log[s.log.length - 1].text}</p>}
      <button type="button" onClick={onOpen} className={`rounded-2xl px-8 py-3 text-[17px] font-black text-white shadow-md active:scale-95 ${myTurn ? 'bg-[#F97316]' : 'bg-[#44403C]'}`}>
        {s.phase === 'over' ? '결과 보기' : myTurn ? '🎲 굴리러 가기' : '판 보기'}
      </button>
    </div>
  )
}

// 판 모달 — Esc·바깥 클릭·✕로 닫기
export function CompanyBoardModal({ open, onClose, children, title, sub }: { open: boolean; onClose: () => void; children: React.ReactNode; title?: string; sub?: string }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return (
    // 휴대폰: 화면 전체(여백·둥근 모서리 없이), 넓은 화면: 가운데 창
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 sm:p-3" onMouseDown={onClose}>
      <div className="relative h-full w-full max-w-[640px] overflow-y-auto overflow-x-hidden overscroll-contain bg-[#FAFAF9] px-3 pb-6 pt-3 shadow-2xl sm:h-auto sm:max-h-full sm:rounded-3xl sm:p-4" onMouseDown={e => e.stopPropagation()}>
        <button type="button" onClick={onClose} className="absolute right-2 top-2 z-20 h-9 w-9 rounded-full bg-white text-[18px] text-[#57534E] shadow hover:bg-[#F5F5F4] sm:right-3 sm:top-3">✕</button>
        <div className="mb-2 px-10 text-center">
          <p className="truncate text-[17px] font-black text-[#1C1917]">🎲 {title || '회사 한 바퀴'}</p>
          {sub && <p className="truncate text-[12px] font-bold text-[#78716C]">{sub}</p>}
        </div>
        {children}
      </div>
    </div>
  )
}

export { MAX_LEVEL }
