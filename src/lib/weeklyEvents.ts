// 팀 나무 주간 이벤트(2026-11-30, 계절 도감 대체).
// · 매주(월~일) 이벤트 하나. 월~목 물주기 합이 목표(그 주 월~목 영업일 × 인원 × 80%, 올림)를 넘으면 그 주 금~일에 상단 메뉴줄이 화려하게.
// · 월~목은 진행률만큼 메뉴줄이 조금씩 물든다. 실패한 주의 금~일은 평범한 메뉴줄(실패 문구 없음). 월요일에 새로 시작.
// · 성공한 주는 올해 달력(52~53칸)에 그 주 아이콘 도장.
// 이벤트 고르기: 그 주 목요일이 속한 달의 n번째 목요일 → 그 달 목록 n번째(모자라면 마지막). 설날·추석(음력)·크리스마스는 그 날이 든 주로 덮어쓴다.
// 날짜는 전부 'YYYY-MM-DD' 문자열(서버 KST 오늘 기준), 계산은 UTC 정오로 해서 시차 흔들림 없음.

export type WeekEvent = { emoji: string; title: string; items: string[]; special?: boolean }

const E = (emoji: string, title: string, items: string[], special = false): WeekEvent => ({ emoji, title, items, special })

// 달별 목록(1~12월)
export const MONTH_EVENTS: WeekEvent[][] = [
  [E('🎍', '새해', ['🎍', '🌅', '🧧'], true), E('📝', '새해 다짐', ['📝', '🎯']), E('🧣', '한파', ['🧣', '🧤', '☃️']), E('🧾', '연말정산', ['🧾', '🧮'])],
  [E('🌱', '입춘', ['🌱', '🌤']), E('🍫', '밸런타인', ['🍫', '💝']), E('🥜', '정월대보름', ['🥜', '🌕']), E('🎓', '졸업 시즌', ['🎓', '💐'])],
  [E('🎒', '삼일절·새 학기', ['🎒', '🇰🇷', '✏️']), E('🍬', '화이트데이', ['🍬', '🍭']), E('☔', '봄비', ['☔', '🌧']), E('🌬', '꽃샘추위', ['🌬', '🧥'])],
  [E('🌸', '벚꽃', ['🌸', '🌸', '🍡'], true), E('🌳', '식목일', ['🌳', '🪴']), E('🧺', '봄 소풍', ['🧺', '🍙']), E('😷', '황사 조심', ['😷', '🌫']), E('🌼', '유채꽃', ['🌼', '🐝'])],
  [E('🎈', '어린이날', ['🎈', '🧸', '🎠'], true), E('💐', '어버이날', ['💐', '🌹']), E('🍎', '스승의 날', ['🍎', '📚']), E('🌹', '장미', ['🌹', '🌹'])],
  [E('🍉', '초여름', ['🍉', '🌿']), E('💠', '매실·수국', ['💠', '🫐']), E('☀️', '하지', ['☀️', '🕶']), E('🌂', '장마 시작', ['🌂', '🐌']), E('🏢', '상반기 마무리', ['🏢', '📊'])],
  [E('⛈', '장마', ['⛈', '☔']), E('🍗', '초복', ['🍗', '🥣']), E('🌙', '열대야', ['🌙', '🪭']), E('🍦', '아이스크림', ['🍦', '🍧'])],
  [E('🏖', '여름휴가', ['🏖', '🌊', '🍹'], true), E('🍉', '말복', ['🍉', '🍗']), E('🇰🇷', '광복절', ['🇰🇷', '🕊']), E('🌻', '해바라기', ['🌻', '🌻']), E('🎐', '늦더위', ['🎐', '🍧'])],
  [E('🌤', '가을 하늘', ['🌤', '🪁']), E('📚', '독서 주간', ['📚', '☕']), E('🏃', '가을 운동회', ['🏃', '🏅']), E('🌸', '코스모스', ['🌸', '🦗'])],
  [E('🍂', '개천절·소풍', ['🍂', '🧺']), E('✍️', '한글날', ['✍️', '📜']), E('🍁', '단풍', ['🍁', '🍁', '🍂']), E('🎃', '할로윈', ['🎃', '👻', '🍬'])],
  [E('💛', '은행잎', ['💛', '🍂']), E('🥢', '빼빼로데이', ['🥢', '🍫']), E('✏️', '수능 응원', ['✏️', '🍀']), E('🥬', '김장', ['🥬', '🌶'])],
  [E('❄️', '첫눈', ['❄️', '⛄']), E('🥂', '송년회', ['🥂', '🍻']), E('🎄', '크리스마스', ['🎄', '🎁', '⭐'], true), E('🎆', '연말', ['🎆', '🎇', '🥳'], true), E('🌌', '한 해 마무리', ['🌌', '✨'])],
]

// 날짜가 해마다 바뀌는 특별판
export const SEOLLAL = E('🧧', '설날', ['🧧', '🥟', '🪁'], true)
export const CHUSEOK = E('🌕', '추석', ['🌕', '🍡', '🌾'], true)
const CHRISTMAS = MONTH_EVENTS[11][2]
// 음력 설·추석 양력 날짜(당일)
const SEOLLAL_DAYS: Record<number, string> = { 2026: '2026-02-17', 2027: '2027-02-07', 2028: '2028-01-27', 2029: '2029-02-13', 2030: '2030-02-03', 2031: '2031-01-23', 2032: '2032-02-11' }
const CHUSEOK_DAYS: Record<number, string> = { 2026: '2026-09-25', 2027: '2027-09-15', 2028: '2028-10-03', 2029: '2029-09-22', 2030: '2030-09-12', 2031: '2031-10-01', 2032: '2032-09-19' }

// ── 날짜 ──
const toD = (s: string) => new Date(`${s}T12:00:00Z`)
const toS = (d: Date) => d.toISOString().slice(0, 10)
export const addDays = (s: string, n: number) => { const d = toD(s); d.setUTCDate(d.getUTCDate() + n); return toS(d) }
const dow = (s: string) => (toD(s).getUTCDay() + 6) % 7 // 월 0 … 일 6
export const mondayOf = (s: string) => addDays(s, -dow(s))
export const isWeekendSide = (s: string) => dow(s) >= 4 // 금·토·일 = 결과 보여 주는 날

// 기본 공휴일(양력 고정 + 설·추석 연휴 3일). 대체공휴일·임시공휴일은 팀 공휴일 표(team_log_holidays)로 더한다.
export function baseHolidays(year: number): string[] {
  const fixed = ['01-01', '03-01', '05-05', '06-06', '08-15', '10-03', '10-09', '12-25'].map(md => `${year}-${md}`)
  const lunar = [SEOLLAL_DAYS[year], CHUSEOK_DAYS[year]].filter(Boolean).flatMap(d => [addDays(d, -1), d, addDays(d, 1)])
  return [...fixed, ...lunar]
}

// 그 주(월요일 기준) 이벤트
export function eventOfWeek(monday: string): WeekEvent {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  const y = Number(addDays(monday, 3).slice(0, 4))
  for (const yy of [y - 1, y, y + 1]) {
    if (SEOLLAL_DAYS[yy] && days.includes(SEOLLAL_DAYS[yy])) return SEOLLAL
    if (CHUSEOK_DAYS[yy] && days.includes(CHUSEOK_DAYS[yy])) return CHUSEOK
  }
  if (days.some(d => d.slice(5) === '12-25')) return CHRISTMAS
  const thu = addDays(monday, 3)
  const month = Number(thu.slice(5, 7))
  const nth = Math.ceil(Number(thu.slice(8, 10)) / 7)
  const list = MONTH_EVENTS[month - 1]
  return list[Math.min(nth, list.length) - 1]
}
export const monthOfWeek = (monday: string) => Number(addDays(monday, 3).slice(5, 7)) // 1~12

// 그 주 목표: 월~목 중 공휴일 아닌 날 × 인원 × 80% (올림, 최소 1)
export function weekTarget(monday: string, people: number, holidays: Set<string>) {
  let biz = 0
  for (let i = 0; i < 4; i++) if (!holidays.has(addDays(monday, i))) biz++
  return Math.max(1, Math.ceil(Math.max(biz, 1) * Math.max(people, 1) * 0.8))
}

// 그 주 월~목 물주기 수
export function weekCount(monday: string, countByDate: Map<string, number>) {
  let n = 0
  for (let i = 0; i < 4; i++) n += countByDate.get(addDays(monday, i)) ?? 0
  return n
}

export type WeekStatus = {
  monday: string
  event: WeekEvent
  month: number
  count: number
  target: number
  pct: number // 0~1
  phase: 'progress' | 'complete' | 'plain' // 월~목 진행 / 금~일 성공 / 금~일 실패
}
export function weekStatus(today: string, people: number, countByDate: Map<string, number>, holidays: Set<string>): WeekStatus {
  const monday = mondayOf(today)
  const count = weekCount(monday, countByDate)
  const target = weekTarget(monday, people, holidays)
  const pct = Math.min(1, count / target)
  const phase = !isWeekendSide(today) ? 'progress' : count >= target ? 'complete' : 'plain'
  return { monday, event: eventOfWeek(monday), month: monthOfWeek(monday), count, target, pct, phase }
}

// 올해 달력: 목요일이 올해에 드는 주들(52~53칸)
export function weeksOfYear(year: number): string[] {
  let m = mondayOf(`${year}-01-01`)
  if (Number(addDays(m, 3).slice(0, 4)) < year) m = addDays(m, 7)
  const out: string[] = []
  while (Number(addDays(m, 3).slice(0, 4)) === year) { out.push(m); m = addDays(m, 7) }
  return out
}
