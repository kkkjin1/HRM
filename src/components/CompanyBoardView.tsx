'use client'

// 🎲 회사 한 바퀴 — 판 화면(2026-11-30 전면 개편: "중학생도 바로 할 수 있게" — 설명 문장 대신 큰 버튼·그림·숫자).
// · 홈 카드(CompanyBoardSummary): 지금 상태 한 줄 + 큰 버튼 하나 → 누르면 모달(CompanyBoardModal)에서 판(CompanyBoardView)
// · 판: 가운데에 지금 할 일 하나만(🎲 굴리기 / 사기·안 사기 / 갈 곳 누르기). 말은 한 칸씩 걸어가고, 일어난 일은 큰 그림+한 줄
// · 땅 주인은 칸을 그 사람 색으로 칠한다(글자로 안 씀)
// 규칙·상태는 lib/companyBoard.ts.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { restWhy, SALARY, INVEST_STEPS, MAX_LEVEL, N_TILES, TILES, TRIP, assetParts, assets, bustCount, bustGoal, canAct, current, feeAt, investRoom, lapGoal, monopoly, newFx, payHistory, tierOf, tollOf, tollStats, type Action, type BoardState, type Fx, type LogLine, type Pay } from '@/lib/companyBoard'
import { BuildingMark, Coin, CornerIcon, DieFace, DieGlyph, TileIcon, Trophy } from '@/components/companyBoard/BoardArt'
import { Critter, CritterBadge, critterAt, critterOf, slotOf, type CritterInfo } from '@/components/companyBoard/Critter'
import st from '@/components/companyBoard/board.module.css'

export type BoardPeople = { nameOf: (id: string) => string; colorOf: (id: string) => string; badgeOf: (id: string) => string }
// 판 안에서는 캐릭터(참가 순서로 정해짐)가 얼굴·색을 맡는다 — colorOf 도 캐릭터 색으로 바꿔 쓴다
type PlayPeople = BoardPeople & { crit: (id: string) => CritterInfo }
export function playPeople(players: readonly { id: string }[], people: BoardPeople): PlayPeople {
  const crit = (id: string) => critterOf(players, id)
  return { ...people, crit, colorOf: id => crit(id).color }
}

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
const CELL = 92
const ROW_H = 50 // 순위표 한 줄 높이(줄이 자리를 옮기는 애니메이션 기준)
const won = (n: number) => n.toLocaleString('ko-KR')
// 칸 위험도 3단계 — 걸려도 괜찮음 / 아픔 / 망함(칸 오른쪽 아래 작은 점, 무광 색)
const TIER = [
  { dot: '#6E9E6A', ink: '#4F7A4C', label: '약함' },
  { dot: '#D2A24C', ink: '#946419', label: '중간' },
  { dot: '#B5524F', ink: '#9E3B36', label: '위험' },
]
// 구역 4단계(2026-12-03) — 판 한 변 = 한 구역. 출근에서 멀수록 비싸다(오른쪽 세로줄이 4구역).
// 구역은 칸 위 띠(옅은 회청 → 남색, 점 개수 = 단계)로만, 땅 주인은 칸 몸통 색으로만 — 두 표시가 섞이지 않게 남색 한 계열로
const ZONE = [
  { cap: '#BAC4D2', pip: '#3F4E6A' },
  { cap: '#8191AA', pip: '#FFFFFF' },
  { cap: '#4A5C7D', pip: '#FFFFFF' },
  { cap: '#19243B', pip: '#C5A064' },
]
const zoneOf = (i: number) => Math.floor(i / 6) // 0~3
function ZoneCap({ i, h }: { i: number; h: number }) {
  const z = zoneOf(i)
  const d = Math.max(3, Math.round(h * 0.4))
  return (
    <span className={st.zoneCap} style={{ background: ZONE[z].cap, height: h, gap: d * 0.8 }} aria-hidden>
      {Array.from({ length: z + 1 }, (_, k) => <i key={k} style={{ width: d, height: d, background: ZONE[z].pip }} />)}
    </span>
  )
}

// 연출 재생(2026-12-01) — 동작마다 엔진이 남긴 fx(주사위 → 걷기 → 카드 → 카드대로 이동 → 통행료·소식)를
// 모든 화면이 같은 순서로 보여 준다. 실시간으로 여러 동작이 몰려오면 차례로 이어서. 처음 열 땐 다시 보여 주지 않는다.
type RestFx = Extract<Fx, { k: 'rest' }>
type Show = { dice?: [number, number]; card?: { id: string; emoji: string; text: string }; pay?: Pay; say?: string; rest?: RestFx & { by: string | null } }
const posOf = (st: BoardState) => Object.fromEntries(st.players.map(p => [p.id, p.pos])) as Record<string, number>
const cashOf = (st: BoardState) => Object.fromEntries(st.players.map(p => [p.id, p.cash])) as Record<string, number>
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
  // 보이는 현금(2026-12-03) — 연출 중엔 연출 전 값에서 출발해 출근 통과(월급)·통행료 때 바뀌고, 끝나면 실제 값으로.
  // 예전엔 상태가 오자마자(말이 걷기도 전에) 숫자만 바뀌어 "돈 먹은 게 반영 안 된" 것처럼 보였다
  const [cash, setCash] = useState<Record<string, number> | null>(null) // null = 연출 중 아님(실제 값 그대로)
  const cashRef = useRef<Record<string, number> | null>(null)
  const putCash = (c: Record<string, number> | null) => { cashRef.current = c; setCash(c) }
  const addCash = (id: string, d: number) => { if (cashRef.current) putCash({ ...cashRef.current, [id]: (cashRef.current[id] ?? 0) + d }) }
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
              if (cur === 0 && e.how === 'walk') addCash(e.id, SALARY) // 출근 통과 = 월급
              await wait(e.how === 'back' ? 230 : 150)
            }
            await wait(300)
          }
        }
        else if (e.k === 'card') { setShow({ card: e }); await wait(2600) }
        else if (e.k === 'pay') {
          const have = Math.max(0, cashRef.current?.[e.pay.from] ?? e.pay.amount)
          addCash(e.pay.from, -e.pay.amount); addCash(e.pay.to, Math.min(e.pay.amount, have))
          setShow({ pay: e.pay }); await wait(2600)
        }
        else if (e.k === 'rest') { setShow({ rest: { ...e, by } }); await wait(2800) }
        else { setShow({ say: e.text }); await wait(1700) }
      }
    }
    if (!alive.current) return
    setShow({})
    shownRef.current = posOf(latest.current) // 끝나면 실제 자리로 맞춘다
    setShown(shownRef.current)
    putCash(null) // 돈도 실제 값으로(카드·구입 등 나머지 차이는 여기서 한 번에)
    running.current = false
    setPlaying(false)
  }

  // 화면에 그리기 전에(useLayoutEffect) — 새 상태의 돈이 한 번 비쳤다가 연출 전 값으로 돌아가는 깜빡임을 막는다
  useLayoutEffect(() => {
    const before = latest.current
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
        if (!running.current) { putCash(cashOf(before)); void run() }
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
  return { shown, show, playing, cash }
}

// 돈이 바뀌면 순위표 현금 옆에 +200 / −120 이 잠깐 떠오른다(월급·카드·통행료·구입·투자 모두)
function useMoneyFloats(shownCash: Record<string, number>) {
  const prev = useRef(shownCash)
  const [floats, setFloats] = useState<Record<string, { d: number; k: number }>>({})
  const seq = useRef(0)
  useEffect(() => {
    // 잠깐(0.12초) 그대로인 값만 비교 — 상태가 막 도착해 연출 전 값으로 되돌리는 사이의 순간 값은 세지 않는다
    const t = setTimeout(() => {
      const was = prev.current
      prev.current = shownCash
      const add: Record<string, { d: number; k: number }> = {}
      for (const [id, v] of Object.entries(shownCash)) if (id in was && was[id] !== v) add[id] = { d: v - was[id], k: ++seq.current }
      if (!Object.keys(add).length) return
      setFloats(f => ({ ...f, ...add }))
      // 지우는 타이머는 정리하지 않는다 — 1.9초 안에 다른 돈이 또 바뀌어도 앞 숫자는 제때 사라져야 한다(그 k만 지움)
      setTimeout(() => setFloats(f => Object.fromEntries(Object.entries(f).filter(([id, x]) => add[id]?.k !== x.k))), 1900)
    }, 120)
    return () => clearTimeout(t)
  }, [shownCash])
  return floats
}

export type BoardLive = { gameId: number | null; presence: Record<string, { gid: number | null }>; rollingBy: string | null; onRollStart?: () => void }


const PAD = 14 // 판 틀 두께
const GAP = 3 // 칸 사이
const BOARD = CELL * 7 + PAD * 2
const WIDE = 1180 // 이 폭 이상이면 3단(왼쪽 정보 · 판 · 오른쪽 기록)

export default function CompanyBoardView({ s, meId, people: people0, onAct, onNewGame, busy, live }: {
  s: BoardState
  meId: string
  people: BoardPeople
  onAct: (a: Action) => void
  onNewGame?: () => void
  busy?: boolean
  live?: BoardLive
}) {
  const { shown, show, playing, cash } = useFxPlayer(s, meId)
  const realCash = cashOf(s)
  const shownCash = cash ? { ...realCash, ...cash } : realCash
  const cashKey = JSON.stringify(shownCash)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 값이 같으면 같은 객체(떠오르는 숫자가 매번 다시 뜨지 않게)
  const floats = useMoneyFloats(useMemo(() => shownCash, [cashKey]))
  const people = playPeople(s.players, people0)
  const crit = people.crit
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

  // 판 크기 — 칸 폭에 맞추고, 넓은 화면(3단)에선 창 높이에도 맞춘다
  const wrapRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ w: 1, h: 1 })
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => {
      if (!el.clientWidth) return
      const w = Math.min(1, el.clientWidth / BOARD)
      const h = window.innerWidth >= WIDE ? Math.min(1, Math.max(0.62, (window.innerHeight - 110) / BOARD)) : 1
      setFit(f => (f.w === w && f.h === h ? f : { w, h }))
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [])
  const scale = Math.min(fit.w, fit.h)
  // 좁은 화면(휴대폰): 판을 줄이면 가운데 버튼·카드 글씨가 너무 작아진다 → 할 일·안내는 판 위 칸(stage)에 원래 크기로
  const narrow = fit.w < 0.75
  // 상대 상태 — 판 창을 보고 있는지(생중계 presence)
  const seen = (id: string) => (live?.presence[id] ? (live.presence[id].gid === live.gameId ? 'here' : 'on') : 'off')
  // 2명 판 등에서 상대가 쉬어 내가 한 번 더 하는 중
  const extra = myTurn && s.phase === 'roll' && s.fx?.by === meId ? s.fx.ev.filter((e): e is RestFx => e.k === 'rest' && e.when === 'skip' && e.next === meId) : []

  // 순위 = 총자산 많은 순(같으면 원래 순서), 파산은 맨 아래
  const rankOrder = [...s.players].sort((a, b) => Number(a.out) - Number(b.out) || assets(s, b.id) - assets(s, a.id)).map(p => p.id)
  const here = me ? TILES[me.pos] : null
  const mine = me ? s.owners[me.pos] : undefined
  const overlay = !!(show.card || show.pay || show.rest)

  // ── 가운데 머리: EGNIS · 이그니스 부동산게임 · 사내 미니게임(판 안에서만, 휴대폰 위 칸엔 없음) ──
  const brandBig = (
    <div className="isolate flex flex-col items-center">
      <span className="flex items-center gap-1.5"><BuildingMark size={17} /><span className={`${st.wordmark} ${st.goldText} text-[12px]`}>EGNIS</span></span>
      <p className={`${st.title} mt-1.5 text-center text-[36px]`}>이그니스<br />부동산게임</p>
      <span className={`${st.ribbon} mt-2.5 px-5 py-[3px] text-[12.5px]`}>사내 미니게임</span>
    </div>
  )
  const brandSmall = (
    <span className="flex items-center gap-1.5"><BuildingMark size={15} /><span className={`${st.title} text-[15px]`}>이그니스 부동산게임</span></span>
  )
  const dice = (f: [number, number], shake: boolean, size = 64) => (
    <div key={shake ? 'shake' : f.join('')} className={`flex items-end gap-5 ${shake ? st.rolling : st.land}`}>
      <span className={`${st.die} ${st.dieA}`} style={{ width: size, height: size }}><DieFace n={f[0]} size={size * 0.84} /></span>
      <span className={`${st.die} ${st.dieB}`} style={{ width: size, height: size }}><DieFace n={f[1]} size={size * 0.84} /></span>
    </div>
  )

  // ── 가운데: 지금 할 일 하나 ──
  let center: React.ReactNode
  let big = true // 머리를 크게(굴리기·기다리기) / 작게(고르기 카드)
  if (s.phase === 'over') {
    big = false
    center = (
      <div className={`${st.card} ${st.pop} flex w-[270px] flex-col items-center gap-2 px-5 py-5`}>
        <span className="flex items-end gap-1">{s.winner && <Critter info={crit(s.winner)} size={62} ring />}<Trophy size={42} /></span>
        <p className={`${st.title} text-[26px]`}>{s.winner ? people.nameOf(s.winner) : '-'} 우승!</p>
        {s.winner && <AssetLine s={s} id={s.winner} />}
        {onNewGame && <button type="button" className={`${st.btn} mt-1 px-8 py-3 text-[17px]`} onClick={onNewGame}>새 판 하기</button>}
      </div>
    )
  } else if (rolling || playing || remoteRolling) {
    const shake = rolling || remoteRolling
    center = (
      <div className="flex flex-col items-center gap-3">
        {dice(shake ? rollFace : show.dice ?? s.dice ?? [1, 1], shake, 72)}
        {remoteRolling && <p className="mt-2 rounded-full bg-[#19243B] px-4 py-1.5 text-[14px] font-black text-[#F4F6FA]">{people.nameOf(cur.id)} 굴리는 중…</p>}
      </div>
    )
  } else if (myTurn && s.phase === 'roll') {
    center = (
      <div className="flex flex-col items-center gap-3">
        {extra.length > 0 && (
          <p className={`${st.pop} rounded-xl bg-[#19243B] px-4 py-1.5 text-center text-[13.5px] font-black leading-snug text-[#F4F6FA] shadow-[inset_0_0_0_1px_#C5A064]`}>
            {extra.map(e => people.nameOf(e.id)).join('·')} {extra[0].why ? `${WHY[extra[0].why]}으로 ` : ''}쉬는 중 → <span className="text-[#D9B878]">내가 한 번 더!</span>
          </p>
        )}
        {!narrow && dice(s.dice ?? [5, 3], false, 64)}
        <button type="button" onClick={roll} className={`${st.btn} mt-1 px-9 py-4 text-[24px]`}><DieGlyph size={30} />{extra.length ? '한 번 더 굴리기' : '주사위 굴리기'}</button>
        <p className="text-[12.5px] font-bold text-[#566173]">ⓘ 주사위를 굴려 이동하세요</p>
      </div>
    )
  } else if (myTurn && s.phase === 'buy' && here?.price && mine?.id === meId) {
    // 내 땅: 투자 — 넣은 돈 × 2만큼 통행료가 오른다
    big = false
    const mono = monopoly(s, here.group!, meId)
    const fee = tollOf(here.price, mine.lv, mono, mine.inv ?? 0)
    const room = investRoom(here.price, mine)
    center = (
      <div className="flex flex-col items-center gap-3">
        <div className={`${st.card} ${st.pop} relative flex w-[250px] flex-col items-center overflow-hidden px-4 pb-4 pt-5`}>
          <ZoneCap i={me!.pos} h={11} />
          <TileIcon i={me!.pos} size={52} />
          <p className="mt-1 text-[20px] font-black text-[#19243B]">{here.name} 투자</p>
          <p className="mt-0.5 text-[13.5px] font-bold text-[#566173]">지금 통행료 <span className={st.price}><Coin size={13} />{won(fee)}</span></p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {INVEST_STEPS.map(a => {
            const ok = a <= me!.cash && a <= room
            return (
              <button key={a} type="button" disabled={!ok} onClick={() => onAct({ kind: 'invest', amount: a })} className={`${st.btnGold} flex-col !gap-0 px-3.5 py-1.5`}>
                <span className="text-[15px]">+{a}</span>
                <span className="text-[11px] font-bold opacity-80">통행료 {won(fee + a * 2)}</span>
              </button>
            )
          })}
          <button type="button" onClick={() => onAct({ kind: 'pass' })} className={`${st.btnGhost} px-5 py-2 text-[15px]`}>그만</button>
        </div>
      </div>
    )
  } else if (myTurn && s.phase === 'buy' && here?.price) {
    big = false
    center = (
      <div className="flex flex-col items-center gap-3">
        <div className={`${st.card} ${st.pop} relative flex w-[230px] flex-col items-center overflow-hidden px-4 pb-4 pt-5`}>
          <ZoneCap i={me!.pos} h={11} />
          <TileIcon i={me!.pos} size={60} />
          <p className="mt-1 text-[22px] font-black text-[#19243B]">{here.name}</p>
          <p className={`${st.price} text-[16px]`}><Coin size={15} />{won(here.price)}</p>
          <p className="mt-1 text-[13px] font-bold text-[#566173]">남이 서면 <b className="text-[#4F7A4C]">{won(tollOf(here.price, 0, false))}</b> 받아요</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => onAct({ kind: 'buy' })} className={`${st.btnGold} px-6 py-3 text-[17px]`}>사기 <Coin size={15} />{won(here.price)}</button>
          <button type="button" onClick={() => onAct({ kind: 'pass' })} className={`${st.btnGhost} px-5 py-3 text-[16px]`}>안 사기</button>
        </div>
      </div>
    )
  } else if (myTurn && s.phase === 'trip') {
    big = false
    center = (
      <div className="flex flex-col items-center gap-3">
        <div className={`${st.cardNavy} ${st.pop} flex w-[230px] flex-col items-center gap-1 px-4 py-5`}>
          <CornerIcon i={TRIP} size={56} />
          <p className="text-[21px] font-black">갈 곳을 누르세요</p>
          <p className="text-[12.5px] font-bold text-[#D9B878]">금색으로 깜빡이는 칸</p>
        </div>
        <button type="button" onClick={() => onAct({ kind: 'pass' })} className={`${st.btnGhost} px-5 py-2.5 text-[15px]`}>안 갈래요</button>
      </div>
    )
  } else {
    // 남의 차례: 무엇을 하는 중인지 + 판을 보고 있는지(생중계)
    const ct = TILES[cur.pos]
    const doing = s.phase === 'buy' ? (s.owners[cur.pos]?.id === cur.id ? `${ct.name} 투자 고민 중` : `${ct.name} 살지 고민 중`)
      : s.phase === 'trip' ? '출장 갈 곳 고르는 중' : '굴릴 차례'
    const where = seen(cur.id)
    center = (
      <div className={`${st.card} flex min-w-[230px] flex-col items-center gap-1.5 px-5 py-4`}>
        <span className="flex items-center gap-2">
          <Critter info={crit(cur.id)} size={34} ring />
          <span className="text-[20px] font-black text-[#19243B]">{busy ? '저장 중…' : `${people.nameOf(cur.id)} 차례`}</span>
        </span>
        {!busy && <p className="text-[14.5px] font-bold text-[#566173]">{doing}</p>}
        {live && !busy && (
          <p className={`rounded-full px-3 py-1 text-[12px] font-bold ${where === 'here' ? 'bg-[#E3ECDD] text-[#4F7A4C]' : 'bg-[#E9EDF2] text-[#566173]'}`}>
            {where === 'here' ? '👀 지금 이 판을 보고 있어요' : where === 'on' ? '접속 중 · 판 창은 닫혀 있어요' : '아직 안 들어왔어요'}
          </p>
        )}
        {me && me.skip > 0 && !me.out ? <p className="text-[12.5px] font-bold text-[#24324F]">💤 나는 다음 차례 한 번 쉬어요{restWhy(me) ? `(${WHY[restWhy(me)!]})` : ''}</p> : null}
      </div>
    )
  }

  const stage = (
    <>
      <div className="flex h-full w-full flex-col items-center justify-center gap-4">
        {!narrow && (big ? brandBig : brandSmall)}
        {center}
      </div>
      {show.card && (
        <div className={`pointer-events-none absolute inset-0 z-30 flex items-center justify-center ${st.veil}`}>
          <div className={`${st.card} ${st.pop} flex w-[240px] flex-col items-center gap-2 px-4 py-5`}>
            <span className="flex items-center gap-1.5 text-[13px] font-black text-[#9E3B36]"><TileIcon i={3} size={22} />{people.nameOf(show.card.id)}의 깜짝 카드</span>
            <p className="text-[50px] leading-none">{show.card.emoji}</p>
            <p className="text-center text-[17px] font-black text-[#19243B]">{show.card.text}</p>
          </div>
        </div>
      )}
      {show.pay && (
        <div className={`pointer-events-none absolute inset-0 z-30 flex items-center justify-center ${st.veil}`}>
          <PayCard pay={show.pay} people={people} big />
        </div>
      )}
      {show.rest && (
        <div className={`pointer-events-none absolute inset-0 z-30 flex items-center justify-center ${st.veil}`}>
          <RestCard e={show.rest} meId={meId} people={people} />
        </div>
      )}
      {show.say && (
        <div className="pointer-events-none absolute inset-x-5 bottom-5 z-30 flex items-center justify-center">
          <p className={`${st.pop} rounded-xl bg-[#19243B] px-4 py-2.5 text-center text-[15px] font-bold text-[#F4F6FA] shadow-[inset_0_0_0_1px_#C5A064,0_8px_20px_rgba(25,36,59,.3)]`}>{show.say}</p>
        </div>
      )}
    </>
  )

  const inner = CELL * 5 - GAP - 6
  // 휴대폰(판을 많이 줄임): 그림은 작게, 이름·값은 크게 — 줄인 뒤에도 읽히게
  const tf = narrow ? { icon: 26, card: 30, name: 17, price: 15.5 } : { icon: 36, card: 40, name: 13.5, price: 12.5 }
  // 내 위치 화살표 — 내 화면에만(남의 화면엔 안 나온다). 판 가운데(광장) 쪽에서 내 칸을 가리켜 다른 칸을 가리지 않는다
  const myArrow = me && !me.out && s.phase !== 'over' ? (() => {
    const pos = shown[me.id] ?? me.pos
    const [cx, cy] = cellOf(pos)
    // 가리키는 방향(광장 → 칸): 아래 줄은 아래로, 위 줄은 위로, 왼쪽 줄은 왼쪽, 오른쪽 줄은 오른쪽, 모서리는 대각선
    const dx = cx === 0 ? -1 : cx === 6 ? 1 : 0
    const dy = cy === 0 ? -1 : cy === 6 ? 1 : 0
    const diag = dx !== 0 && dy !== 0
    const k = narrow ? 1.45 : 1 // 휴대폰은 판이 줄어드니 크게
    const tip = 33 * k // 동그라미 가운데 → 화살 끝
    const reach = (diag ? (CELL / 2) * Math.SQRT2 + 4 : CELL / 2 + 3) + tip // 모서리 칸은 안쪽 꼭짓점 바로 앞에서 멈춘다(옆 칸을 건드리지 않게)
    const nx = diag ? dx * Math.SQRT1_2 : dx, ny = diag ? dy * Math.SQRT1_2 : dy
    const x = PAD + cx * CELL + CELL / 2 - nx * reach
    const y = PAD + cy * CELL + CELL / 2 - ny * reach
    const deg = (Math.atan2(ny, nx) * 180) / Math.PI - 90 // 그림은 아래(0,1)를 가리킨다
    return (
      <div className={st.meArrow} style={{ transform: `translate(${x}px, ${y}px)` }} aria-hidden>
        {/* 칸을 옮길 때마다 가리키는 쪽으로 세 번 콕콕(그 뒤 멈춤) */}
        <div key={pos} className={st.meArrowBob} style={{ ['--dx' as string]: `${nx * 6}px`, ['--dy' as string]: `${ny * 6}px` }}>
          <svg width={44 * k} height={60 * k} viewBox="0 0 44 60" style={{ position: 'absolute', left: -22 * k, top: -22 * k, transform: `rotate(${deg}deg)`, transformOrigin: `${22 * k}px ${22 * k}px` }}>
            <path d="M8 34 L22 55 L36 34 Z" fill="#C5A064" stroke="#19243B" strokeWidth="2.5" strokeLinejoin="round" />
            <circle cx="22" cy="22" r="19" fill="#19243B" stroke="#C5A064" strokeWidth="3" />
          </svg>
          <span className={st.meArrowText} style={{ fontSize: 17 * k }}>나</span>
        </div>
      </div>
    )
  })() : null
  const board = (
    <div className={st.frame} style={{ width: BOARD, height: BOARD }}>
      {TILES.map((t, i) => {
        const [cx, cy] = cellOf(i)
        const o = s.owners[i]
        const corner = i % 6 === 0
        const pickable = myTurn && s.phase === 'trip' && i !== TRIP && !playing
        const thinking = !myTurn && !playing && s.phase === 'buy' && i === cur.pos // 상대가 지금 살지·투자할지 고르는 칸
        const ownerColor = o ? people.colorOf(o.id) : null
        const fee = t.price && o ? feeAt(s, i) : null
        const tier = t.price ? TIER[tierOf(t.price, fee ?? 0)] : null
        const label = [t.name, t.price ? `${zoneOf(i) + 1}구역` : '', t.price ? `값 ${won(t.price)}` : '', tier ? `위험 ${tier.label}` : '', o ? `${people.nameOf(o.id)}의 땅 · 통행료 ${won(fee ?? 0)}` : ''].filter(Boolean).join(' · ')
        return (
          <button key={i} type="button" disabled={!pickable} onClick={() => pickable && onAct({ kind: 'trip', to: i })} title={label} aria-label={label}
            className={`${st.tile} ${corner ? st.tileCorner : t.kind === 'card' ? st.tileCard : ''} ${o ? st.tileOwned : ''} ${pickable ? st.pick : ''} ${thinking ? st.thinking : ''}`}
            style={{ left: PAD + cx * CELL + GAP / 2, top: PAD + cy * CELL + GAP / 2, width: CELL - GAP, height: CELL - GAP, ...(ownerColor ? { ['--own' as string]: ownerColor } : {}) }}>
            {corner ? (
              <>
                <CornerIcon i={i} size={42} />
                <span className={`${st.cornerName} mt-1`} style={{ fontSize: narrow ? 20 : 16 }}>{t.name}</span>
              </>
            ) : (
              <>
                <ZoneCap i={i} h={narrow ? 15 : 10} />
                <TileIcon i={i} size={t.kind === 'card' ? tf.card : tf.icon} />
                <span className={`${st.name} mt-0.5`} style={{ fontSize: tf.name }}>{t.name}</span>
                {t.price && !o && <span className={st.price} style={{ fontSize: tf.price }}><Coin size={narrow ? 15 : 12} />{won(t.price)}</span>}
                {fee !== null && (
                  <span className={st.toll} style={{ color: tier!.ink, fontSize: tf.price }}>
                    {!narrow && <span className="text-[9.5px] font-bold opacity-80">통행</span>}{won(fee)}{o!.lv > 0 ? '★'.repeat(o!.lv) : ''}{(o!.inv ?? 0) > 0 ? '↑' : ''}
                  </span>
                )}
                {o && <span className={st.ownBand} style={{ background: ownerColor! }} />}
                {o && <span className={st.ownMark} title={`${people.nameOf(o.id)}의 땅`}><CritterBadge info={crit(o.id)} size={narrow ? 28 : 22} /></span>}
              </>
            )}
          </button>
        )
      })}
      {/* 가운데 — 광장 그림 위에 지금 할 일. 좁은 화면이면 할 일은 판 위 칸(stage)으로 빼고 여기엔 주사위만 */}
      <div className={st.center} style={{ left: PAD + CELL + GAP / 2 + 3, top: PAD + CELL + GAP / 2 + 3, width: inner, height: inner }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- 판 안 장식 한 장(20KB), 판을 열 때만 받는다 */}
        <img src="/board/plaza.webp" alt="" loading="lazy" decoding="async" className={`${st.art} ${overlay || !big ? st.artDim : ''}`} />
        <div className={st.artFade} />
        <div className="absolute inset-0 flex items-center justify-center p-4">
          {narrow ? dice(rolling || remoteRolling ? rollFace : show.dice ?? s.dice ?? [5, 3], rolling || remoteRolling, 110) : stage}
        </div>
      </div>
      {/* 말 — 칸 위쪽에 서서 이름·가격을 가리지 않게. 여럿이면 옆으로 비켜 선다 */}
      {s.players.filter(p => !p.out).map((p, k) => {
        const pos = shown[p.id] ?? p.pos
        const [cx, cy] = cellOf(pos)
        const same = s.players.filter(q => !q.out && (shown[q.id] ?? q.pos) === pos)
        const n = same.length
        const idx = same.findIndex(q => q.id === p.id)
        const pw = narrow ? 31 : 29 // 휴대폰은 말을 조금 크게(줄인 뒤에도 보이게)
        const step = n > 3 ? Math.min(pw * 0.7, 62 / (n - 1)) : pw * 0.74
        const x = PAD + cx * CELL + CELL / 2 - pw / 2 + (idx - (n - 1) / 2) * step
        // 칸 위쪽(그림 자리)에 선다 — 이름·가격 줄은 가리지 않는다
        const y = PAD + cy * CELL + (narrow ? -7 : 2)
        const turn = p.id === cur.id && s.phase !== 'over'
        return (
          <div key={p.id} className={`${st.pawn} ${p.id === meId ? st.pawnMe : ''}`} style={{ transform: `translate(${x}px, ${y}px)`, zIndex: p.id === meId ? 34 : turn ? 33 : 20 + k }}>
            {/* 칸을 옮길 때마다 살짝 뛰어오름(자리 바뀔 때 한 번, 상시 움직임 없음) */}
            <span key={pos} className={st.hop}><Critter info={crit(p.id)} size={pw} ring={turn} /></span>
            {p.skip > 0 && <span className={st.restBadge} title="다음 차례 쉼">💤</span>}
          </div>
        )
      })}
      {myArrow}
    </div>
  )
  const boardBox = (
    <div ref={wrapRef} className="w-full" style={{ maxWidth: BOARD }}>
      <div className="mx-auto" style={{ width: BOARD * scale, height: BOARD * scale }}>
        <div style={{ width: BOARD, transform: `scale(${scale})`, transformOrigin: '0 0' }}>{board}</div>
      </div>
    </div>
  )

  // ── 왼쪽: 플레이어(자산 순 실시간) · 내 자산 · 게임 정보 ──
  const players = (
    <section className={`${st.panel} order-2 px-3 pb-3 pt-3`}>
      <h3 className={`${st.panelTitle} flex items-center gap-1.5 px-1 text-[15px]`}>실시간 순위<span className="text-[11.5px] font-bold text-[#7D8796]">총자산 순</span></h3>
      <div className={`${st.rule} my-2`} />
      <div className="relative" style={{ height: s.players.length * ROW_H }}>
        {s.players.map(p => {
          const i = rankOrder.indexOf(p.id)
          const lands = Object.values(s.owners).filter(o => o.id === p.id).length
          const turnNow = p.id === cur.id && s.phase !== 'over'
          const fl = floats[p.id]
          const where = live ? seen(p.id) : null
          const a = assetParts(s, p.id)
          return (
            <div key={p.id} className={`absolute inset-x-0 flex items-center gap-2 px-1.5 transition-[top] duration-500 ease-out ${p.id === meId ? st.meRow : ''} ${turnNow ? st.turnRow : ''} ${p.out ? 'opacity-40' : ''}`}
              style={{ top: i * ROW_H, height: ROW_H - 4 }}>
              <span className={`w-4 shrink-0 text-center text-[13px] font-black ${i === 0 ? 'text-[#8C6E3C]' : 'text-[#A7B0BD]'}`}>{i + 1}</span>
              <span className="relative shrink-0">
                <CritterBadge info={crit(p.id)} size={30} ring={turnNow} />
                {where && where !== 'off' && <span className={`absolute -right-1 bottom-0 h-2.5 w-2.5 rounded-full border-2 border-[#FFFFFF] ${where === 'here' ? 'bg-[#6E9E6A]' : 'bg-[#A7B0BD]'}`} title={where === 'here' ? '이 판 보는 중' : '접속 중'} />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="flex min-w-0 items-center gap-1">
                  <span className={`${st.chip} shrink-0 px-1 text-[9.5px] leading-[15px]`} style={{ background: crit(p.id).color }}>{slotOf(s.players, p.id) + 1}P</span>
                  <span className="truncate text-[14px] font-black text-[#19243B]">{people.nameOf(p.id)}</span>
                  {p.id === meId && <span className="shrink-0 text-[11.5px] font-bold text-[#7D8796]">(나)</span>}
                </span>
                <span className="flex items-center gap-1.5 truncate text-[11px] font-bold text-[#7D8796]">
                  <span>땅 {lands}</span><span>바퀴 {p.laps}/{lapGoal(s)}</span>
                  {p.skip > 0 && <span className="rounded bg-[#19243B] px-1 text-[#F4F6FA]">쉼</span>}
                  {p.pass > 0 && <span>면제권 {p.pass}</span>}
                </span>
              </span>
              {fl && <span key={fl.k} className={`${st.moneyFloat} absolute right-[76px] rounded-md px-1.5 text-[13px] font-black ${fl.d > 0 ? 'bg-[#E3ECDD] text-[#3F6A3C]' : 'bg-[#F4E1DF] text-[#9E3B36]'}`}>{fl.d > 0 ? '+' : '−'}{won(Math.abs(fl.d))}</span>}
              {p.out ? <span className="w-[72px] shrink-0 text-right text-[14px] font-black text-[#9E3B36]">파산</span> : (
                <span className="flex w-[72px] shrink-0 flex-col items-end leading-tight" title={`자산 ${won(a.total)} = 현금 ${won(a.cash)} + 장소 ${won(a.land)} + 투자 ${won(a.inv)}`}>
                  <span key={fl?.k ?? 0} className={`${st.price} ${fl ? (fl.d > 0 ? st.cashUp : st.cashDown) : ''} text-[14.5px]`}><Coin size={13} />{won(shownCash[p.id] ?? a.cash)}</span>
                  <span className="text-[10.5px] font-bold text-[#7D8796]">총 {won(a.total)}</span>
                </span>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
  const myAssets = me && !me.out && (() => {
    const a = assetParts(s, me.id)
    const lands = Object.values(s.owners).filter(o => o.id === me.id).length
    const rows: [string, React.ReactNode][] = [
      ['보유 코인', <span key="c" className={st.price}><Coin size={13} />{won(shownCash[me.id] ?? a.cash)}</span>],
      ['보유 장소', <span key="l">{lands}곳 · {won(a.land)}</span>],
      ['투자', won(a.inv)],
      ['통행료 면제권', `${me.pass}장`],
    ]
    return (
      <section className={`${st.panel} order-3 px-3.5 py-3`}>
        <h3 className={`${st.panelTitle} text-[15px]`}>내 자산</h3>
        <div className={`${st.rule} my-2`} />
        {rows.map(([k, v]) => (
          <div key={k} className={`${st.row} flex items-center justify-between py-1.5 text-[13px]`}>
            <span className="font-bold text-[#566173]">{k}</span><span className="font-black text-[#19243B]">{v}</span>
          </div>
        ))}
        <div className="mt-1.5 flex items-center justify-between rounded-lg bg-[#19243B] px-3 py-2 text-[13px]">
          <span className="font-bold text-[#D9B878]">총자산 · {rankOrder.indexOf(me.id) + 1}등</span>
          <span className="font-black text-[#F4F6FA]">{won(a.total)}</span>
        </div>
      </section>
    )
  })()
  const top = Math.max(0, ...s.players.filter(p => !p.out).map(p => p.laps))
  const info = (
    <section className={`${st.panel} order-4 px-3.5 py-3`}>
      <h3 className={`${st.panelTitle} text-[15px]`}>게임 정보</h3>
      <div className={`${st.rule} my-2`} />
      {([
        ['참여 인원', `${s.players.length}명`],
        ['판 끝 ①', `누군가 ${lapGoal(s)}바퀴 들어오면 (최고 ${top}/${lapGoal(s)})`],
        ['판 끝 ②', `파산 ${bustGoal(s)}명 (${bustCount(s)}/${bustGoal(s)})`],
        ['우승', '총자산 1등'],
        ['구역', (
          <span key="z" className="inline-flex items-center gap-1">
            {ZONE.map((z, k) => <span key={k} className="inline-block h-[9px] w-[18px] rounded-[2px]" style={{ background: z.cap }} />)}
            <span className="ml-0.5">갈수록 비쌈</span>
          </span>
        )],
      ] as const).map(([k, v]) => (
        <div key={k} className={`${st.row} flex items-center justify-between gap-2 py-1.5 text-[13px]`}>
          <span className="shrink-0 font-bold text-[#566173]">{k}</span><span className="min-w-0 break-keep text-right font-black text-[#19243B]">{v}</span>
        </div>
      ))}
    </section>
  )

  return (
    <div className={`${st.root} grid grid-cols-1 gap-3 min-[1180px]:grid-cols-[272px_minmax(0,1fr)_272px] min-[1180px]:items-start min-[1180px]:gap-4`}>
      {/* 판 — 휴대폰: 할 일·안내(원래 크기)가 판 위 칸에. 조건부 칸은 자리(slot)가 고정이라 판 상자가 새로 생기지 않는다(크기 감지 유지) */}
      <div className="order-1 flex min-w-0 flex-col items-center gap-3 min-[1180px]:order-2">
        {narrow && <div className={`${st.panel} relative flex min-h-[210px] w-full items-center justify-center overflow-hidden px-2 py-3`}>{stage}</div>}
        {boardBox}
      </div>
      {/* 휴대폰(1단): 칸들이 바로 격자에 들어가 판 → 순위 → 내 자산 → 게임 정보 → 로그 순. 넓은 화면: 왼쪽(내 자산·정보) · 판 · 오른쪽(순위·로그) */}
      <aside className="contents min-[1180px]:order-1 min-[1180px]:flex min-[1180px]:min-w-0 min-[1180px]:flex-col min-[1180px]:gap-3">
        {myAssets}
        {info}
      </aside>
      <aside className="contents min-[1180px]:order-3 min-[1180px]:flex min-[1180px]:min-w-0 min-[1180px]:flex-col min-[1180px]:gap-3">
        {players}
        <div className="order-5 min-w-0"><GameLog s={s} people={people} meId={meId} /></div>
        <div className="order-6 min-w-0"><TollHistory s={s} people={people} meId={meId} /></div>
      </aside>
    </div>
  )
}

// 야근·연차 큰 안내 — 걸림(land): 다음 차례 쉼 / 건너뜀(skip): 이번 차례 쉬고 누가 대신(2명 판이면 방금 한 사람이 한 번 더)
function RestCard({ e, meId, people }: { e: RestFx & { by: string | null }; meId: string; people: BoardPeople }) {
  const night = e.why !== 'vacation' // 이유 모름(예전 판)은 야근 그림
  const who = e.id === meId ? '나' : people.nameOf(e.id)
  const again = e.when === 'skip' && !!e.next && e.next === e.by
  const nextName = e.next ? (e.next === meId ? '내' : `${people.nameOf(e.next)}`) : ''
  return (
    <div className={`${st.cardNavy} ${st.pop} flex w-[250px] flex-col items-center gap-2 px-4 py-5`}>
      <CornerIcon i={night ? 6 : 12} size={58} />
      {e.when === 'land' ? (
        <>
          <p className="text-[24px] font-black text-[#F4F6FA]">{night ? '야근 당첨!' : '연차 당첨!'}</p>
          <span className="flex items-center gap-1.5"><Avatar id={e.id} people={people} size={26} /><b className="text-[16px]">{who}</b></span>
          <p className="text-center text-[14.5px] font-bold text-[#E9EDF2]">다음 차례 한 번 쉬어요</p>
          {!night && <p className="rounded-full bg-[#C5A064] px-3 py-1 text-[13px] font-black text-[#1B2333]">통행료 면제권 +1</p>}
        </>
      ) : (
        <>
          <span className="flex items-center gap-1.5"><Avatar id={e.id} people={people} size={26} /><b className="text-[16px]">{who}</b></span>
          <p className="text-center text-[18px] font-black text-[#F4F6FA]">{e.why ? `${WHY[e.why]}이라 ` : ''}이번 차례 쉬어요</p>
          {e.next && <p className="rounded-full bg-[#C5A064] px-3 py-1 text-center text-[15px] font-black text-[#1B2333]">{again ? `→ ${nextName === '내' ? '내가' : nextName + '님이'} 한 번 더!` : `→ ${nextName} 차례`}</p>}
        </>
      )}
    </div>
  )
}

// 통행료: [낸 사람] → 얼마 → [받은 사람]
function PayCard({ pay: p, people, big }: { pay: Pay; people: BoardPeople; big?: boolean }) {
  const t = TILES[p.tile]
  if (!big) {
    return (
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-lg bg-[#EAEFF6] px-2.5 py-1.5 text-[12.5px]">
        <span className="font-bold text-[#7D8796]">최근</span>
        <b className="text-[#19243B]">{people.nameOf(p.from)}</b><span className="text-[#A7B0BD]">→</span><b className="text-[#19243B]">{people.nameOf(p.to)}</b>
        <span className={`${st.toll} text-[#9E3B36]`}><Coin size={12} />{won(p.amount)}</span>
        <span className="font-bold text-[#7D8796]">{t?.name}</span>
      </div>
    )
  }
  return (
    <div className={`${st.card} ${st.pop} flex w-[280px] flex-col items-center gap-3 px-4 py-5`}>
      <span className="flex items-center gap-1.5 text-[18px] font-black text-[#9E3B36]"><TileIcon i={p.tile} size={30} />{t?.name} 통행료!</span>
      <div className="flex items-center gap-3">
        <span className="flex flex-col items-center gap-1"><Avatar id={p.from} people={people} size={48} /><b className="text-[14px] text-[#19243B]">{people.nameOf(p.from)}</b></span>
        <span className={`${st.toll} text-[26px] text-[#9E3B36]`}>→<Coin size={22} />{won(p.amount)}→</span>
        <span className="flex flex-col items-center gap-1"><Avatar id={p.to} people={people} size={48} /><b className="text-[14px] text-[#19243B]">{people.nameOf(p.to)}</b></span>
      </div>
    </div>
  )
}

// 게임 로그 — 판에 남은 기록(최근 순). 내 기록 = 내 이름이 나오거나 내가 내고 받은 통행료·내 카드
function GameLog({ s, people, meId }: { s: BoardState; people: BoardPeople; meId: string }) {
  const [mineOnly, setMineOnly] = useState(false)
  const myName = people.nameOf(meId)
  const line = (l: LogLine) => (l.pay ? `${people.nameOf(l.pay.from)} → ${people.nameOf(l.pay.to)} 통행료 ${won(l.pay.amount)} (${TILES[l.pay.tile]?.name ?? ''})` : l.card ? `${people.nameOf(l.card.who)} 깜짝 카드 — ${l.card.text}` : l.text)
  const list = [...s.log].reverse().filter(l => !mineOnly || l.pay?.from === meId || l.pay?.to === meId || l.card?.who === meId || (!!myName && l.text.includes(myName)))
  const cur = current(s)
  return (
    <section className={`${st.panel} px-3 py-3`}>
      <h3 className={`${st.panelTitle} px-0.5 text-[15px]`}>게임 로그</h3>
      <div className={`${st.tabs} mt-2 grid grid-cols-2 p-0.5 text-[12.5px]`}>
        <button type="button" onClick={() => setMineOnly(false)} className={`${st.tab} py-1 ${!mineOnly ? st.tabOn : ''}`}>전체</button>
        <button type="button" onClick={() => setMineOnly(true)} className={`${st.tab} py-1 ${mineOnly ? st.tabOn : ''}`}>내 기록</button>
      </div>
      <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-[#EAEFF6] px-2 py-1.5 text-[12.5px] font-bold text-[#2B3445]">
        <span className="rounded bg-[#C5A064] px-1.5 text-[10.5px] font-black text-[#1B2333]">현재</span>
        {s.phase === 'over' ? `${s.winner ? people.nameOf(s.winner) : '-'} 우승으로 끝` : `${people.nameOf(cur.id)}${cur.id === meId ? '(나)' : ''} 차례`}
      </p>
      <div className="mt-1.5 max-h-[300px] overflow-y-auto pr-0.5">
        {list.length === 0 && <p className="py-3 text-center text-[12px] font-bold text-[#A7B0BD]">아직 기록이 없어요</p>}
        {list.map((l, k) => (
          <div key={`${l.t}-${k}`} className={`${st.row} flex gap-2 py-1.5 text-[12.5px] leading-snug`}>
            <span className="w-[34px] shrink-0 pt-px text-[10.5px] font-bold text-[#A7B0BD]">{l.t ? new Date(l.t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }) : ''}</span>
            <span className={`min-w-0 flex-1 break-keep ${l.pay ? 'font-bold text-[#9E3B36]' : 'text-[#2B3445]'}`}>{line(l)}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

// 통행료 기록 — 누가 누구한테 걸렸는지. 접어 두고 "통행료 기록 N건"을 누르면 펼침
function TollHistory({ s, people, meId }: { s: BoardState; people: BoardPeople; meId: string }) {
  const [open, setOpen] = useState(false)
  const list = payHistory(s)
  if (!list.length) return null
  const { by, pairs } = tollStats(s)
  const recent = [...list].reverse().slice(0, 30)
  const mine = by[meId]
  return (
    <section className={`${st.panel} px-3 py-3`}>
      <button type="button" onClick={() => setOpen(o => !o)} className="flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 px-0.5 text-left">
        <span className={`${st.panelTitle} text-[15px]`}>통행료 기록 <span className="text-[#8C6E3C]">{list.length}</span>건</span>
        <span className="ml-auto text-[12px] font-bold text-[#7D8796]">{open ? '접기 ▲' : '펼치기 ▼'}</span>
        {mine && <span className="w-full text-[12px] font-bold text-[#7D8796]">나: 냄 <b className="text-[#9E3B36]">{won(mine.paid)}</b> · 받음 <b className="text-[#4F7A4C]">{won(mine.got)}</b></span>}
      </button>
      <div className="mt-2"><PayCard pay={list[list.length - 1]} people={people} /></div>
      {open && (
        <div className="mt-2 border-t border-[rgba(73,55,42,.1)] pt-2">
          <p className="mb-1 text-[12px] font-black text-[#7D8796]">누가 누구한테 (합계)</p>
          <div className="mb-3 flex flex-col gap-1">
            {pairs.map(x => (
              <div key={x.from + x.to} className="flex items-center gap-1.5 text-[12.5px]">
                <Avatar id={x.from} people={people} size={20} />
                <b className="text-[#19243B]">{people.nameOf(x.from)}</b>
                <span className="text-[#A7B0BD]">→</span>
                <Avatar id={x.to} people={people} size={20} />
                <b className="text-[#19243B]">{people.nameOf(x.to)}</b>
                <span className="ml-auto font-black text-[#9E3B36]">{won(x.amount)}</span>
                <span className="w-[30px] text-right text-[11.5px] font-bold text-[#7D8796]">{x.n}번</span>
              </div>
            ))}
          </div>
          <p className="mb-1 text-[12px] font-black text-[#7D8796]">최근 순서</p>
          <div className="flex flex-col gap-0.5">
            {recent.map((p, i) => (
              <div key={i} className="flex items-center gap-1.5 text-[12px] text-[#2B3445]">
                <span className="w-[30px] text-[10.5px] text-[#A7B0BD]">{p.t ? new Date(p.t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric' }).replace(/\s/g, '') : ''}</span>
                <b>{people.nameOf(p.from)}</b><span className="text-[#A7B0BD]">→</span><b>{people.nameOf(p.to)}</b>
                <span className="text-[#7D8796]">{TILES[p.tile]?.name}</span>
                <span className="ml-auto font-black text-[#9E3B36]">{won(p.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

// 우승자 자산 한 줄 — 현금 + 장소 + 투자
function AssetLine({ s, id }: { s: BoardState; id: string }) {
  const a = assetParts(s, id)
  return <p className="text-[13px] font-bold text-[#566173]">자산 <b className="text-[#19243B]">{won(a.total)}</b> = 현금 {won(a.cash)} + 장소 {won(a.land)} + 투자 {won(a.inv)}</p>
}
function Avatar({ id, people, size, ring }: { id: string; people: BoardPeople; size: number; ring?: boolean }) {
  const info = 'crit' in people ? (people as PlayPeople).crit(id) : critterAt(-1)
  return <CritterBadge info={info} size={size} ring={ring} />
}

// 메뉴 아래 "고른 판" 상세 — 지금 차례 캐릭터 · 내 총자산/현금/순위/바퀴 · 들어가기 버튼 하나
export function CompanyBoardSummary({ s, meId, people: people0, onOpen }: { s: BoardState; meId: string; people: BoardPeople; onOpen: () => void }) {
  const people = playPeople(s.players, people0)
  const me = s.players.find(p => p.id === meId)
  const myTurn = canAct(s, meId)
  const cur = current(s)
  const over = s.phase === 'over'
  const lead = over ? s.winner ?? cur.id : cur.id
  const order = [...s.players].sort((a, b) => Number(a.out) - Number(b.out) || assets(s, b.id) - assets(s, a.id))
  const rank = order.findIndex(p => p.id === meId) + 1
  const a = me ? assetParts(s, me.id) : null
  const goal = lapGoal(s)
  const lapPct = me ? Math.min(100, Math.round((me.laps / goal) * 100)) : 0
  const why = me ? restWhy(me) : null
  const stats: { k: string; v: React.ReactNode; sub?: React.ReactNode }[] = me ? [
    { k: '총자산', v: me.out ? '파산' : won(a!.total) },
    { k: '보유 현금', v: <span className="inline-flex items-center gap-1"><Coin size={15} />{won(me.cash)}</span> },
    { k: '순위', v: <>{rank}<span className="text-[13px] text-[#7D8796]"> / {s.players.length}</span></> },
    { k: '바퀴', v: <>{me.laps}<span className="text-[13px] text-[#7D8796]"> / {goal}</span></>, sub: <span className={`${st.track} mt-1 block`}><span className={`${st.fill} block`} style={{ width: `${lapPct}%` }} /></span> },
  ] : []
  return (
    <div className={`${st.root} ${st.detail} mt-2 flex flex-col gap-3 px-3.5 pb-4 pt-3`} title="총자산 = 현금 + 장소 + 투자">
      <div className="flex items-center gap-3">
        <Critter info={people.crit(lead)} size={44} ring={!over} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={`${st.tag} self-start text-[10.5px] ${over ? st.tagOver : st.tagLive}`}>{over ? '종료' : '진행 중'}</span>
          <p className={`${st.title} truncate text-[22px]`}>
            {over ? `${s.winner ? people.nameOf(s.winner) : '-'} 우승` : myTurn ? '내 차례!' : `${people.nameOf(cur.id)} 차례`}
          </p>
          <p className="truncate text-[11.5px] font-bold text-[#7D8796]">{slotOf(s.players, lead) + 1}P {people.crit(lead).name}</p>
        </div>
      </div>
      {me && (
        <div className="grid grid-cols-2 gap-1.5">
          {stats.map(x => (
            <div key={x.k} className={`${st.stat} flex flex-col px-2.5 py-2`}>
              <span className={`${st.statLabel} text-[11px]`}>{x.k}</span>
              <span className={`${st.statValue} text-[18px] leading-tight`}>{x.v}</span>
              {x.sub && (typeof x.sub === 'string' ? <span className="text-[10px] font-bold text-[#A7B0BD]">{x.sub}</span> : x.sub)}
            </div>
          ))}
        </div>
      )}
      {/* 방금 일어난 일 한 줄 — 판 창을 안 열어도 상대 움직임이 보이게(실시간) */}
      {!over && s.log.length > 1 && <p key={s.log.length} className={`${st.pop} truncate rounded-lg bg-[#EEF1F5] px-2.5 py-1.5 text-[11.5px] font-bold text-[#566173]`}>{s.log[s.log.length - 1].text}</p>}
      {me && !me.out && me.skip > 0 && !over && <p className="text-center text-[12px] font-bold text-[#24324F]">💤 {why === 'vacation' ? '연차' : why === 'night' ? '야근' : '쉼'} — 내 다음 차례는 한 번 쉬어요</p>}
      <button type="button" onClick={onOpen} className={`${st.btn} self-center px-9 py-3 text-[18px]`}>
        {over ? '결과 보기' : myTurn ? '플레이하기' : '판 보기'}<span aria-hidden className="text-[#D9B878]">›</span>
      </button>
    </div>
  )
}

// 판 창 — Esc·바깥 클릭·✕로 닫기. 남색 머리줄(EGNIS · 사내 미니게임 · 이그니스 부동산게임 · 방제)
export function CompanyBoardModal({ open, onClose, children, title, sub }: { open: boolean; onClose: () => void; children: React.ReactNode; title?: string; sub?: string }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  const room = [title ? `「${title}」` : '', sub ?? ''].filter(Boolean).join(' · ')
  return (
    // 휴대폰: 화면 전체(여백·둥근 모서리 없이), 넓은 화면: 가운데 창
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0F1728]/60 sm:p-3" onMouseDown={onClose}>
      <div className={`${st.root} ${st.shell} relative flex h-full w-full max-w-[1320px] flex-col overflow-hidden shadow-2xl sm:h-auto sm:max-h-full sm:rounded-2xl`} onMouseDown={e => e.stopPropagation()}>
        <header className={`${st.header} flex shrink-0 items-center gap-3 px-3 py-2 sm:px-5 sm:py-2.5`}>
          <span className={`${st.wordmark} hidden text-[17px] sm:inline`}>EGNIS</span>
          <span className={`${st.headSep} hidden sm:block`} />
          <span className="hidden shrink-0 text-[13px] font-bold opacity-80 sm:inline">사내 미니게임</span>
          <span className={`${st.headSep} hidden sm:block`} />
          <DieGlyph size={24} />
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="truncate text-[17px] font-black sm:text-[19px]">이그니스 부동산게임</span>
            {room && <span className="truncate text-[11.5px] font-bold text-[#D9B878] md:hidden">{room}</span>}
          </span>
          {title && <span className="hidden max-w-[40%] shrink truncate rounded-lg border border-[rgba(197,160,100,.55)] px-3 py-1 text-[13px] font-bold md:inline">
            <b className="text-[#D9B878]">{title}</b>{sub ? <span className="opacity-75"> · {sub}</span> : null}
          </span>}
          <button type="button" onClick={onClose} aria-label="닫기" className={`${st.headBtn} h-9 w-9 shrink-0 text-[16px]`}>✕</button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3 pb-6 pt-3 sm:px-4 sm:pt-4">{children}</div>
      </div>
    </div>
  )
}

export { MAX_LEVEL }
