'use client'

// 퇴근길 미니게임 화면 — 무대(1080×320) 위에 겹쳐 뜨는 캔버스. 로직은 lib/commuteMini.ts.
// 준비(규칙 + 시작/광장으로) → 진행(Esc = 포기 = 실패) → 결과(한 번 더 / 광장으로). 끝나는 순간 onEnd로 기록.
// 키는 window capture 단계에서 먼저 받아 막는다(아래 무대가 걷거나 점프하지 않게).
// 터치·마우스: 하이로우는 화면 왼쪽/오른쪽, 도시 찍기는 지도 클릭, 나머지는 누르고 있기 = Space 꾹.

import { useEffect, useRef, useState } from 'react'
import {
  COFFEE, GEO, HILO, MINI_INFO, cardName, explainGuess, NUN, NUN_STAGES, SLOT, createMini, geoToXY, nearXY,
  type Card, type Clock, type Coffee, type Geo, type GeoView, type HiLo, type MiniEnd, type MiniGame, type MiniKind, type Nunchi, type Slot,
} from '@/lib/commuteMini'
import { H, W } from '@/lib/playground'
import { COUNTRIES } from '@/lib/worldLand'
import { admin1, loadAdmin1 } from '@/lib/admin1'
// 나라마다 경도 범위(한 번만 계산) — 날짜변경선 너머 복사본을 고를 때 쓴다
const lonBounds = (pts: [number, number][]): [number, number] => pts.reduce<[number, number]>((b, [lon]) => [Math.min(b[0], lon), Math.max(b[1], lon)], [Infinity, -Infinity])
const C_BOUNDS = COUNTRIES.map(c => c.rings.map(lonBounds).reduce<[number, number]>((a, b) => [Math.min(a[0], b[0]), Math.max(a[1], b[1])], [Infinity, -Infinity]))
// 나라 색 5가지(파스텔, 보라 없음) — 이웃 나라끼리 다르게 칠해져 있다
const C_FILL = ['#F6DFA4', '#B9E0C2', '#F8C3A6', '#D6E8A2', '#F5B8B8']

type Phase = 'ready' | 'play' | 'done'

// 퇴근길 건물에 들어가면 바로 이 창(2026-11-30): 준비 → 진행 → 결과(한 번 더 / 광장으로).
// practice = 기록 안 남는 연습(이미 칼퇴했거나 기회를 다 쓴 날). 기록은 부모(onEnd)가 맡는다.
export default function CommuteMini({ kind, seed, practice, notice, chancesLeft, autoStart, onEnd, onAgain, onExit }: {
  kind: MiniKind
  seed: number
  practice: boolean
  notice?: string | null
  chancesLeft: number // 이번 판 기록이 반영된 뒤 남은 기회(무제한이면 큰 수)
  autoStart?: boolean
  onEnd: (end: MiniEnd) => void
  onAgain: (practice: boolean) => void
  onExit: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<MiniGame | null>(null)
  const [phase, setPhase] = useState<Phase>(autoStart ? 'play' : 'ready')
  const phaseRef = useRef<Phase>(phase)
  const [end, setEnd] = useState<MiniEnd | null>(null)
  const cbRef = useRef({ onEnd, onAgain, onExit })
  useEffect(() => { cbRef.current = { onEnd, onAgain, onExit } })
  // 결과 화면에서 고를 수 있는 것
  const again = end
    ? practice ? { label: '연습 한 판 더', practice: true }
      : !end.win && chancesLeft > 0 ? { label: `한 번 더 (남은 기회 ${chancesLeft > 99 ? '∞' : chancesLeft})`, practice: false }
        : { label: '연습 한 판 (기록 안 남음)', practice: true }
    : null
  const againRef = useRef(again)
  useEffect(() => { againRef.current = again })

  const start = () => {
    if (phaseRef.current !== 'ready') return
    gameRef.current = createMini(kind, seed)
    phaseRef.current = 'play'
    setPhase('play')
  }

  // 키
  useEffect(() => {
    const map = (e: KeyboardEvent) => (e.code === 'Space' || e.key === ' ' ? 'space' : e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : null)
    function down(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopImmediatePropagation()
        if (phaseRef.current === 'play') { if (gameRef.current && !gameRef.current.end) gameRef.current.end = { win: false, label: '🏳', text: '🏳 포기 — 오늘은 야근…' } }
        else cbRef.current.onExit()
        return
      }
      const k = map(e)
      if (!k && e.key !== 'ArrowUp' && e.key !== 'ArrowDown' && e.key !== 'Enter') return
      e.preventDefault(); e.stopImmediatePropagation()
      if (e.repeat) return
      const go = k === 'space' || e.key === 'Enter'
      if (phaseRef.current === 'ready') { if (go) start(); return }
      if (phaseRef.current === 'done') { const a = againRef.current; if (go && a) cbRef.current.onAgain(a.practice); return }
      if (k && phaseRef.current === 'play') gameRef.current?.key(k, true)
    }
    function up(e: KeyboardEvent) {
      const k = map(e)
      if (!k) return
      e.stopImmediatePropagation()
      if (phaseRef.current === 'play') gameRef.current?.key(k, false)
    }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up, true)
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 루프
  useEffect(() => {
    if (phase !== 'play') return
    if (!gameRef.current) gameRef.current = createMini(kind, seed) // autoStart
    let raf = 0
    let last = performance.now()
    let doneAt = 0
    const frame = (now: number) => {
      const g = gameRef.current
      const cv = canvasRef.current
      if (!g || !cv) return
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      g.step(dt)
      const ctx = cv.getContext('2d')
      if (ctx) draw(ctx, g)
      if (g.end && !doneAt) { doneAt = now; setEnd(g.end); cbRef.current.onEnd(g.end) }
      if (doneAt && now - doneAt > 1300) { phaseRef.current = 'done'; setPhase('done'); return }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [phase, kind, seed])

  const toLocal = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }
  }
  // 지도 게임(pan 있음): 누르고 6px 넘게 움직이면 끌기, 아니면 뗄 때 클릭
  const dragRef = useRef<{ x: number; y: number; lx: number; ly: number; moved: boolean } | null>(null)
  const onDown = (e: React.PointerEvent) => {
    e.stopPropagation()
    if (phaseRef.current === 'ready') { start(); return }
    const g = gameRef.current
    if (!g || phaseRef.current !== 'play') return
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
    const p = toLocal(e)
    if (g.pan) dragRef.current = { x: p.x, y: p.y, lx: p.x, ly: p.y, moved: false }
    else if (g.click) g.click(p.x, p.y)
    else g.key('space', true)
  }
  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current, g = gameRef.current
    if (!d || !g?.pan) return
    const p = toLocal(e)
    if (!d.moved && Math.hypot(p.x - d.x, p.y - d.y) > 6) d.moved = true
    if (d.moved) { g.pan(p.x - d.lx, p.y - d.ly); d.lx = p.x; d.ly = p.y }
  }
  const onUp = (e: React.PointerEvent) => {
    e.stopPropagation()
    const g = gameRef.current
    const d = dragRef.current
    dragRef.current = null
    if (!g || phaseRef.current !== 'play') return
    if (g.pan) { if (d && !d.moved) g.click?.(d.x, d.y) }
    else if (!g.click) g.key('space', false)
  }
  // 휠 = 확대·축소(페이지가 같이 굴러가지 않게 passive:false로 직접 단다)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const g = gameRef.current
      if (!g?.zoom || phaseRef.current !== 'play') return
      e.preventDefault()
      const r = canvasRef.current!.getBoundingClientRect()
      g.zoom(Math.exp(-e.deltaY * 0.0015), ((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])
  const zoomBtn = (f: number) => { const g = gameRef.current; g?.zoom?.(f, GEO.MAP.x + GEO.MAP.w / 2, GEO.MAP.y + GEO.MAP.h / 2) }
  const stop = (e: React.PointerEvent) => e.stopPropagation()
  const title = end ? (end.win ? (practice ? '🎉 성공! (연습)' : '☀️ 칼퇴 성공!') : '🌙 실패') : ''

  const info = MINI_INFO[kind]
  return (
    <div ref={rootRef} className="absolute inset-0 z-30 select-none bg-slate-950" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} style={{ touchAction: 'none' }}>
      <canvas ref={canvasRef} width={W * 2} height={H * 2} className="absolute inset-0 h-full w-full" />
      {kind === 'geo' && phase === 'play' && !end && (
        <div className="absolute flex flex-col gap-1" style={{ right: `${((W - GEO.MAP.x - GEO.MAP.w + 10) / W) * 100}%`, top: `${((GEO.MAP.y + 10) / H) * 100}%` }}>
          {[['+', 1.6], ['−', 1 / 1.6]].map(([l, f]) => (
            <button key={l as string} type="button" onPointerDown={stop} onClick={() => zoomBtn(f as number)}
              className="h-8 w-8 rounded-lg bg-white/90 text-[18px] font-black leading-none text-slate-900 shadow">{l}</button>
          ))}
        </div>
      )}
      {phase === 'ready' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 text-center text-white">
          <p className="text-[12px] font-bold text-amber-300">
            🏢 오늘의 퇴근길{practice && <span className="ml-1.5 rounded-full bg-sky-500/30 px-2 py-0.5 text-sky-200">연습 — 기록 안 남음</span>}
          </p>
          <p className="text-[28px] font-extrabold leading-tight">{info.title}</p>
          {notice && <p className="rounded-lg bg-white/10 px-3 py-1 text-[13px] font-semibold text-amber-200">{notice}</p>}
          <ul className="max-w-[700px] space-y-0.5 text-[14px] text-slate-200">
            {info.rule.split(' · ').map(line => <li key={line}>• {line}</li>)}
          </ul>
          <p className="text-[13px] font-semibold text-amber-300">{info.keys}</p>
          <div className="mt-1 flex gap-2">
            <button type="button" onPointerDown={stop} onClick={start} className="rounded-full bg-white px-5 py-1.5 text-[14px] font-bold text-slate-900">시작 (Space)</button>
            <button type="button" onPointerDown={stop} onClick={() => onExit()} className="rounded-full bg-white/15 px-4 py-1.5 text-[13px] font-semibold text-white">광장으로 (Esc)</button>
          </div>
          {!practice && <p className="text-[11px] text-slate-400">시작 전에 나가면 기회를 안 써요 · 남은 기회 {chancesLeft > 99 ? '∞' : chancesLeft}</p>}
        </div>
      )}
      {end && phase === 'play' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center">
          <div className={`max-w-[760px] rounded-2xl px-6 py-3 text-center shadow-2xl ${end.win ? 'bg-amber-300 text-slate-900' : 'bg-slate-900/95 text-white'}`}>
            <p className="text-[22px] font-extrabold">{title}</p>
            <p className="text-[14px] font-semibold">{end.text}</p>
          </div>
        </div>
      )}
      {end && phase === 'done' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/85 text-center text-white">
          <p className="text-[30px] font-extrabold">{title}</p>
          <p className="max-w-[760px] text-[15px] font-semibold text-slate-100">{end.text}</p>
          {!practice && !end.win && chancesLeft <= 0 && <p className="text-[13px] text-amber-200">오늘 기회를 다 썼어요 — 야근 확정 🌙</p>}
          {!practice && end.win && <p className="text-[13px] text-amber-200">광장 소식에 올라갔어요</p>}
          <div className="mt-2 flex gap-2">
            {again && <button type="button" onPointerDown={stop} onClick={() => onAgain(again.practice)} className="rounded-full bg-white px-5 py-1.5 text-[14px] font-bold text-slate-900">{again.label} (Space)</button>}
            <button type="button" onPointerDown={stop} onClick={() => onExit()} className="rounded-full bg-white/15 px-4 py-1.5 text-[13px] font-semibold text-white">광장으로 (Esc)</button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── 그리기 ──────────────────────────────────────────────────────────
function draw(ctx: CanvasRenderingContext2D, g: MiniGame) {
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.clearRect(0, 0, W, H)
  if (g.kind === 'clock') drawClock(ctx, g as Clock)
  else if (g.kind === 'nunchi') drawNunchi(ctx, g as Nunchi)
  else if (g.kind === 'slot') drawSlot(ctx, g as Slot)
  else if (g.kind === 'coffee') drawCoffee(ctx, g as Coffee)
  else if (g.kind === 'hilo') drawHiLo(ctx, g as HiLo)
  else drawGeo(ctx, g as Geo)
  if (g.flash && g.t - g.flash.at < 1.1 && !g.end) {
    ctx.globalAlpha = Math.min(1, 1.6 - (g.t - g.flash.at))
    pill(ctx, W / 2, 24, g.flash.text, '#0F172A', '#FDE68A', 15)
    ctx.globalAlpha = 1
  }
}

const FONT = 'Pretendard, system-ui, sans-serif'
function pill(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, bg: string, fg: string, size = 14) {
  ctx.font = `800 ${size}px ${FONT}`
  const w = ctx.measureText(text).width + 24
  ctx.fillStyle = bg
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - size, w, size * 2, size); ctx.fill()
  ctx.fillStyle = fg
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y + 1)
}
function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.fillStyle = fill
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill()
}
function emoji(ctx: CanvasRenderingContext2D, e: string, x: number, y: number, size: number) {
  ctx.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(e, x, y)
}
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`
  ctx.fillStyle = color
  ctx.textAlign = align; ctx.textBaseline = 'middle'
  ctx.fillText(s, x, y)
}

function drawClock(ctx: CanvasRenderingContext2D, c: Clock) {
  ctx.fillStyle = '#0F172A'; ctx.fillRect(0, 0, W, H)
  box(ctx, 300, 50, 480, 190, 24, '#1E293B')
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 4; ctx.stroke()
  const hidden = c.hidden()
  const l = c.label()
  ctx.font = '800 72px ui-monospace, Menlo, Consolas, monospace'
  ctx.fillStyle = c.end ? (c.end.win ? '#FDE047' : '#F87171') : hidden ? '#475569' : '#34D399'
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(hidden ? '??:??:??.??' : `${l.hm}:${l.s}`, W / 2, 140)
  text(ctx, hidden ? '숫자가 가려졌다 — 마음속으로 세기' : '18:00:00 에 Space', W / 2, 206, 14, '#94A3B8', 'center')
  text(ctx, '🎯 18:00:00.00', W / 2, 276, 15, '#FDE68A', 'center', 800)
}

function drawNunchi(ctx: CanvasRenderingContext2D, n: Nunchi) {
  const look = n.end && !n.end.win ? 'look' : n.look()
  ctx.fillStyle = '#E2E8F0'; ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#CBD5E1'; ctx.fillRect(0, 230, W, H)
  // 문(오른쪽)
  box(ctx, 930, 70, 100, 160, 6, '#92400E'); emoji(ctx, '🚪', 980, 150, 60)
  text(ctx, 'EXIT', 980, 60, 12, '#16A34A', 'center', 900)
  // 팀장님 자리(왼쪽)
  // 모니터 볼 땐 모니터 뒤(얼굴만 빼꼼), 돌아보면 옆으로 나와 이쪽을 본다
  if (look !== 'look') emoji(ctx, look === 'warn' ? '🤨' : '🧑‍💼', 215, 112, 54)
  box(ctx, 120, 160, 200, 70, 6, '#64748B')
  box(ctx, 160, 118, 110, 46, 6, '#0F172A')
  ctx.fillStyle = '#38BDF8'; ctx.globalAlpha = 0.5; ctx.fillRect(166, 122, 98, 36); ctx.globalAlpha = 1
  if (look === 'look') emoji(ctx, '😠', 300, 128, 58)
  if (look === 'warn') pill(ctx, 250, 72, '흠?', '#F59E0B', '#0F172A', 14)
  if (look === 'look') pill(ctx, 290, 72, '👀 …', '#DC2626', '#fff', 14)
  text(ctx, '팀장님', 220, 250, 12, '#334155', 'center', 800)
  // 나(가운데 → 문 쪽으로)
  const p = n.progress / NUN.STAGES
  const x = 470 + p * 380
  const standing = n.progress > 0.05
  emoji(ctx, n.holding ? '🚶' : standing ? '🧍' : '🪑', x, standing ? 190 : 200, standing ? 58 : 50)
  if (n.progress >= 1) emoji(ctx, '🎒', x + 22, 200, 24)
  text(ctx, '나', x, 238, 12, '#0F172A', 'center', 900)
  // 단계 막대
  for (let i = 0; i < NUN.STAGES; i++) {
    const k = Math.max(0, Math.min(1, n.progress - i))
    box(ctx, 380 + i * 170, 276, 160, 14, 7, '#94A3B8')
    if (k > 0) box(ctx, 380 + i * 170, 276, 160 * k, 14, 7, '#16A34A')
    text(ctx, NUN_STAGES[i], 460 + i * 170, 302, 12, '#0F172A', 'center', 800)
  }
  text(ctx, `${Math.max(0, NUN.DUR - n.t).toFixed(1)}초`, W - 20, 24, 15, '#0F172A', 'right', 800)
  text(ctx, 'Space 꾹 = 움직이기 · 팀장님이 돌아보면 손 떼기', 20, 24, 12, '#475569')
}

function drawSlot(ctx: CanvasRenderingContext2D, s: Slot) {
  ctx.fillStyle = '#450A0A'; ctx.fillRect(0, 0, W, H)
  box(ctx, 250, 40, 580, 230, 28, '#B91C1C')
  box(ctx, 270, 60, 540, 40, 12, '#F59E0B')
  text(ctx, '🎰 목표  1 8 : 0 0', W / 2, 81, 18, '#450A0A', 'center', 900)
  const xs = [300, 410, 570, 680]
  for (let i = 0; i < 4; i++) {
    const x = xs[i]
    box(ctx, x, 116, 100, 120, 14, '#F8FAFC')
    ctx.save(); ctx.beginPath(); ctx.rect(x, 116, 100, 120); ctx.clip()
    const stopped = i < s.stopped.length
    const v = stopped ? s.stopped[i] : s.reel(i)
    const base = Math.floor(v), frac = stopped ? 0 : v - base
    for (let k = -1; k <= 2; k++) {
      const d = (base + k + 10) % 10
      const yy = 176 + (k - frac + (stopped ? 0 : 0.5)) * 80 // 숫자가 아래에서 위로 — 지금 숫자가 칸 가운데를 지나는 동안이 '그 숫자'
      ctx.globalAlpha = k === 0 ? 1 : 0.3
      text(ctx, String(d), x + 50, yy, 70, stopped ? (d === SLOT.TARGET[i] ? '#16A34A' : '#DC2626') : '#0F172A', 'center', 900)
    }
    ctx.globalAlpha = 1
    ctx.restore()
    if (i === s.stopped.length && !s.end) { ctx.strokeStyle = '#FDE047'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(x - 4, 112, 108, 128, 16); ctx.stroke() }
  }
  text(ctx, ':', 540, 172, 60, '#FDE68A', 'center', 900)
  text(ctx, 'Space = 노란 칸 멈추기', W / 2, 296, 13, '#FECACA', 'center', 800)
}

function drawCoffee(ctx: CanvasRenderingContext2D, c: Coffee) {
  ctx.fillStyle = '#1C1917'; ctx.fillRect(0, 0, W, H)
  // 머신
  box(ctx, 430, 6, 220, 64, 12, '#57534E')
  box(ctx, 525, 68, 30, 18, 4, '#292524')
  if (c.pouring) { ctx.fillStyle = '#7C2D12'; ctx.fillRect(536, 86, 8, Math.max(0, 268 - 86 - (c.fill / 100) * 150)) }
  // 컵(아래 236, 높이 150)
  const cupX = 470, cupW = 140, cupTop = 118, cupH = 150
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(cupX, cupTop, cupW, cupH)
  const f = Math.min(1.04, c.fill / 100)
  const surface = cupTop + cupH - f * cupH
  ctx.fillStyle = '#78350F'; ctx.fillRect(cupX, surface, cupW, cupTop + cupH - surface)
  if (c.releaseAt !== null || c.pouring) { ctx.fillStyle = '#FDE68A'; ctx.globalAlpha = 0.65; ctx.fillRect(cupX, surface - 5, cupW, 6); ctx.globalAlpha = 1 }
  ctx.strokeStyle = '#E7E5E4'; ctx.lineWidth = 4
  ctx.beginPath(); ctx.moveTo(cupX, cupTop - 6); ctx.lineTo(cupX, cupTop + cupH); ctx.lineTo(cupX + cupW, cupTop + cupH); ctx.lineTo(cupX + cupW, cupTop - 6); ctx.stroke()
  ctx.beginPath(); ctx.arc(cupX + cupW + 18, cupTop + 60, 24, -Math.PI / 2, Math.PI / 2); ctx.stroke()
  // 목표 구간 92~100
  const y100 = cupTop, y92 = cupTop + cupH * (1 - COFFEE.MIN / 100)
  ctx.fillStyle = 'rgba(34,197,94,0.25)'; ctx.fillRect(cupX - 30, y100, 24, y92 - y100)
  text(ctx, `${COFFEE.MIN}~100%`, cupX - 36, (y100 + y92) / 2, 12, '#86EFAC', 'right', 800)
  ctx.fillStyle = '#F8FAFC'; ctx.fillRect(cupX + cupW + 6, cupTop - 1, 18, 2)
  text(ctx, '넘침', cupX + cupW + 28, cupTop, 11, '#FCA5A5', 'left', 800)
  text(ctx, `${Math.round(c.fill)}%`, 820, 160, 44, c.fill > 100 ? '#F87171' : c.fill >= COFFEE.MIN ? '#86EFAC' : '#F5F5F4', 'center', 900)
  text(ctx, c.poured ? '거품이 올라오는 중…' : c.pouring ? '따르는 중 — 떼면 거품이 조금 더 올라와요' : 'Space 꾹 = 따르기 (한 번만)', W / 2, 302, 13, '#D6D3D1', 'center', 800)
}

const LETTER_COL = ['#2563EB', '#16A34A', '#DC2626'] // a 파랑 · b 초록 · c 빨강
function drawCard(ctx: CanvasRenderingContext2D, x: number, y: number, c: Card | null, scaleX = 1) {
  const w = 110, h = 150
  ctx.save(); ctx.translate(x, y); ctx.scale(Math.max(0.02, scaleX), 1)
  box(ctx, -w / 2, -h / 2, w, h, 12, c ? '#F8FAFC' : '#1D4ED8')
  if (c) {
    const col = LETTER_COL[c.l]
    text(ctx, cardName(c), 0, -6, 50, col, 'center', 900)
    text(ctx, ['a 낮은 줄', 'b 중간 줄', 'c 높은 줄'][c.l], 0, 46, 12, col, 'center', 800)
  } else {
    ctx.strokeStyle = '#93C5FD'; ctx.lineWidth = 3; ctx.strokeRect(-w / 2 + 10, -h / 2 + 10, w - 20, h - 20)
    text(ctx, '?', 0, 0, 44, '#BFDBFE', 'center', 900)
  }
  ctx.restore()
}
function drawHiLo(ctx: CanvasRenderingContext2D, h: HiLo) {
  ctx.fillStyle = '#14532D'; ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#166534'; ctx.beginPath(); ctx.ellipse(W / 2, 160, 420, 140, 0, 0, Math.PI * 2); ctx.fill()
  const revealing = h.revealAt !== null
  const k = revealing ? Math.min(1, (h.t - h.revealAt!) / 0.3) : 0
  drawCard(ctx, 440, 150, h.base)
  text(ctx, '기준 카드', 440, 238, 12, '#FDE68A', 'center', 900)
  // 다음 카드: 고르면 뒤집힌다
  drawCard(ctx, 640, 150, revealing && k >= 0.5 ? h.next : null, revealing ? Math.abs(1 - 2 * k) : 1)
  text(ctx, '다음 카드', 640, 238, 12, '#BBF7D0', 'center', 800)
  const bn = cardName(h.base)
  if (!revealing && !h.end) {
    text(ctx, '← 낮다', 140, 136, 26, '#FDE68A', 'center', 900)
    text(ctx, `${bn}보다 낮은 카드`, 140, 166, 12, '#BBF7D0', 'center', 700)
    text(ctx, '높다 →', W - 140, 136, 26, '#FDE68A', 'center', 900)
    text(ctx, `${bn}보다 높은 카드`, W - 140, 166, 12, '#BBF7D0', 'center', 700)
    // 3초 막대
    const left = h.left() ?? 0
    box(ctx, W / 2 - 160, 52, 320, 10, 5, 'rgba(255,255,255,0.2)')
    box(ctx, W / 2 - 160, 52, 320 * (left / HILO.TIME), 10, 5, left < 1 ? '#F87171' : '#FDE047')
    text(ctx, `${left.toFixed(1)}초`, W / 2 + 172, 57, 12, '#F0FDF4', 'left', 800)
  }
  // 이번 판 설명(답 보여 주는 동안)
  const last = h.last
  if (revealing && last) {
    const ex = explainGuess(last)
    const col = last.ok ? '#16A34A' : '#DC2626'
    box(ctx, W / 2 - 360, 6, 720, 54, 12, 'rgba(255,255,255,0.96)')
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(W / 2 - 360, 6, 8, 54, [12, 0, 0, 12]); ctx.fill()
    text(ctx, ex.head, W / 2 - 342, 22, 14, col, 'left', 900)
    text(ctx, ex.body, W / 2 - 342, 45, 13, '#0F172A', 'left', 700)
  } else if (!h.end) {
    text(ctx, `${h.round + 1}판 / ${HILO.ROUNDS}판 — 다음 카드가 ${bn}보다 높을까, 낮을까?`, W / 2, 28, 15, '#F0FDF4', 'center', 800)
  }
  // 판별 결과
  for (let i = 0; i < HILO.ROUNDS; i++) {
    const r = h.results[i]
    ctx.fillStyle = !r ? 'rgba(255,255,255,0.25)' : r.ok ? '#22C55E' : '#EF4444'
    ctx.beginPath(); ctx.arc(150 - (HILO.ROUNDS - 1) * 12 + i * 24, 222, 8, 0, Math.PI * 2); ctx.fill()
  }
  text(ctx, `정답 ${h.score}/${HILO.ROUNDS} (${HILO.PASS}판 이상 = 칼퇴)`, 150, 242, 11, '#BBF7D0', 'center', 800)
  // 규칙 2줄(게임 중에도 계속)
  ctx.fillStyle = 'rgba(5,46,22,0.8)'; ctx.fillRect(0, 262, W, 58)
  text(ctx, '카드 순서(낮음 → 높음):  a1 < a2 < … < a9  <  b1 < … < b9  <  c1 < … < c9   ·   알파벳 먼저(c > b > a), 알파벳이 같으면 숫자', W / 2, 280, 12, '#F0FDF4', 'center', 800)
  text(ctx, '예) b2는 a9보다 높다 (알파벳 b > a) · c3은 c7보다 낮다 (같은 c라서 숫자 3 < 7)', W / 2, 303, 12, '#FDE68A', 'center', 700)
}

// 지도 바탕(바다·나라·시도 선·이름)은 보기가 바뀔 때만 다시 그려 두고, 매 프레임엔 복사만 — 끌거나 확대할 때 안 버벅이게
let mapCache: { key: string; cv: HTMLCanvasElement } | null = null
const C_LAT = COUNTRIES.map(c => c.rings.reduce<[number, number]>((b, r) => r.reduce<[number, number]>((bb, [, lat]) => [Math.min(bb[0], lat), Math.max(bb[1], lat)], b), [Infinity, -Infinity]))
function drawMapLayer(ctx: CanvasRenderingContext2D, v: GeoView) {
  const m = GEO.MAP
  ctx.clearRect(0, 0, W, H)
  box(ctx, m.x, m.y, m.w, m.h, 8, '#BFE0F2') // 바다
  ctx.save(); ctx.beginPath(); ctx.rect(m.x, m.y, m.w, m.h); ctx.clip()
  // 날짜변경선 너머까지 — 실제 경도 범위가 화면에 걸치는 ±360 복사본만, 위도도 화면 밖이면 건너뜀
  const vl = v.lon0 - v.lonSpan / 2, vr = v.lon0 + v.lonSpan / 2
  const vb = v.lat0 - v.latSpan / 2, vt = v.lat0 + v.latSpan / 2
  const shiftsOf = (minLon: number, maxLon: number) => [-720, -360, 0, 360, 720].filter(k => maxLon + k >= vl && minLon + k <= vr)
  const ppd = m.w / v.lonSpan // 1도당 픽셀
  ctx.lineJoin = 'round'
  ctx.lineWidth = v.lonSpan > 200 ? 0.6 : 1
  ctx.strokeStyle = '#FFFFFF'
  COUNTRIES.forEach((c, ci) => {
    if (C_LAT[ci][1] < vb || C_LAT[ci][0] > vt) return
    for (const shift of shiftsOf(C_BOUNDS[ci][0], C_BOUNDS[ci][1])) {
      ctx.beginPath()
      for (const ring of c.rings) ring.forEach(([lon, lat], i) => { const p = geoToXY(lat, lon, v, shift); if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y) })
      ctx.fillStyle = C_FILL[c.c]
      ctx.fill(); ctx.stroke()
    }
  })
  // 시·도/주 경계 — 나라 경계보다 얇고 옅게, 어느 정도 확대했을 때만(세계 전체 보기에선 너무 빽빽)
  const adm = admin1()
  if (adm && v.lonSpan <= 150) {
    ctx.lineWidth = v.lonSpan > 80 ? 0.5 : v.lonSpan > 30 ? 0.8 : 1.1
    ctx.strokeStyle = v.lonSpan > 30 ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.9)'
    ctx.beginPath()
    for (const r of adm) {
      if (r.maxLat < vb || r.minLat > vt) continue
      for (const shift of shiftsOf(r.minLon, r.maxLon)) {
        for (let i = 0; i < r.pts.length; i += 2) {
          const p = geoToXY(r.pts[i + 1], r.pts[i], v, shift)
          if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y)
        }
        ctx.closePath()
      }
    }
    ctx.stroke()
  }
  // 한글 나라 이름 — 화면에서 충분히 큰 나라만(확대할수록 더 많이)
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  COUNTRIES.forEach((c, ci) => {
    if (!c.ko || !c.at) return
    const px = Math.sqrt(c.size) * ppd
    if (px < 46) return
    for (const shift of shiftsOf(C_BOUNDS[ci][0], C_BOUNDS[ci][1])) {
      const p = geoToXY(c.at[1], c.at[0], v, shift)
      if (p.x < m.x + 10 || p.x > m.x + m.w - 10) continue
      const fs = Math.max(10, Math.min(15, px / 9))
      ctx.font = `800 ${fs}px ${FONT}`
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.strokeText(c.ko, p.x, p.y)
      ctx.fillStyle = '#475569'; ctx.fillText(c.ko, p.x, p.y)
    }
  })
  ctx.restore()
  ctx.lineWidth = 1
}
function drawGeo(ctx: CanvasRenderingContext2D, g: Geo) {
  const m = GEO.MAP
  const v = g.view
  loadAdmin1(() => { mapCache = null })
  ctx.fillStyle = '#0B1220'; ctx.fillRect(0, 0, W, H)
  const key = `${v.lon0.toFixed(4)}|${v.lat0.toFixed(4)}|${v.lonSpan.toFixed(4)}|${admin1() ? 1 : 0}`
  if (!mapCache || mapCache.key !== key) {
    const cv = mapCache?.cv ?? document.createElement('canvas')
    cv.width = W * 2; cv.height = H * 2
    const c2 = cv.getContext('2d')!
    c2.setTransform(2, 0, 0, 2, 0, 0)
    drawMapLayer(c2, v)
    mapCache = { key, cv }
  }
  ctx.drawImage(mapCache.cv, 0, 0, W, H)
  ctx.save(); ctx.beginPath(); ctx.rect(m.x, m.y, m.w, m.h); ctx.clip()
  // 이번 판 답(판마다 리셋 — 지난 판 표시는 안 그림)
  const q = g.shownAt !== null ? g.last : null
  if (q) {
    const a = nearXY(q.lat, q.lon, v), b = nearXY(g.city.lat, g.city.lon, v)
    // 600km 원(정답 범위) — 밝은 지도 위라 진한 색으로
    const r = (GEO.KM / 111) * (m.w / v.lonSpan)
    ctx.fillStyle = 'rgba(37,99,235,0.10)'; ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = 'rgba(37,99,235,0.7)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.stroke()
    ctx.strokeStyle = '#1E293B'; ctx.setLineDash([5, 4]); ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([])
    const dot = (x: number, y: number, col: string) => { ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke() }
    dot(a.x, a.y, q.ok ? '#16A34A' : '#DC2626')
    dot(b.x, b.y, '#1D4ED8')
    ctx.font = `900 13px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
    ctx.lineWidth = 3.5; ctx.strokeStyle = '#fff'; ctx.strokeText(`📍 ${g.city.name}`, b.x + 10, b.y - 11)
    ctx.fillStyle = '#1E3A8A'; ctx.fillText(`📍 ${g.city.name}`, b.x + 10, b.y - 11)
  }
  ctx.restore()
  // 왼쪽 패널: 판·도시·판별 결과
  text(ctx, `${Math.min(g.round + 1, GEO.ROUNDS)}판 / ${GEO.ROUNDS}판`, 95, 40, 13, '#94A3B8', 'center', 800)
  text(ctx, '📍', 95, 80, 30, '#fff', 'center')
  text(ctx, g.city.name, 95, 118, g.city.name.length > 5 ? 17 : 23, '#F8FAFC', 'center', 900)
  if (q) text(ctx, `${Math.round(q.km).toLocaleString('ko-KR')}km ${q.ok ? '⭕' : '❌'}`, 95, 150, 15, q.ok ? '#86EFAC' : '#FCA5A5', 'center', 900)
  else { text(ctx, '휠 = 확대 · 끌기 = 이동', 95, 146, 11, '#94A3B8', 'center', 700); text(ctx, '클릭 = 여기!', 95, 162, 12, '#FDE68A', 'center', 800) }
  for (let i = 0; i < GEO.ROUNDS; i++) {
    const r = g.guesses[i]
    ctx.fillStyle = !r ? 'rgba(255,255,255,0.25)' : r.ok ? '#22C55E' : '#EF4444'
    ctx.beginPath(); ctx.arc(95 - (GEO.ROUNDS - 1) * 13 + i * 26, 190, 8, 0, Math.PI * 2); ctx.fill()
  }
  text(ctx, `${GEO.KM}km 안 = 정답`, 95, 216, 11, '#94A3B8', 'center', 700)
  text(ctx, `${GEO.PASS}판 이상 = 칼퇴`, 95, 234, 11, '#94A3B8', 'center', 700)
}
