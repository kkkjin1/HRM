'use client'

// 상단 메뉴줄 "이번 주 풍경"(팀 나무 주간 이벤트 보상, 2026-11-30). 움직이는 연출 없음, 메뉴줄 높이·배치 불변 —
// 부모 header(relative isolate)의 z-[-1] 뒤 층에만 그린다.
// 월~목(진행률): 20%~ 하늘이 그 달 색으로 물듦 · 40%~ 바닥 · 60%~ 그 주 아이템 양쪽에 하나씩 · 80%~ 거의 완성 + "금요일에 열려요" 칩.
// 금~일(성공): 그 달 완성 하늘 + 그 주 아이템 전부 + 칩. 명절 특별판(★)은 반짝이·아이템을 더 얹는다.
// 데이터는 TeamTree가 publishSeasonTheme로 알려 준다(@/lib/seasonTheme). 끄기는 팀 나무 달력에서(내 브라우저만).

import { useActiveSeasonTheme, type SeasonThemeState } from '@/lib/seasonTheme'

type Extras = 'stars' | 'sun' | 'sunset' | 'petals' | 'snow'
type Scene = {
  ground: string
  groundEdge: string
  sky: string // 완성 하늘
  dusk: string // 진행 중 점점 다가가는 하늘색
  dark: boolean // 완성 시 글자 흰색
  extras: Extras
}

// 1~12월 배경
export const SCENES: Scene[] = [
  { ground: '#FFFFFF', groundEdge: '#C9DDF0', sky: 'linear-gradient(180deg,#14284A 0%,#29497A 100%)', dusk: '#7FA6D1', dark: true, extras: 'stars' }, // 1 눈 오는 밤
  { ground: '#FFFFFF', groundEdge: '#CFE0EE', sky: 'linear-gradient(90deg,#CFE6F7 0%,#E9F3FB 55%,#FFF1DC 100%)', dusk: '#B8D8F0', dark: false, extras: 'snow' }, // 2 겨울 아침
  { ground: '#C8E6A0', groundEdge: '#9FCB72', sky: 'linear-gradient(90deg,#E4F5D2 0%,#F3FBE8 55%,#FFF6DA 100%)', dusk: '#CFEBB0', dark: false, extras: 'petals' }, // 3 새싹
  { ground: '#BFE3A4', groundEdge: '#8FC771', sky: 'linear-gradient(90deg,#FFD3E3 0%,#FFE9EF 50%,#FFF3DA 100%)', dusk: '#FFC2D8', dark: false, extras: 'petals' }, // 4 벚꽃
  { ground: '#A8DB86', groundEdge: '#78BE58', sky: 'linear-gradient(180deg,#A9DDF7 0%,#E3F5FD 100%)', dusk: '#A3D9F3', dark: false, extras: 'sun' }, // 5 맑은 봄날
  { ground: '#9ED68A', groundEdge: '#6DB85A', sky: 'linear-gradient(180deg,#BDEBEF 0%,#EAFBF6 100%)', dusk: '#AEE3E8', dark: false, extras: 'sun' }, // 6 초여름
  { ground: '#5EC8E0', groundEdge: '#3BA8C4', sky: 'linear-gradient(180deg,#8FDDF3 0%,#D3F4FA 100%)', dusk: '#86D8F0', dark: false, extras: 'sun' }, // 7 여름 하늘
  { ground: '#3FB6DA', groundEdge: '#1E94BF', sky: 'linear-gradient(180deg,#5CC4F0 0%,#BDEBFB 100%)', dusk: '#6CCBF2', dark: false, extras: 'sun' }, // 8 한여름 바다
  { ground: '#E9CF6A', groundEdge: '#C9AB42', sky: 'linear-gradient(180deg,#7EC3F4 0%,#D8EEFC 100%)', dusk: '#92CDF5', dark: false, extras: 'sun' }, // 9 높은 가을 하늘 + 황금 들판
  { ground: '#E8955A', groundEdge: '#C9703A', sky: 'linear-gradient(90deg,#F7A36A 0%,#FBC88A 55%,#FDE3B0 100%)', dusk: '#F6AE78', dark: false, extras: 'sunset' }, // 10 단풍 노을
  { ground: '#D9A441', groundEdge: '#B07F28', sky: 'linear-gradient(90deg,#F3D27A 0%,#F8E3A8 55%,#FBEFD0 100%)', dusk: '#F2CF78', dark: false, extras: 'sunset' }, // 11 은행잎
  { ground: '#FFFFFF', groundEdge: '#C9DDF0', sky: 'linear-gradient(180deg,#1B2F4E 0%,#2C4F7C 100%)', dusk: '#7FA6D1', dark: true, extras: 'stars' }, // 12 겨울 밤
]

// 메뉴 내용은 가운데 80% 폭 안에 있으니 아이템은 양쪽 10% 여백에만(왼쪽·오른쪽 번갈아).
const SPOTS = [
  { left: 2.5, size: 28, rot: -6, bottom: 5 },
  { left: 94, size: 28, rot: 5, bottom: 5 },
  { left: 6.2, size: 20, rot: 8, bottom: 30 },
  { left: 97.2, size: 20, rot: -8, bottom: 28 },
  { left: 0.4, size: 18, rot: 12, bottom: 34 },
  { left: 90.6, size: 22, rot: -4, bottom: 9 },
]

function Ground({ s, opacity, height }: { s: Scene; opacity: number; height: number }) {
  return (
    <svg className="absolute left-0 right-0 bottom-0 w-full" viewBox="0 0 1000 16" preserveAspectRatio="none" style={{ opacity, height }}>
      <path d="M0 10 C120 2 220 2 330 9 S560 15 700 7 S900 3 1000 9 L1000 16 L0 16 Z" fill={s.groundEdge} opacity="0.55" />
      <path d="M0 12 C150 6 260 7 380 12 S620 15 760 10 S930 8 1000 12 L1000 16 L0 16 Z" fill={s.ground} />
    </svg>
  )
}

const STARS = [[14, 18], [22, 40], [27, 14], [45, 10], [57, 22], [69, 12], [76, 34], [83, 16], [88, 44], [97, 22], [2, 30], [52, 46]]
const PETALS = [[16, 12, 20], [47, 8, 40], [71, 16, 60], [24, 36, -30], [58, 40, -10], [86, 30, 15], [98, 10, -40]]

// lv: 0~1 (진행 중이면 진행률, 완성이면 1)
function Sky({ kind, lv, complete }: { kind: Extras; lv: number; complete: boolean }) {
  const n = (k: number) => Math.round(k * lv)
  if (kind === 'stars') {
    return (
      <>
        {STARS.slice(0, complete ? STARS.length : n(10)).map(([x, y], i) => (
          <span key={i} className="absolute rounded-full bg-white" style={{ left: `${x}%`, top: y, width: i % 3 === 0 ? 3 : 2, height: i % 3 === 0 ? 3 : 2, opacity: complete ? (i % 2 ? 0.55 : 0.9) : 0.8, boxShadow: complete ? undefined : '0 0 0 1px rgba(110,150,195,0.35)' }} />
        ))}
        {complete ? (
          <>
            <span className="absolute rounded-full" style={{ left: '29%', top: 10, width: 22, height: 22, background: '#FFF4C8', boxShadow: '0 0 18px 4px rgba(255,240,190,0.35)' }} />
            <span className="absolute rounded-full" style={{ left: 'calc(29% + 6px)', top: 7, width: 20, height: 20, background: '#22406A' }} />
          </>
        ) : (
          <span className="absolute rounded-full" style={{ left: '29%', top: 50 - lv * 40, width: 22, height: 22, boxShadow: 'inset -7px 3px 0 0 #FFF2BF', opacity: 0.45 + lv * 0.5, transform: 'rotate(-20deg)' }} />
        )}
      </>
    )
  }
  if (kind === 'snow') {
    const flakes = [[8, 12], [18, 34], [33, 18], [41, 40], [55, 10], [63, 30], [74, 14], [81, 38], [92, 20], [99, 36], [27, 44], [48, 26]]
    return <>{flakes.slice(0, complete ? flakes.length : n(10)).map(([x, y], i) => <span key={i} className="absolute rounded-full bg-white" style={{ left: `${x}%`, top: y, width: 5, height: 5, boxShadow: '0 0 0 1px rgba(120,160,200,0.35)' }} />)}</>
  }
  if (kind === 'sun') {
    return <span className="absolute rounded-full" style={{ left: '28%', top: complete ? -14 : 52 - lv * 60, width: 46, height: 46, opacity: complete ? 1 : 0.4 + lv * 0.6, background: 'radial-gradient(circle,#FFF6B0 0%,#FFE36E 55%,rgba(255,227,110,0) 72%)' }} />
  }
  if (kind === 'sunset') {
    return <span className="absolute rounded-full" style={{ left: '28%', top: complete ? undefined : -46 + lv * 45, bottom: complete ? 4 : undefined, width: 54, height: 54, opacity: complete ? 1 : 0.4 + lv * 0.6, background: 'radial-gradient(circle,#FFE7A8 0%,#FFB867 50%,rgba(255,184,103,0) 72%)' }} />
  }
  return (
    <>
      {PETALS.slice(0, complete ? PETALS.length : 1 + n(5)).map(([x, y, r], i) => (
        <span key={i} className="absolute" style={{ left: `${x}%`, top: y, width: 7, height: 5, borderRadius: '70% 0 70% 0', background: '#F7A8C4', opacity: 0.7, transform: `rotate(${r}deg)` }} />
      ))}
    </>
  )
}

// 명절 특별판 반짝이(완성일 때만)
function Sparkles({ dark }: { dark: boolean }) {
  const pts = [[11, 10, '#F59E0B'], [19, 30, '#EF4444'], [36, 8, '#10B981'], [52, 36, '#3B82F6'], [64, 8, '#EC4899'], [78, 28, '#F59E0B'], [87, 8, '#10B981'], [43, 22, '#EF4444']] as const
  return <>{pts.map(([x, y, c], i) => <span key={i} className="absolute" style={{ left: `${x}%`, top: y, width: 6, height: 6, background: dark ? '#FFF4C8' : c, opacity: 0.75, transform: 'rotate(45deg)', borderRadius: 1 }} />)}</>
}

export function SeasonHeaderBand() {
  const t = useActiveSeasonTheme()
  if (!t) return null
  return <HeaderBandView t={t} />
}

// 그리기만(시험 페이지에서도 씀)
export function HeaderBandView({ t }: { t: SeasonThemeState & { complete: boolean } }) {
  const s = SCENES[t.month - 1]
  const { pct, complete } = t
  const dark = complete && s.dark
  const items = [t.event.emoji, ...t.event.items]
  const shown = complete ? (t.event.special ? [...items, ...items] : items) : pct >= 0.8 ? items.slice(0, 4) : pct >= 0.6 ? items.slice(0, 2) : []
  const tint = pct >= 0.2 ? pct : pct * 0.5
  return (
    <div aria-hidden className="absolute inset-0 z-[-1] pointer-events-none overflow-hidden select-none">
      <div
        className="absolute inset-0"
        style={{
          background: complete
            ? s.sky
            : `linear-gradient(180deg, color-mix(in srgb, ${s.dusk} ${Math.round(tint * 50)}%, white) 0%, color-mix(in srgb, ${s.dusk} ${Math.round(tint * 22)}%, white) 100%)`,
        }}
      />
      {(complete || pct >= 0.2) && <Sky kind={s.extras} lv={complete ? 1 : pct} complete={complete} />}
      {complete && t.event.special && <Sparkles dark={dark} />}
      {(complete || pct >= 0.4) && <Ground s={s} opacity={complete ? 1 : 0.6 + pct * 0.4} height={complete ? 16 : 6 + pct * 8} />}
      {shown.slice(0, SPOTS.length).map((e, i) => {
        const p = SPOTS[i]
        return (
          <span
            key={i}
            className="absolute leading-none"
            style={{
              left: `${p.left}%`, bottom: p.bottom, fontSize: p.size, transform: `rotate(${p.rot}deg)`,
              filter: dark ? 'drop-shadow(0 0 6px rgba(255,255,255,0.25))' : 'drop-shadow(0 1px 1px rgba(0,0,0,0.08))',
            }}
          >
            {e}
          </span>
        )
      })}
    </div>
  )
}

// '인사관리팀' 옆 칩 — 80% 넘으면 "금요일에 열려요", 성공한 금~일엔 그 주 이벤트 이름
export function SeasonCompleteChip() {
  const t = useActiveSeasonTheme()
  if (!t) return null
  const dark = t.complete && SCENES[t.month - 1].dark
  const cls = `rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${dark ? 'bg-white/15 text-white ring-1 ring-white/25' : 'bg-white/70 text-gray-800 ring-1 ring-black/5'}`
  if (t.complete) return <span className={cls}>{t.event.special ? '🎉' : '🏅'} {t.event.title} 주간</span>
  if (t.pct >= 0.8) return <span className={cls}>금요일에 열려요 🔓</span>
  return null
}

// 완성된 하늘이 어두운 달(1·12월 밤하늘)이면 메뉴줄 글자를 흰색으로.
export function useSeasonHeaderDark(): boolean {
  const t = useActiveSeasonTheme()
  return !!t && t.complete && SCENES[t.month - 1].dark
}
