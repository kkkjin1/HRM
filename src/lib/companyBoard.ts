// 🎲 회사 한 바퀴 — 팀 전체가 같이 하는 비동기 턴제 보드게임(2026-11-30, 홈 "한 판" 카드의 🎯 한 발 자리).
// 장르(주사위로 돌며 칸을 사고 통행료 받기)만 같고, 판·칸·카드·이름은 이 회사 테마로 새로 만들었다.
// 순수 로직만 — 저장(Supabase)·화면은 따로. 상태는 JSON 그대로 저장할 수 있게 평범한 객체로.
//
// 규칙 요약
// - 24칸 한 바퀴(모서리 4: 출발·야근·연차·출장 / 깜짝 카드 4 / 사내 장소 16 = 8구역×2칸)
// - 내 차례: 주사위 2개 굴리기 → 이동 → 칸 효과. 빈 장소면 살지 말지, 내 장소면(산 직후 포함) 투자, 남의 장소면 통행료
// - 투자(2026-11-30): 내 땅에 금액을 골라 넣으면 통행료가 투자금 × 2만큼 오른다(한 칸 투자 합계는 그 땅 값까지)
// - 판은 멤버를 골라 여러 개 동시에(진행 중 2판까지 — company_board_delete_limit.sql) — 참가자만 그 판에 쓸 수 있다
// - 출발을 지나면 월급 +200. 같은 구역 2칸을 다 가지면 통행료 2배
// - 판 끝(2026-12-01): ① 파산 — 4명 이상이면 2명, 3명 이하면 1명이 파산하는 순간 ② 바퀴 — 누군가 정한 바퀴(3·5·7, 판 만들 때)를 다 돈 순간
//   → 남은 사람 중 자산(현금 + 가진 장소 값 + 투자금) 1위 우승
// - 차례가 평일 근무시간 기준 4시간 넘게 멈추면 다른 참가자 화면에서 자동으로 굴려 준다(사지 않음·출장은 안 감)
// - fx(2026-12-01): 한 동작에서 일어난 일(주사위·걷기·카드·이동·통행료·소식)을 순서대로 남긴다 — 모든 화면이 같은 순서로 다시 보여 준다

// 얼굴 글자 자동 규칙(지정이 없을 때): 이모지 빼고, 띄어쓰기가 있으면 낱말 첫 글자(특별한 그린 → 특그), 아니면 앞 두 글자
export function badgeFrom(name: string) {
  const t = name.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').trim()
  const words = t.split(/\s+/).filter(Boolean)
  if (words.length > 1) return words.map(w => w[0]).join('').slice(0, 2)
  return t.slice(0, 2) || '?'
}

export const START_CASH = 1500
export const SALARY = 200
export const LAPS = 3 // 기본 바퀴(이전 판 호환)
export const LAP_CHOICES = [3, 5, 7]
export const AUTO_MS = 4 * 3600_000 // 근무시간 기준
export const MAX_LEVEL = 2
export const LOG_MAX = 40

export type TileKind = 'start' | 'night' | 'vacation' | 'trip' | 'card' | 'place'
export type Tile = { kind: TileKind; name: string; emoji: string; group?: number; price?: number }

// 구역 색(8구역) — 보라 없음
export const GROUP_COLORS = ['#F59E0B', '#EF4444', '#10B981', '#3B82F6', '#EC4899', '#14B8A6', '#F97316', '#64748B']
export const GROUP_NAMES = ['1층', '회의실', '휴게', '복지', '개발', '디자인', '영업', '임원']

const P = (name: string, emoji: string, group: number, price: number): Tile => ({ kind: 'place', name, emoji, group, price })
export const TILES: Tile[] = [
  { kind: 'start', name: '출근', emoji: '🏁' },
  P('로비', '🛋', 0, 100), P('탕비실', '☕', 0, 120),
  { kind: 'card', name: '깜짝 카드', emoji: '🎁' },
  P('소회의실', '🪑', 1, 140), P('대회의실', '📊', 1, 160),
  { kind: 'night', name: '야근', emoji: '🌙' },
  P('라운지', '🛋️', 2, 180), P('옥상정원', '🌿', 2, 200),
  { kind: 'card', name: '깜짝 카드', emoji: '🎁' },
  P('사내 카페', '🧋', 3, 220), P('헬스장', '🏋', 3, 240),
  { kind: 'vacation', name: '연차', emoji: '🏖' },
  P('서버실', '🖥', 4, 260), P('개발팀', '💻', 4, 280),
  { kind: 'card', name: '깜짝 카드', emoji: '🎁' },
  P('디자인실', '🎨', 5, 300), P('스튜디오', '📷', 5, 320),
  { kind: 'trip', name: '출장', emoji: '🛫' },
  P('영업팀', '🤝', 6, 340), P('전시장', '🏟', 6, 360),
  { kind: 'card', name: '깜짝 카드', emoji: '🎁' },
  P('비서실', '📞', 7, 380), P('임원실', '👔', 7, 400),
]
export const N_TILES = TILES.length // 24
export const NIGHT = 6
export const VACATION = 12
export const TRIP = 18

// 통행료: 기본(꾸민 단계 0~2 — 예전 판 호환), 같은 구역 독점이면 2배 + 투자금 × 2
export const tollOf = (price: number, level: number, monopoly: boolean, inv = 0) => Math.round(price * [0.3, 0.7, 1.2][level] / 10) * 10 * (monopoly ? 2 : 1) + inv * INVEST_RATE
export const INVEST_RATE = 2
export const INVEST_STEPS = [50, 100, 200]
export const investRoom = (price: number, o: Owner) => Math.max(0, price - (o.inv ?? 0)) // 더 넣을 수 있는 금액
// 그 칸에 지금 걸리면 내는 돈(주인 없으면 기본)
export function feeAt(s: BoardState, i: number) {
  const t = TILES[i], o = s.owners[i]
  if (!t.price) return 0
  return o ? tollOf(t.price, o.lv, monopoly(s, t.group!, o.id), o.inv ?? 0) : tollOf(t.price, 0, false)
}
// 칸 위험도 3단계 — 땅 값 구간(0 약함 100~200 · 1 중간 220~320 · 2 위험 340~400)과 지금 통행료(<100 · <250 · 그 이상) 중 높은 쪽
export const tierOf = (price: number, fee = 0) => Math.max(price <= 200 ? 0 : price <= 320 ? 1 : 2, fee < 100 ? 0 : fee < 250 ? 1 : 2)
export const lastPay = (s: BoardState) => { for (let i = s.log.length - 1; i >= 0; i--) if (s.log[i].pay) return s.log[i]; return null }
// 통행료 기록(오래된 → 최근). pays가 없는 이전 판은 로그에 남은 것만
export const payHistory = (s: BoardState): Pay[] => s.pays ?? s.log.filter(l => l.pay).map(l => ({ ...l.pay!, t: l.t }))
// 사람별 통행료 합계(낸 돈·받은 돈) + 누가 누구에게 몇 번
export function tollStats(s: BoardState) {
  const by: Record<string, { paid: number; got: number }> = {}
  const pair: Record<string, { from: string; to: string; n: number; amount: number }> = {}
  for (const p of payHistory(s)) {
    ;(by[p.from] ??= { paid: 0, got: 0 }).paid += p.amount
    ;(by[p.to] ??= { paid: 0, got: 0 }).got += p.amount
    const k = p.from + '>' + p.to
    const x = (pair[k] ??= { from: p.from, to: p.to, n: 0, amount: 0 })
    x.n += 1; x.amount += p.amount
  }
  return { by, pairs: Object.values(pair).sort((a, b) => b.amount - a.amount) }
}
export const upgradeCost = (price: number) => Math.round(price * 0.5 / 10) * 10

export type BPlayer = { id: string; pos: number; cash: number; laps: number; skip: number; out: boolean; pass: number; rest?: Rest } // pass = 통행료 면제권 수, rest = 쉬는 이유(skip 있을 때)
export type Rest = 'night' | 'vacation'
export type Owner = { id: string; lv: number; inv?: number } // inv = 투자금 합계
export type Phase = 'roll' | 'buy' | 'trip' | 'over'
export type Pay = { from: string; to: string; amount: number; tile: number; t?: number }
export type CardPop = { emoji: string; text: string; who: string }
export type LogLine = { t: number; text: string; pay?: Pay; card?: CardPop } // pay = 통행료(누가 누구에게 얼마) — 화면이 크게 보여 준다
// 연출 한 토막. move.how: walk 앞으로 한 칸씩 · back 뒤로 한 칸씩 · jump 바로
export type Fx =
  | { k: 'dice'; id: string; d: [number, number] }
  | { k: 'move'; id: string; to: number; how: 'walk' | 'back' | 'jump' }
  | { k: 'card'; id: string; emoji: string; text: string }
  | { k: 'pay'; pay: Pay }
  | { k: 'say'; text: string }
  // 야근·연차(2026-12-02): land = 걸림(다음 차례 쉼) · skip = 이번 차례를 건너뜀(next = 대신 굴릴 사람). 누른 사람 화면에도 크게 보인다
  | { k: 'rest'; id: string; why?: Rest; when: 'land' | 'skip'; next?: string } // why 없음 = 이유를 모르는 예전 판
export type BoardState = {
  title?: string // 방제(2026-12-02) — 판을 만들 때 정함, 없으면 화면이 '만든 사람 판'
  players: BPlayer[]
  turn: number // players 인덱스
  owners: Record<number, Owner>
  phase: Phase
  dice: [number, number] | null
  turnSince: number // 이번 차례 시작 시각(ms) — 자동 굴림 기준
  log: LogLine[]
  winner: string | null
  round: number // 지금까지 굴린 횟수(통계)
  pays?: Pay[] // 통행료 기록 전체(2026-12-01 — 누가 누구한테 걸렸는지). 이전 판은 이 칸이 없어 로그에 남은 것만 보인다
  laps?: number // 이 판의 바퀴 수(없으면 LAPS)
  fx?: { seq: number; by: string | null; ev: Fx[] } // 마지막 동작의 연출(seq는 동작마다 +1, by = 누른 사람·자동이면 null)
  fxLog?: FxEntry[] // 최근 연출 몇 개(2026-12-02) — 실시간을 놓친 화면(모바일 백그라운드 등)이 따라잡을 때 빠진 동작을 차례로 보여 준다
}
export type FxEntry = { seq: number; by: string | null; ev: Fx[] }
export const FX_KEEP = 6
// 새 연출을 최근 목록에 붙인다(같은 seq 이후 것은 버림)
const withLog = (prev: BoardState, n: BoardState): BoardState => {
  if (n.fx) n.fxLog = [...(prev.fxLog ?? []).filter(f => f.seq < n.fx!.seq), n.fx].slice(-FX_KEEP)
  return n
}
// 화면이 본 seq 뒤로 새로 생긴 연출들(오래된 것부터). fxLog 가 없는 이전 판은 마지막 연출 하나
export function newFx(s: BoardState, seen: number): FxEntry[] {
  const list = s.fxLog?.length ? s.fxLog : s.fx ? [s.fx] : []
  return list.filter(f => f.seq > seen)
}
export const lapGoal = (s: BoardState) => s.laps ?? LAPS
// 파산 몇 명이면 끝나는지 — 4명 이상 2명, 3명 이하 1명
export const bustGoal = (s: BoardState) => (s.players.length >= 4 ? 2 : 1)
export const bustCount = (s: BoardState) => s.players.filter(p => p.out).length
export const PAYS_MAX = 300

export const TITLE_MAX = 20
export function newBoard(ids: string[], now: number, laps = LAPS, title = ''): BoardState {
  const t = title.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX)
  return {
    ...(t ? { title: t } : {}),
    laps: LAP_CHOICES.includes(laps) ? laps : LAPS, fx: { seq: 0, by: null, ev: [] },
    players: ids.map(id => ({ id, pos: 0, cash: START_CASH, laps: 0, skip: 0, out: false, pass: 0 })),
    turn: 0, owners: {}, phase: 'roll', dice: null, turnSince: now, log: [{ t: now, text: '🎲 새 판 시작! 출근 칸에서 출발' }], winner: null, round: 0, pays: [],
  }
}

const clone = (s: BoardState): BoardState => JSON.parse(JSON.stringify(s))
const fx = (s: BoardState, e: Fx) => { if (s.fx) s.fx.ev.push(e) }
const say = (s: BoardState, now: number, text: string, pay?: Pay, card?: CardPop) => {
  s.log = [...s.log, { t: now, text, ...(pay ? { pay } : {}), ...(card ? { card } : {}) }].slice(-LOG_MAX)
  if (pay) fx(s, { k: 'pay', pay })
  else if (card) fx(s, { k: 'card', id: card.who, emoji: card.emoji, text: card.text })
  else if (!text.startsWith('🎲 ')) fx(s, { k: 'say', text })
}
// 소식은 로그에만(연출은 따로 넣을 때)
const note = (s: BoardState, now: number, text: string) => { s.log = [...s.log, { t: now, text }].slice(-LOG_MAX) }
// 야근·연차에 걸림 — 다음 차례 한 번 쉼(연차는 면제권 +1)
function rest(s: BoardState, p: BPlayer, why: Rest, now: number, name: (id: string) => string) {
  p.skip = 1
  p.rest = why
  if (why === 'vacation') p.pass += 1
  note(s, now, why === 'night' ? `🌙 ${name(p.id)} 야근 — 다음 차례 한 번 쉼` : `🏖 ${name(p.id)} 연차 — 한 번 쉬고 통행료 면제권 +1`)
  fx(s, { k: 'rest', id: p.id, why, when: 'land' })
}
export const current = (s: BoardState) => s.players[s.turn]
// 쉬는 이유 — 새 판은 p.rest, 예전 판(rest 없음)은 서 있는 칸으로 짐작, 그래도 모르면 null(Codex R1-5)
export const restWhy = (p: BPlayer): Rest | null => p.rest ?? (p.pos === NIGHT ? 'night' : p.pos === VACATION ? 'vacation' : null)
export const monopoly = (s: BoardState, group: number, id: string) =>
  TILES.every((t, i) => t.group !== group || s.owners[i]?.id === id)
// 자산 = 현금 + 가진 장소 값(땅값 + 예전 판 꾸미기) + 투자금 — 순위·우승 기준(2026-12-01 화면에도 이 합계를 보인다)
export function assetParts(s: BoardState, id: string) {
  const p = s.players.find(x => x.id === id)
  if (!p || p.out) return { cash: 0, land: 0, inv: 0, total: 0 }
  let land = 0, inv = 0
  for (const [k, o] of Object.entries(s.owners)) if (o.id === id) { const t = TILES[Number(k)]; land += (t.price ?? 0) + o.lv * upgradeCost(t.price ?? 0); inv += o.inv ?? 0 }
  return { cash: p.cash, land, inv, total: p.cash + land + inv }
}
export const assets = (s: BoardState, id: string) => assetParts(s, id).total

// ── 결재 카드 ───────────────────────────────────────────────────
export type Card = { text: string; emoji: string; apply: (s: BoardState, p: BPlayer, now: number, name: (id: string) => string) => void }
export const CARDS: Card[] = [
  { emoji: '👏', text: '팀장님 칭찬 — 보너스 +200', apply: (s, p) => { p.cash += 200 } },
  { emoji: '💰', text: '분기 성과급 +150', apply: (s, p) => { p.cash += 150 } },
  { emoji: '🍻', text: '회식비 내가 계산 −120', apply: (s, p) => { p.cash -= 120 } },
  { emoji: '💻', text: '노트북 커피 엎음, 수리비 −150', apply: (s, p) => { p.cash -= 150 } },
  { emoji: '🎂', text: '내 생일 — 모두에게 50씩 받기', apply: (s, p) => { for (const q of s.players) if (q !== p && !q.out) { q.cash -= 50; p.cash += 50 } } },
  { emoji: '☕', text: '커피 쏘기 — 모두에게 50씩 주기', apply: (s, p) => { for (const q of s.players) if (q !== p && !q.out) { q.cash += 50; p.cash -= 50 } } },
  { emoji: '🎫', text: '통행료 면제권 1장', apply: (s, p) => { p.pass += 1 } },
  { emoji: '📄', text: '보고서 반려 — 3칸 뒤로', apply: (s, p, now, name) => { moveTo(s, p, (p.pos - 3 + N_TILES) % N_TILES, now, name, false) } },
  { emoji: '🚀', text: '일이 술술 — 3칸 앞으로', apply: (s, p, now, name) => { moveSteps(s, p, 3, now, name) } },
  { emoji: '🌙', text: '갑자기 야근 — 야근 칸으로', apply: (s, p, now, name) => { moveTo(s, p, NIGHT, now, name, false) } },
  { emoji: '🛫', text: '급 출장 — 출장 칸으로', apply: (s, p, now, name) => { moveSteps(s, p, (TRIP - p.pos + N_TILES) % N_TILES || N_TILES, now, name) } },
  { emoji: '🏁', text: '조기 출근 — 출근 칸으로(월급 받음)', apply: (s, p, now, name) => { moveSteps(s, p, (N_TILES - p.pos) % N_TILES || N_TILES, now, name) } },
]

// ── 이동·칸 효과 ────────────────────────────────────────────────
// 앞으로 n칸(출근을 지나면 월급·바퀴 +1) 후 도착 칸 효과
function moveSteps(s: BoardState, p: BPlayer, n: number, now: number, name: (id: string) => string) {
  const to = (p.pos + n) % N_TILES
  fx(s, { k: 'move', id: p.id, to, how: 'walk' })
  if (p.pos + n >= N_TILES) {
    p.laps += 1
    p.cash += SALARY
    say(s, now, `🏁 ${name(p.id)} 한 바퀴! 월급 +${SALARY} (${p.laps}/${lapGoal(s)}바퀴)`)
  }
  p.pos = to
  if (p.laps >= lapGoal(s)) { finish(s, now, name, `🏁 ${name(p.id)} ${lapGoal(s)}바퀴 완주`); return }
  land(s, p, now, name)
}
// 그 칸으로 바로(뒤로 가기·야근 보내기 — 월급 없음)
function moveTo(s: BoardState, p: BPlayer, to: number, now: number, name: (id: string) => string, effect = true) {
  fx(s, { k: 'move', id: p.id, to, how: (p.pos - to + N_TILES) % N_TILES <= 3 ? 'back' : 'jump' })
  p.pos = to
  if (to === NIGHT) { rest(s, p, 'night', now, name); return }
  if (effect) land(s, p, now, name)
  else if (TILES[to].kind === 'place') land(s, p, now, name)
}
function land(s: BoardState, p: BPlayer, now: number, name: (id: string) => string) {
  const t = TILES[p.pos]
  switch (t.kind) {
    case 'start': return
    case 'night': rest(s, p, 'night', now, name); return
    case 'vacation': rest(s, p, 'vacation', now, name); return
    case 'trip': s.phase = 'trip'; say(s, now, `🛫 ${name(p.id)} 출장 — 가고 싶은 칸을 고르세요`); return
    case 'card': {
      const c = CARDS[Math.floor(cardRnd(s, p) * CARDS.length)]
      say(s, now, `🎁 ${name(p.id)} 깜짝 카드: ${c.emoji} ${c.text}`, undefined, { emoji: c.emoji, text: c.text, who: p.id })
      c.apply(s, p, now, name)
      // 생일 카드처럼 다른 사람 돈이 빠지는 카드도 있다 — 뽑은 사람부터, 돈이 마이너스가 된 사람 모두 파산 처리(Codex R1-1)
      settleAll(s, p, now, name)
      return
    }
    case 'place': {
      const o = s.owners[p.pos]
      if (!o) { if (p.cash >= (t.price ?? 0)) s.phase = 'buy'; return }
      if (o.id === p.id) { if (canInvest(p, t, o)) s.phase = 'buy'; return }
      const owner = s.players.find(x => x.id === o.id)
      if (!owner || owner.out) return
      if (p.pass > 0) { p.pass -= 1; say(s, now, `🎫 ${name(p.id)} 면제권으로 ${name(o.id)}의 ${t.name} 통행료 면제`); return }
      const fee = tollOf(t.price!, o.lv, monopoly(s, t.group!, o.id), o.inv ?? 0)
      const paid = Math.min(fee, Math.max(0, p.cash))
      p.cash -= fee
      owner.cash += paid
      const pay: Pay = { from: p.id, to: o.id, amount: fee, tile: p.pos }
      s.pays = [...payHistory(s), { ...pay, t: now }].slice(-PAYS_MAX) // 이전 판은 로그에 남은 기록부터 이어 붙인다(로그에 쓰기 전에)
      say(s, now, `💸 ${name(p.id)} → ${name(o.id)}의 ${t.emoji} ${t.name} 통행료 ${fee}`, pay)
      settle(s, p, now, name)
      return
    }
  }
}
// 카드 뽑기용 고정 난수(같은 상태면 같은 카드 — 저장 충돌 시 재계산해도 결과가 같게)
function cardRnd(s: BoardState, p: BPlayer) {
  let h = 2166136261
  for (const c of `${s.round}#${p.id}#${p.pos}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) }
  return ((h >>> 0) % 10000) / 10000
}
// 돈이 마이너스면 파산 — 장소는 다시 빈 칸으로
const canInvest = (p: BPlayer, t: Tile, o: Owner) => !!t.price && p.cash >= INVEST_STEPS[0] && investRoom(t.price, o) >= INVEST_STEPS[0]

function bust(s: BoardState, p: BPlayer, now: number, name: (id: string) => string) {
  if (p.cash >= 0 || p.out) return false
  p.out = true
  for (const [k, o] of Object.entries(s.owners)) if (o.id === p.id) delete s.owners[Number(k)]
  say(s, now, `💥 ${name(p.id)} 파산… 장소가 모두 빈 칸이 됐어요`)
  return true
}
const endIfBust = (s: BoardState, now: number, name: (id: string) => string) => {
  if (bustCount(s) >= bustGoal(s) || s.players.filter(x => !x.out).length <= 1) finish(s, now, name, `💥 파산 ${bustCount(s)}명`)
}
function settle(s: BoardState, p: BPlayer, now: number, name: (id: string) => string) {
  if (bust(s, p, now, name)) endIfBust(s, now, name)
}
// 여러 사람 돈이 한꺼번에 빠질 때(생일 카드): 마이너스인 사람을 모두 파산시킨 뒤 판 끝을 한 번만 본다
// — 한 명씩 보면 먼저 끝난 판에서 돈이 마이너스인 사람이 우승할 수 있다
function settleAll(s: BoardState, first: BPlayer, now: number, name: (id: string) => string) {
  let any = bust(s, first, now, name)
  for (const q of s.players) if (q !== first && bust(s, q, now, name)) any = true
  if (any) endIfBust(s, now, name)
}
function finish(s: BoardState, now: number, name: (id: string) => string, why = '') {
  if (s.phase === 'over') return
  s.phase = 'over'
  const alive = s.players.filter(x => !x.out)
  const best = [...alive].sort((a, b) => assets(s, b.id) - assets(s, a.id))[0]
  s.winner = best?.id ?? null
  say(s, now, `🏆 판 끝!${why ? ` (${why})` : ''} 우승 ${best ? name(best.id) : '-'} (자산 ${best ? assets(s, best.id).toLocaleString('ko-KR') : 0})`)
}
function nextTurn(s: BoardState, now: number, name: (id: string) => string) {
  if (s.phase === 'over') return
  s.phase = 'roll'
  s.dice = null
  // 쉬어야 하는 사람은 한 번씩 건너뛰고, 실제로 굴릴 사람을 찾을 때까지 돈다(모두 쉬어야 할 때 한 바퀴로 끝나 차례가 꼬이지 않게 — Codex R1-2)
  // 한 사람의 skip 은 최대 1이라 세 바퀴면 충분하다
  const rested: BPlayer[] = []
  for (let k = 0; k < s.players.length * 3; k++) {
    s.turn = (s.turn + 1) % s.players.length
    const p = s.players[s.turn]
    if (p.out) continue
    if (p.skip > 0) { p.skip -= 1; rested.push(p); note(s, now, `😴 ${name(p.id)} 이번 차례는 쉼`); continue }
    break
  }
  // 쉰 사람마다 크게 알린다 — 2명 판이면 방금 한 사람이 "한 번 더"(예전엔 누른 사람 화면에서 이 소식이 숨겨져 같은 플레이를 또 하는 것처럼 보였다)
  for (const p of rested) { const why = restWhy(p); fx(s, { k: 'rest', id: p.id, ...(why ? { why } : {}), when: 'skip', next: current(s).id }); if (!p.skip) delete p.rest }
  s.turnSince = now
}

// ── 행동(내 차례에만) — 모두 새 상태를 돌려준다(원본 불변) ─────────────
export type Action = { kind: 'roll'; d1: number; d2: number } | { kind: 'buy' } | { kind: 'invest'; amount: number } | { kind: 'pass' } | { kind: 'trip'; to: number }
export function canAct(s: BoardState, id: string) { return s.phase !== 'over' && current(s)?.id === id }
export function act(prev: BoardState, id: string, a: Action, now: number, name: (id: string) => string = x => x): BoardState {
  const n = actCore(prev, id, a, now, name)
  return n === prev ? prev : withLog(prev, n)
}
function actCore(prev: BoardState, id: string, a: Action, now: number, name: (id: string) => string): BoardState {
  if (!canAct(prev, id)) return prev
  const s = clone(prev)
  s.fx = { seq: (prev.fx?.seq ?? 0) + 1, by: id, ev: [] }
  s.turnSince = now // 누른 사람이 있다 = 자리에 있다 → 살지 고르는 동안 자동 진행 시계를 다시 잰다
  const p = current(s)
  if (a.kind === 'roll' && s.phase === 'roll') {
    s.dice = [a.d1, a.d2]
    fx(s, { k: 'dice', id: p.id, d: [a.d1, a.d2] })
    s.round += 1
    say(s, now, `🎲 ${name(p.id)} ${a.d1}+${a.d2} = ${a.d1 + a.d2}`)
    moveSteps(s, p, a.d1 + a.d2, now, name)
    if (s.phase === 'roll') nextTurn(s, now, name) // 살 것·고를 것 없으면 바로 다음 사람
    return s
  }
  if (a.kind === 'buy' && s.phase === 'buy') {
    const t = TILES[p.pos], o = s.owners[p.pos]
    // 살 수 없는 칸(이미 주인이 있음·돈 부족)의 '사기'는 무시 — 예전엔 넘기기로 처리돼 사기를 두 번 누르면 투자 기회가 사라졌다(Codex R2-1)
    if (o || !t.price || p.cash < t.price) return prev
    p.cash -= t.price
    const mine: Owner = { id: p.id, lv: 0, inv: 0 }
    s.owners[p.pos] = mine
    say(s, now, `🏷 ${name(p.id)} ${t.emoji} ${t.name} 구입 (${t.price})`)
    if (canInvest(p, t, mine)) return s // 산 김에 바로 투자할지 고르기(같은 'buy' 단계)
    nextTurn(s, now, name)
    return s
  }
  if (a.kind === 'invest' && s.phase === 'buy') {
    const t = TILES[p.pos], o = s.owners[p.pos]
    const amt = Math.round(a.amount)
    if (!t.price || o?.id !== p.id || !INVEST_STEPS.includes(amt) || amt > p.cash || amt > investRoom(t.price, o)) return prev
    p.cash -= amt
    o.inv = (o.inv ?? 0) + amt
    say(s, now, `💰 ${name(p.id)} ${t.emoji} ${t.name}에 ${amt} 투자 → 통행료 ${tollOf(t.price, o.lv, monopoly(s, t.group!, o.id), o.inv)}`)
    nextTurn(s, now, name)
    return s
  }
  if (a.kind === 'pass' && (s.phase === 'buy' || s.phase === 'trip')) {
    nextTurn(s, now, name)
    return s
  }
  if (a.kind === 'trip' && s.phase === 'trip' && a.to >= 0 && a.to < N_TILES && a.to !== TRIP) {
    s.phase = 'roll'
    const steps = (a.to - p.pos + N_TILES) % N_TILES
    say(s, now, `🛫 ${name(p.id)} ${TILES[a.to].emoji} ${TILES[a.to].name}(으)로 출장`)
    moveSteps(s, p, steps, now, name)
    if (s.phase === 'roll') nextTurn(s, now, name)
    return s
  }
  return prev
}

// ── 자동 진행(차례가 근무시간 기준 4시간 넘게 멈췄을 때 — 누구 화면에서든) ──
// 평일 09~18시(한국 시각)만 센다
export function workMsBetween(a: number, b: number) {
  if (b <= a) return 0
  let ms = 0
  const KST = 9 * 3600_000
  let t = a
  while (t < b) {
    const d = new Date(t + KST)
    const day = d.getUTCDay()
    const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - KST
    const ws = dayStart + 9 * 3600_000, we = dayStart + 18 * 3600_000
    if (day !== 0 && day !== 6) ms += Math.max(0, Math.min(b, we) - Math.max(t, ws))
    t = dayStart + 24 * 3600_000
  }
  return ms
}
export const isStale = (s: BoardState, now: number) => s.phase !== 'over' && workMsBetween(s.turnSince, now) >= AUTO_MS
// 멈춘 사람 대신: 굴릴 차례면 굴리고, 살지 고르는 중·출장이면 그냥 넘긴다
export function autoAct(prev: BoardState, now: number, rnd: () => number, name: (id: string) => string = x => x): BoardState {
  if (!isStale(prev, now)) return prev
  const p = current(prev)
  const ev: Fx[] = [{ k: 'say', text: `⏰ ${name(p.id)} 차례가 4시간 넘게 멈춰서 자동으로 진행` }]
  let s = prev
  const step = (a: Action) => { const n = act(s, p.id, a, now, name); if (n !== s) { ev.push(...(n.fx?.ev ?? [])); s = n } }
  if (s.phase === 'roll') step({ kind: 'roll', d1: 1 + Math.floor(rnd() * 6), d2: 1 + Math.floor(rnd() * 6) })
  if ((s.phase === 'buy' || s.phase === 'trip') && current(s).id === p.id) step({ kind: 'pass' })
  if (s === prev) return prev
  const c = clone(s)
  c.fx = { seq: (prev.fx?.seq ?? 0) + 1, by: null, ev } // 한 번의 연출로(누른 사람 없음)
  withLog(prev, c) // 중간 단계 연출 대신 묶은 하나만 최근 목록에
  c.log = [...c.log, { t: now, text: `⏰ ${name(p.id)} 차례가 4시간 넘게 멈춰서 자동으로 진행했어요` }].slice(-LOG_MAX)
  return c
}
