// 🐾 호떡 만나기 — 돌발 고양이 일정(2026-12-01). 서버 없이 날짜+시계로만 정해서, 같이 들어온 사람 화면에 같은 때 같은 고양이가 나온다.
// 35초마다 한 칸, 그 칸에서 70% 확률로 7초짜리 이벤트 하나(시작 시각·종류·들어오는 쪽은 해시로).

export type CatKind = 'chase' | 'punch' | 'rub' | 'hiss'
export const CAT_KINDS: CatKind[] = ['chase', 'punch', 'rub', 'hiss']
export const CAT_LABEL: Record<CatKind, string> = { chase: '도망', punch: '냥펀치', rub: '부비부비', hiss: '하악' }
export const CAT_SLOT = 35_000
export const CAT_MS = 7_000
const CAT_CHANCE = 70 // %

export type CatEvent = { kind: CatKind; start: number; t: number; side: 1 | -1; seed: number }

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

// 그 칸(slot)의 이벤트 — 없으면 null
export function catSlot(day: string, slot: number): Omit<CatEvent, 't'> | null {
  const h = hash(`${day}#cat#${slot}`)
  if (h % 100 >= CAT_CHANCE) return null
  const start = slot * CAT_SLOT + (Math.floor(h / 128) % (CAT_SLOT - CAT_MS))
  return { kind: CAT_KINDS[Math.floor(h / 16) % CAT_KINDS.length], start, side: (Math.floor(h / 4096) & 1) ? 1 : -1, seed: h }
}

// 지금 진행 중인 고양이 이벤트(t = 시작 후 경과 ms)
export function catEventAt(day: string, now: number): CatEvent | null {
  const ev = catSlot(day, Math.floor(now / CAT_SLOT))
  if (!ev || now < ev.start || now >= ev.start + CAT_MS) return null
  return { ...ev, t: now - ev.start }
}

export const lerp = (a: number, b: number, k: number) => a + (b - a) * Math.max(0, Math.min(1, k))
