// 퇴근길 미니게임(2026-11-30 사용자와 같이 고른 6종) — 무대의 부스 앞에서 Space를 누르면 뜨는 혼자 하는 짧은 게임.
// 공통 원칙: 버튼 하나·몇 초·결과가 숫자(자랑할 수 있게). 순수 로직만(화면은 components/playground/CommuteMini.tsx). 좌표 1080×320.
//
//  ⏱ clock  — 숫자가 가려지는 시계, 정확히 18:00:00에 Space (±0.12초)
//  👀 nunchi — 팀장님이 모니터 보는 동안 Space 꾹(일어서기→가방→문 3단계), 돌아볼 때 누르고 있으면 걸림
//  🎰 slot   — 숫자 4칸이 돌아가고 Space로 하나씩 멈춰 1·8·0·0 맞추기
//  ☕ coffee — Space 꾹 = 따르기, 떼도 거품이 조금 더 올라온다. 92~100%면 칼퇴, 넘치면 실패
//  🃏 hilo   — a1~c9 카드, 기준보다 높을지 낮을지 3초 안에 ←/→, 판마다 리셋 5판 중 4판
//  🌍 geo    — 도시 이름이 뜨면 세계지도를 휠 확대·끌기로 찾아 클릭, 판마다 600km 안 = 정답, 3판 중 2판

import { hashStr, mulberry32 } from '@/lib/playground'

export type MiniKind = 'clock' | 'nunchi' | 'slot' | 'coffee' | 'hilo' | 'geo'
export type MiniEnd = { win: boolean; label: string; text: string; news?: string }
export type MiniKey = 'space' | 'left' | 'right'

export interface MiniGame {
  readonly kind: MiniKind
  t: number
  end: MiniEnd | null
  flash: { text: string; at: number } | null // 잠깐 띄우는 말풍선(판정 결과 등)
  step(dt: number): void
  key(k: MiniKey, down: boolean): void
  click?(x: number, y: number): void
  // 지도처럼 끌어서 옮기기·휠 확대가 되는 게임(도시 찍기)
  pan?(dx: number, dy: number): void
  zoom?(factor: number, x: number, y: number): void
}

export function miniSeed(day: string, memberId: string, attempt: number, kind: MiniKind) {
  return hashStr(`${day}#${memberId}#${attempt}#${kind}#${Date.now() >> 12}`)
}

export function createMini(kind: MiniKind, seed: number): MiniGame {
  const rnd = mulberry32(seed)
  switch (kind) {
    case 'clock': return new Clock(rnd)
    case 'nunchi': return new Nunchi(rnd)
    case 'slot': return new Slot(rnd)
    case 'coffee': return new Coffee(rnd)
    case 'hilo': return new HiLo(rnd)
    case 'geo': return new Geo(rnd)
  }
}

const between = (rnd: () => number, a: number, b: number) => a + rnd() * (b - a)

// ── ⏱ 칼타이밍 ───────────────────────────────────────────────────────
// 17:59:55.00부터 실제 속도로 흐르는 시계. 1.6~3초 뒤부터 숫자가 가려진다. 18:00:00에 Space(±0.12초 칼퇴).
export const CLOCK = { START: 5, HIDE_MIN: 1.6, HIDE_MAX: 3.0, TOL: 0.12, GIVEUP: 7.2 }
export class Clock implements MiniGame {
  readonly kind = 'clock' as const
  t = 0; end: MiniEnd | null = null; flash: MiniGame['flash'] = null
  hideAt: number
  pressedAt: number | null = null
  constructor(rnd: () => number) { this.hideAt = between(rnd, CLOCK.HIDE_MIN, CLOCK.HIDE_MAX) }
  label(t = this.pressedAt ?? this.t) {
    const s = 55 + t
    return { hm: s >= 60 ? '18:00' : '17:59', s: (s >= 60 ? s - 60 : s).toFixed(2).padStart(5, '0') }
  }
  hidden() { return this.pressedAt === null && this.t >= this.hideAt }
  step(dt: number) {
    if (this.end) return
    this.t += dt
    if (this.pressedAt === null && this.t >= CLOCK.GIVEUP) {
      this.pressedAt = this.t
      this.end = { win: false, label: '⏱', text: '⏱ 18:00:02 — "잠깐 얘기 좀…"' }
    }
  }
  key(k: MiniKey, down: boolean) {
    if (k !== 'space' || !down || this.end || this.pressedAt !== null) return
    this.pressedAt = this.t
    const err = this.t - CLOCK.START
    const e = Math.abs(err).toFixed(2)
    if (Math.abs(err) <= CLOCK.TOL) this.end = { win: true, label: '⏱', text: `⏱ ${e}초 차이 — 칼퇴!`, news: `⏱ 칼타이밍 ${e}초 차이로` }
    else if (err < 0) this.end = { win: false, label: '⏱', text: `⏱ ${e}초 일찍 — 조기 퇴근 적발 🚨` }
    else this.end = { win: false, label: '⏱', text: `⏱ ${e}초 늦음 — 그새 메일이 왔다 📧` }
  }
}

// ── 👀 눈치 보고 일어나기 ─────────────────────────────────────────────
// 팀장님: 모니터 봄(1.2~3.2초) → "흠?"(0.35초, 4번에 1번은 페이크로 다시 모니터) → 돌아봄(0.9~1.6초) 반복.
// Space를 누르고 있는 동안만 단계가 차오른다(1단계 1.2초 — 첫 '모니터 봄'보다 길어서 처음부터 끝까지 꾹 누르기는 안 통함). 돌아본 지 0.12초 넘게 누르고 있으면 걸림(실패). 20초 제한.
export const NUN = { STAGE: 1.2, STAGES: 3, GRACE: 0.12, WARN: 0.35, DUR: 20 }
export const NUN_STAGES = ['🪑 슬쩍 일어서기', '🎒 가방 들기', '🚪 문 나서기']
export type Look = 'away' | 'warn' | 'look'
export class Nunchi implements MiniGame {
  readonly kind = 'nunchi' as const
  t = 0; end: MiniEnd | null = null; flash: MiniGame['flash'] = null
  plan: { look: Look; until: number }[] = []
  holding = false
  progress = 0 // 0 ~ STAGES
  constructor(rnd: () => number) {
    // 첫 구간은 넉넉히(시작하자마자 걸리지 않게)
    let t = between(rnd, 1.2, 2.2)
    this.plan.push({ look: 'away', until: t })
    while (t < NUN.DUR + 5) {
      const fake = rnd() < 0.25 && this.plan.length > 1 // 첫 번째는 진짜로 돌아본다
      t += NUN.WARN; this.plan.push({ look: 'warn', until: t })
      if (!fake) { t += between(rnd, 0.9, 1.6); this.plan.push({ look: 'look', until: t }) }
      t += between(rnd, 1.2, 3.2); this.plan.push({ look: 'away', until: t })
    }
  }
  seg(t = this.t) {
    let from = 0
    for (const p of this.plan) { if (t < p.until) return { look: p.look, from }; from = p.until }
    return { look: 'away' as Look, from }
  }
  look(t = this.t): Look { return this.seg(t).look }
  step(dt: number) {
    if (this.end) return
    this.t += dt
    const s = this.seg()
    if (this.holding) {
      if (s.look === 'look' && this.t - s.from > NUN.GRACE) {
        const where = NUN_STAGES[Math.min(NUN.STAGES - 1, Math.floor(this.progress))]
        this.end = { win: false, label: '👀', text: `👀 "어디 가?" — ${where} 하다 딱 걸림` }
        return
      }
      this.progress = Math.min(NUN.STAGES, this.progress + dt / NUN.STAGE)
      if (this.progress >= NUN.STAGES) {
        const tt = this.t.toFixed(1)
        this.end = { win: true, label: '👀', text: `🚪 ${tt}초 만에 몰래 탈출 — 칼퇴!`, news: `👀 ${tt}초 만에 몰래` }
        return
      }
    }
    if (this.t >= NUN.DUR) this.end = { win: false, label: '👀', text: '👀 눈치만 보다가 시간이 다 갔다' }
  }
  key(k: MiniKey, down: boolean) { if (k === 'space') this.holding = down }
}

// ── 🎰 퇴근 슬롯 ──────────────────────────────────────────────────────
// 숫자 4칸이 0→9 순서대로 돌아간다(칸마다 속도 다름, 왼쪽이 느림). Space = 지금 칸 멈춤. 목표 1·8·0·0, 4칸 다 맞으면 칼퇴.
export const SLOT = { TARGET: [1, 8, 0, 0], MS: [170, 140, 120, 100] }
export class Slot implements MiniGame {
  readonly kind = 'slot' as const
  t = 0; end: MiniEnd | null = null; flash: MiniGame['flash'] = null
  stopped: number[] = []
  offset: number[]
  constructor(rnd: () => number) { this.offset = SLOT.MS.map(() => rnd() * 10) }
  // i번째 칸이 지금 보여주는 숫자(소수 = 다음 숫자로 넘어가는 중)
  reel(i: number, t = this.t) { return (this.offset[i] + (t * 1000) / SLOT.MS[i]) % 10 }
  get hits() { return this.stopped.filter((d, i) => d === SLOT.TARGET[i]).length }
  step(dt: number) {
    if (this.end) return
    this.t += dt
    if (this.t > 30) this.end = { win: false, label: '🎰', text: '🎰 슬롯 앞에서 잠들었다' }
  }
  key(k: MiniKey, down: boolean) {
    if (k !== 'space' || !down || this.end) return
    const i = this.stopped.length
    const d = Math.floor(this.reel(i))
    this.stopped.push(d)
    this.flash = { text: d === SLOT.TARGET[i] ? `✔ ${d}` : `✘ ${d}`, at: this.t }
    if (this.stopped.length < 4) return
    const h = this.hits
    const s = this.stopped.join('')
    if (h === 4) this.end = { win: true, label: '🎰', text: '🎰 18:00 잭팟 — 칼퇴!', news: '🎰 퇴근 슬롯 18:00 잭팟으로' }
    else this.end = { win: false, label: '🎰', text: `🎰 ${s.slice(0, 2)}:${s.slice(2)} — 4칸 중 ${h}칸` }
  }
}

// ── ☕ 커피 따르기 ────────────────────────────────────────────────────
// Space 꾹 = 따르기(속도는 판마다 다르고 찰수록 빨라짐). 떼면 거품이 0.4초 동안 3~8% 더 올라온다.
// 최종 92~100% = 칼퇴, 100% 넘으면 넘침, 92% 미만은 "덜 찼다". 한 번만 따를 수 있다.
export const COFFEE = { MIN: 92, MAX: 100, FOAM_T: 0.4 }
export class Coffee implements MiniGame {
  readonly kind = 'coffee' as const
  t = 0; end: MiniEnd | null = null; flash: MiniGame['flash'] = null
  fill = 0 // %
  pouring = false
  poured = false // 한 번 뗐으면 끝
  releaseAt: number | null = null
  foam: number // 뗀 뒤 더 오를 양(%)
  speed: number // 처음 속도(%/초)
  constructor(rnd: () => number) {
    this.foam = between(rnd, 3, 8)
    this.speed = between(rnd, 26, 40) // 2~3초에 걸쳐 차오른다
  }
  step(dt: number) {
    if (this.end) return
    this.t += dt
    let settled = false
    if (this.pouring) {
      this.fill += this.speed * (1 + this.fill / 160) * dt
    } else if (this.releaseAt !== null) {
      const ease = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 2
      const k = (this.t - this.releaseAt) / COFFEE.FOAM_T
      this.fill += this.foam * (ease(k) - ease((this.t - dt - this.releaseAt) / COFFEE.FOAM_T))
      settled = k >= 1
    }
    if (this.fill > 100) { this.end = { win: false, label: '☕', text: '☕ 넘쳤다! 키보드에 커피… 오늘은 야근' }; return }
    if (settled) {
      const f = Math.round(this.fill)
      this.end = this.fill >= COFFEE.MIN
        ? { win: true, label: '☕', text: `☕ ${f}% — 완벽한 한 잔, 칼퇴!`, news: `☕ 커피 ${f}% 따르고` }
        : { win: false, label: '☕', text: `☕ ${f}% — 덜 찼다, 다시 내려야 한다` }
      return
    }
    if (!this.poured && !this.pouring && this.t > 15) this.end = { win: false, label: '☕', text: '☕ 커피 앞에서 멍때리다 끝' }
  }
  key(k: MiniKey, down: boolean) {
    if (k !== 'space' || this.end) return
    if (down && !this.poured && !this.pouring) this.pouring = true
    else if (!down && this.pouring) { this.pouring = false; this.poured = true; this.releaseAt = this.t }
  }
}

// ── 🃏 하이로우 ───────────────────────────────────────────────────────
// 2026-11-30 사용자 규칙: 카드 27장 a1~a9 · b1~b9 · c1~c9. 알파벳 먼저(c > b > a), 같으면 숫자. a1 제일 낮음, c9 제일 높음.
// 판마다 새 카드 두 장(이어받지 않음) → 기준 카드보다 다음 카드가 높을지 낮을지 3초 안에 ←/→. 틀려도 5판 끝까지, 4판 이상 맞히면 칼퇴.
export const HILO = { ROUNDS: 5, PASS: 4, TIME: 3, REVEAL: 1.5 }
export const LETTERS = ['a', 'b', 'c']
export type Card = { l: number; n: number } // l: 0=a 1=b 2=c, n: 1~9
export const cardValue = (c: Card) => c.l * 9 + c.n
export const cardName = (c: Card) => `${LETTERS[c.l]}${c.n}`
// 은/는 — 숫자를 읽는 소리 끝 받침 기준(일·삼·육·칠·팔 = 은, 이·사·오·구 = 는)
export const eunNeun = (n: number) => ([2, 4, 5, 9].includes(n % 10) ? '는' : '은')
export type HiLoGuess = { base: Card; next: Card; pick: 'hi' | 'lo' | null; ok: boolean }
// 왜 높은지/낮은지 한 줄
export function whyText(base: Card, next: Card) {
  const higher = cardValue(next) > cardValue(base)
  const nn = cardName(next), bn = cardName(base)
  const how = next.l !== base.l
    ? `알파벳이 다르면 알파벳만 비교: ${LETTERS[next.l]} ${next.l > base.l ? '>' : '<'} ${LETTERS[base.l]}`
    : `알파벳이 같으니 숫자 비교: ${next.n} ${next.n > base.n ? '>' : '<'} ${base.n}`
  return { higher, line: `${nn}${eunNeun(next.n)} ${bn}보다 ${higher ? '높다' : '낮다'} (${how}) → 정답은 ${higher ? "'높다'" : "'낮다'"}` }
}
export function explainGuess(g: HiLoGuess) {
  const w = whyText(g.base, g.next)
  const pick = g.pick === 'hi' ? "'높다'" : g.pick === 'lo' ? "'낮다'" : '없음(3초 지남)'
  return { head: g.ok ? `⭕ 정답! 내가 고른 것: ${pick}` : `❌ 오답 — 내가 고른 것: ${pick}`, body: w.line }
}
export class HiLo implements MiniGame {
  readonly kind = 'hilo' as const
  t = 0; end: MiniEnd | null = null; flash: MiniGame['flash'] = null
  round = 0 // 0부터, 지금 판
  base: Card
  next: Card
  askAt = 0 // 이번 판 시작 시각
  revealAt: number | null = null // 답을 보여 주는 중이면 그 시각
  results: HiLoGuess[] = []
  constructor(private rnd: () => number) {
    ;[this.base, this.next] = this.deal()
  }
  deal(): [Card, Card] {
    const pick = (): Card => ({ l: Math.floor(this.rnd() * 3), n: 1 + Math.floor(this.rnd() * 9) })
    const a = pick()
    let b = pick()
    while (cardValue(b) === cardValue(a)) b = pick()
    return [a, b]
  }
  get score() { return this.results.filter(r => r.ok).length }
  get last() { return this.results[this.results.length - 1] ?? null }
  // 남은 시간(초) — 답 보여 주는 중이면 null
  left() { return this.revealAt === null ? Math.max(0, HILO.TIME - (this.t - this.askAt)) : null }
  // 기준보다 높은 카드 비율(테스트·봇용)
  odds() { const v = cardValue(this.base); return { hi: (27 - v) / 26, lo: (v - 1) / 26 } }
  answer(pick: 'hi' | 'lo' | null) {
    const higher = cardValue(this.next) > cardValue(this.base)
    this.results.push({ base: this.base, next: this.next, pick, ok: pick !== null && (pick === 'hi') === higher })
    this.revealAt = this.t
  }
  step(dt: number) {
    if (this.end) return
    this.t += dt
    if (this.revealAt === null) {
      if (this.t - this.askAt >= HILO.TIME) this.answer(null)
      return
    }
    if (this.t - this.revealAt < HILO.REVEAL) return
    // 다음 판
    this.round++
    const s = this.score
    if (this.round >= HILO.ROUNDS) {
      this.end = s >= HILO.PASS
        ? { win: true, label: '🃏', text: `🃏 ${HILO.ROUNDS}판 중 ${s}판 정답 — 칼퇴!`, news: `🃏 하이로우 ${s}/${HILO.ROUNDS}로` }
        : { win: false, label: '🃏', text: `🃏 ${HILO.ROUNDS}판 중 ${s}판 정답 — ${HILO.PASS}판 이상이어야 칼퇴` }
      return
    }
    // 틀려서 칼퇴가 어려워져도 끝까지 한다(사용자 요청 2026-11-30)
    ;[this.base, this.next] = this.deal()
    this.askAt = this.t
    this.revealAt = null
  }
  key(k: MiniKey, down: boolean) {
    if (!down || this.end || k === 'space' || this.revealAt !== null) return
    this.answer(k === 'right' ? 'hi' : 'lo')
  }
  click(x: number) { this.key(x < 540 ? 'left' : 'right', true) }
}

// ── 🌍 도시 찍기 ──────────────────────────────────────────────────────
// 2026-11-30 사용자 요청: 판마다 리셋(합산 X) + 세계지도에서 휠로 확대·끌어서 옮긴 뒤 클릭해서 "여기!".
// 판마다 세계 전체 보기에서 시작. 600km 안이면 그 판 정답, 3판 중 2판 정답이면 칼퇴.
export const GEO = { ROUNDS: 3, PASS: 2, KM: 600, MAP: { x: 190, y: 8, w: 880, h: 304 }, SPAN_MAX: 360, SPAN_MIN: 12, NEXT: 1.8, LAT0: 15 }
export type City = { name: string; lat: number; lon: number }
export const CITIES: City[] = [
  { name: '리스본', lat: 38.72, lon: -9.14 }, { name: '런던', lat: 51.51, lon: -0.13 }, { name: '파리', lat: 48.86, lon: 2.35 },
  { name: '로마', lat: 41.9, lon: 12.5 }, { name: '베를린', lat: 52.52, lon: 13.4 }, { name: '마드리드', lat: 40.42, lon: -3.7 },
  { name: '스톡홀름', lat: 59.33, lon: 18.07 }, { name: '아테네', lat: 37.98, lon: 23.73 }, { name: '이스탄불', lat: 41.01, lon: 28.98 },
  { name: '모스크바', lat: 55.76, lon: 37.62 }, { name: '카이로', lat: 30.04, lon: 31.24 }, { name: '나이로비', lat: -1.29, lon: 36.82 },
  { name: '케이프타운', lat: -33.92, lon: 18.42 }, { name: '라고스', lat: 6.52, lon: 3.38 }, { name: '카사블랑카', lat: 33.57, lon: -7.59 },
  { name: '두바이', lat: 25.2, lon: 55.27 }, { name: '테헤란', lat: 35.69, lon: 51.39 }, { name: '뭄바이', lat: 19.08, lon: 72.88 },
  { name: '델리', lat: 28.61, lon: 77.21 }, { name: '방콕', lat: 13.76, lon: 100.5 }, { name: '싱가포르', lat: 1.35, lon: 103.82 },
  { name: '자카르타', lat: -6.21, lon: 106.85 }, { name: '하노이', lat: 21.03, lon: 105.85 }, { name: '마닐라', lat: 14.6, lon: 120.98 },
  { name: '홍콩', lat: 22.32, lon: 114.17 }, { name: '베이징', lat: 39.9, lon: 116.4 }, { name: '상하이', lat: 31.23, lon: 121.47 },
  { name: '도쿄', lat: 35.68, lon: 139.69 }, { name: '울란바토르', lat: 47.89, lon: 106.91 }, { name: '시드니', lat: -33.87, lon: 151.21 },
  { name: '오클랜드', lat: -36.85, lon: 174.76 }, { name: '퍼스', lat: -31.95, lon: 115.86 }, { name: '호놀룰루', lat: 21.31, lon: -157.86 },
  { name: '밴쿠버', lat: 49.28, lon: -123.12 }, { name: '샌프란시스코', lat: 37.77, lon: -122.42 }, { name: '로스앤젤레스', lat: 34.05, lon: -118.24 },
  { name: '시카고', lat: 41.88, lon: -87.63 }, { name: '뉴욕', lat: 40.71, lon: -74.01 }, { name: '마이애미', lat: 25.76, lon: -80.19 },
  { name: '멕시코시티', lat: 19.43, lon: -99.13 }, { name: '하바나', lat: 23.11, lon: -82.37 }, { name: '보고타', lat: 4.71, lon: -74.07 },
  { name: '리마', lat: -12.05, lon: -77.04 }, { name: '상파울루', lat: -23.55, lon: -46.63 }, { name: '부에노스아이레스', lat: -34.6, lon: -58.38 },
  { name: '레이캬비크', lat: 64.15, lon: -21.94 }, { name: '앵커리지', lat: 61.22, lon: -149.9 }, { name: '타슈켄트', lat: 41.3, lon: 69.24 },
  { name: '블라디보스토크', lat: 43.12, lon: 131.89 }, { name: '산티아고', lat: -33.45, lon: -70.67 },
]
// 한 판에 보여 주는 지도 범위(정거원통도법, 경도·위도 같은 배율)
export type GeoView = { lon0: number; lat0: number; lonSpan: number; latSpan: number }
// 판 시작 보기 = 세계 전체(가로 360도, 위도 -47~77)
export function worldView(): GeoView {
  const m = GEO.MAP
  return { lon0: 10, lat0: GEO.LAT0, lonSpan: GEO.SPAN_MAX, latSpan: (GEO.SPAN_MAX * m.h) / m.w }
}
// 위아래로 너무 벗어나지 않게(위도 ±85 안)
function clampView(v: GeoView): GeoView {
  const half = v.latSpan / 2
  const lat0 = Math.max(-85 + half, Math.min(85 - half, v.lat0))
  return { ...v, lat0: half >= 85 ? 0 : lat0, lon0: ((v.lon0 + 540) % 360) - 180 }
}
// lonShift: 날짜변경선 너머를 이어 그릴 때 ±360
export function geoToXY(lat: number, lon: number, v: GeoView, lonShift = 0) {
  const m = GEO.MAP
  return { x: m.x + ((lon + lonShift - v.lon0) / v.lonSpan + 0.5) * m.w, y: m.y + (0.5 - (lat - v.lat0) / v.latSpan) * m.h }
}
export function xyToGeo(x: number, y: number, v: GeoView) {
  const m = GEO.MAP
  const lon = v.lon0 + ((x - m.x) / m.w - 0.5) * v.lonSpan
  return { lon: ((lon + 540) % 360) - 180, lat: v.lat0 + (0.5 - (y - m.y) / m.h) * v.latSpan }
}
// 도시 점을 그릴 x(뷰 가운데에서 가장 가까운 쪽으로)
export function nearXY(lat: number, lon: number, v: GeoView) {
  const d = ((lon - v.lon0 + 540) % 360) - 180
  return geoToXY(lat, v.lon0 + d, v)
}
export function distKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371, rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}
export class Geo implements MiniGame {
  readonly kind = 'geo' as const
  t = 0; end: MiniEnd | null = null; flash: MiniGame['flash'] = null
  cities: City[]
  view: GeoView = worldView()
  round = 0
  guesses: { lat: number; lon: number; km: number; ok: boolean }[] = []
  shownAt: number | null = null // 이번 판 답을 보여 주는 중이면 그 시각
  constructor(rnd: () => number) {
    const pool = [...CITIES]
    this.cities = []
    for (let i = 0; i < GEO.ROUNDS; i++) this.cities.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0])
  }
  get score() { return this.guesses.filter(g => g.ok).length }
  get city() { return this.cities[Math.min(this.round, GEO.ROUNDS - 1)] }
  get last() { return this.guesses[this.round] ?? null }
  step(dt: number) {
    if (this.end) return
    this.t += dt
    if (this.shownAt !== null && this.t - this.shownAt >= GEO.NEXT) {
      this.shownAt = null
      this.round++
      this.view = worldView() // 판마다 리셋
      const s = this.score
      if (this.round >= GEO.ROUNDS) {
        this.end = s >= GEO.PASS
          ? { win: true, label: '🌍', text: `🌍 ${GEO.ROUNDS}판 중 ${s}판 정답 — 칼퇴!`, news: `🌍 도시 찍기 ${s}/${GEO.ROUNDS}로` }
          : { win: false, label: '🌍', text: `🌍 ${GEO.ROUNDS}판 중 ${s}판 정답 — ${GEO.PASS}판 이상이어야 칼퇴` }
        return
      }
    }
    if (this.t > 60) this.end = { win: false, label: '🌍', text: '🌍 지도만 보다가 끝났다' }
  }
  key() {}
  pan(dx: number, dy: number) {
    const m = GEO.MAP, v = this.view
    this.view = clampView({ ...v, lon0: v.lon0 - (dx / m.w) * v.lonSpan, lat0: v.lat0 + (dy / m.h) * v.latSpan })
  }
  // (x, y) 자리를 붙잡은 채로 확대/축소
  zoom(factor: number, x: number, y: number) {
    const m = GEO.MAP, v = this.view
    const lonSpan = Math.max(GEO.SPAN_MIN, Math.min(GEO.SPAN_MAX, v.lonSpan / factor))
    const k = lonSpan / v.lonSpan
    if (k === 1) return
    const fx = Math.max(0, Math.min(1, (x - m.x) / m.w)) - 0.5, fy = 0.5 - Math.max(0, Math.min(1, (y - m.y) / m.h))
    const latSpan = (lonSpan * m.h) / m.w
    this.view = clampView({
      lonSpan, latSpan,
      lon0: v.lon0 + fx * v.lonSpan * (1 - k),
      lat0: v.lat0 + fy * v.latSpan * (1 - k),
    })
  }
  click(x: number, y: number) {
    if (this.end || this.shownAt !== null) return
    const m = GEO.MAP
    if (x < m.x || x > m.x + m.w || y < m.y || y > m.y + m.h) return
    const g = xyToGeo(x, y, this.view)
    const km = distKm(g, this.city)
    this.guesses.push({ ...g, km, ok: km <= GEO.KM })
    this.shownAt = this.t
  }
}

export const MINI_INFO: Record<MiniKind, { title: string; rule: string; keys: string }> = {
  clock: { title: '⏱ 칼타이밍', rule: '시계 숫자가 곧 가려진다 · 정확히 18:00:00에 누르기 (±0.12초)', keys: 'Space = 퇴근 버튼' },
  nunchi: { title: '👀 눈치 보고 일어나기', rule: '팀장님이 모니터 볼 때만 꾹 눌러 일어서기 → 가방 → 문 · "흠?" 하면 손 떼기 · 돌아볼 때 누르고 있으면 걸림', keys: 'Space 꾹 = 움직이기 · 떼면 멈춤' },
  slot: { title: '🎰 퇴근 슬롯', rule: '돌아가는 숫자 4칸을 하나씩 멈춰 1 · 8 · 0 · 0 맞추기 · 4칸 다 맞으면 칼퇴', keys: 'Space = 지금 칸 멈추기' },
  coffee: { title: '☕ 커피 따르기', rule: `꾹 눌러 따르고 떼기 · 떼도 거품이 조금 더 올라온다 · ${COFFEE.MIN}~${COFFEE.MAX}%면 칼퇴, 넘치면 실패`, keys: 'Space 꾹 = 따르기' },
  hilo: { title: '🃏 하이로우', rule: `카드는 a1~a9 · b1~b9 · c1~c9 (a1이 제일 낮고 c9가 제일 높음) · 알파벳 먼저 비교(c > b > a), 알파벳이 같으면 숫자 비교 · 예) b2는 a9보다 높다 / c3은 c7보다 낮다 · 기준 카드보다 다음 카드가 높을지 낮을지 3초 안에 고르기 · 판마다 새 카드, 틀려도 ${HILO.ROUNDS}판 끝까지 · ${HILO.PASS}판 이상 맞히면 칼퇴`, keys: '← 낮다 · → 높다 (화면 왼쪽/오른쪽을 눌러도 됨)' },
  geo: { title: '🌍 도시 찍기', rule: `도시 이름이 뜨면 세계지도에서 그 위치를 찾아 클릭 · 마우스 휠 = 확대·축소, 끌기 = 지도 옮기기 (휴대폰은 + / − 버튼) · ${GEO.KM}km 안이면 그 판 정답 · ${GEO.ROUNDS}판 중 ${GEO.PASS}판 이상 맞히면 칼퇴`, keys: '휠 = 확대 · 끌기 = 옮기기 · 클릭 = 여기!' },
}
