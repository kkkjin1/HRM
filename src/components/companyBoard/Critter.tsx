// 이그니스 부동산게임 플레이어 캐릭터 — 2.5D 클레이 피규어 동물(인라인 SVG, 이미지 파일 없음).
// 한 그림을 크기·잘라 보기만 바꿔 어디서나 쓴다: full = 받침대 위 전신(판 위 말·차례 안내), face = 얼굴만(목록·순위).
// 배정: 판의 참가 순서(players 배열 자리)대로 1P 북극곰 · 2P 여우 · 3P 개구리 · 4P 토끼 · 5P 오리 · 6P 펭귄 · 7P~ 확장 6종.
// players 배열은 판을 만들 때 정해지고 순위·차례·파산으로 바뀌지 않는다(파산도 out 표시만) → 새로고침·재접속·다른 사람 화면에서도 같은 캐릭터.
import { useId, type ReactNode } from 'react'

export type CritterKind = 'bear' | 'fox' | 'frog' | 'rabbit' | 'duck' | 'penguin' | 'cat' | 'panda' | 'lion' | 'owl' | 'pig' | 'koala'
export type CritterInfo = { kind: CritterKind; name: string; color: string }

// color = 플레이어 색(받침대·땅 깃발·순위 표시). 12명 판까지 겹치지 않는다
export const CRITTERS: CritterInfo[] = [
  { kind: 'bear', name: '북극곰', color: '#3E6FC0' },
  { kind: 'fox', name: '여우', color: '#E07A35' },
  { kind: 'frog', name: '개구리', color: '#5FA34A' },
  { kind: 'rabbit', name: '토끼', color: '#E386A8' },
  { kind: 'duck', name: '오리', color: '#E3B12C' },
  { kind: 'penguin', name: '펭귄', color: '#8A5CC2' },
  { kind: 'cat', name: '고양이', color: '#7C8796' },
  { kind: 'panda', name: '판다', color: '#2F9C8F' },
  { kind: 'lion', name: '사자', color: '#C2453B' },
  { kind: 'owl', name: '부엉이', color: '#8A5A3B' },
  { kind: 'pig', name: '돼지', color: '#E8806E' },
  { kind: 'koala', name: '코알라', color: '#3AA6C9' },
]
const UNKNOWN: CritterInfo = { kind: 'cat', name: '손님', color: '#9A8F80' }

// 판 안 자리 → 캐릭터. 자리를 못 찾으면(판에 없는 사람) 손님
export function slotOf(players: readonly { id: string }[], id: string) { return players.findIndex(p => p.id === id) }
export function critterAt(slot: number): CritterInfo { return slot >= 0 ? CRITTERS[slot % CRITTERS.length] : UNKNOWN }
export function critterOf(players: readonly { id: string }[], id: string): CritterInfo { return critterAt(slotOf(players, id)) }

const INK = '#2B2118'
const OUT = 'rgba(43,33,24,.28)'
const sw = { stroke: OUT, strokeWidth: 0.8 }

type Parts = { back?: ReactNode; body: string; head?: ReactNode; front?: ReactNode }

// 몸통·머리 모양은 동물마다, 빛(클레이 질감)은 같은 그라데이션을 위에 한 번 더 덮는다
function art(kind: CritterKind, hi: string): Parts {
  const Eyes = ({ y = 31, dx = 6, r = 1.9 }: { y?: number; dx?: number; r?: number }) => (
    <>
      <circle cx={30 - dx} cy={y} r={r} fill={INK} /><circle cx={30 + dx} cy={y} r={r} fill={INK} />
      <circle cx={30 - dx + 0.6} cy={y - 0.7} r={r * 0.32} fill="#fff" /><circle cx={30 + dx + 0.6} cy={y - 0.7} r={r * 0.32} fill="#fff" />
    </>
  )
  const Cheeks = ({ y = 35.5, c = '#F08C8C' }: { y?: number; c?: string }) => (
    <><ellipse cx="20.5" cy={y} rx="2.6" ry="1.6" fill={c} opacity=".45" /><ellipse cx="39.5" cy={y} rx="2.6" ry="1.6" fill={c} opacity=".45" /></>
  )
  const head = (fill: string, rx = 16, ry = 15.5, cy = 30) => (
    <><ellipse cx="30" cy={cy} rx={rx} ry={ry} fill={fill} {...sw} /><ellipse cx="30" cy={cy} rx={rx} ry={ry} fill={`url(#${hi})`} /></>
  )
  const Scarf = ({ c }: { c: string }) => (
    <><rect x="17.5" y="43" width="25" height="5.4" rx="2.7" fill={c} {...sw} /><rect x="33" y="45" width="5" height="9.5" rx="2" fill={c} {...sw} transform="rotate(10 35 47)" /><rect x="17.5" y="43" width="25" height="2" rx="1" fill="#fff" opacity=".25" /></>
  )
  switch (kind) {
    case 'bear': return {
      body: '#F3F0EA',
      head: <>
        <circle cx="17" cy="18" r="5.6" fill="#F3F0EA" {...sw} /><circle cx="43" cy="18" r="5.6" fill="#F3F0EA" {...sw} />
        <circle cx="17" cy="18" r="2.8" fill="#D9CDBE" /><circle cx="43" cy="18" r="2.8" fill="#D9CDBE" />
        {head('#F3F0EA')}
        <ellipse cx="30" cy="36.5" rx="6.6" ry="4.8" fill="#FFFDF8" />
        <ellipse cx="30" cy="34.4" rx="2.3" ry="1.7" fill={INK} />
        <Eyes y={30.5} /><Cheeks y={36} />
      </>,
      front: <Scarf c="#3E6FC0" />,
    }
    case 'fox': return {
      back: <>
        <path d="M37 57C52 60 58 46 52 33C49 44 44 49 37 50Z" fill="#E07A35" {...sw} />
        <path d="M52 33C55 38 55 43 53 47C50 44 49 39 52 33Z" fill="#FFF8EE" />
      </>,
      body: '#E07A35',
      head: <>
        <path d="M14.5 24L17 7.5L27 16Z" fill="#E07A35" {...sw} /><path d="M45.5 24L43 7.5L33 16Z" fill="#E07A35" {...sw} />
        <path d="M16.6 13L17 7.5L20.4 10.6Z" fill="#4A3020" /><path d="M43.4 13L43 7.5L39.6 10.6Z" fill="#4A3020" />
        {head('#E07A35')}
        <path d="M16.5 32Q21 41.5 30 41Q39 41.5 43.5 32Q37 36.4 30 36Q23 36.4 16.5 32Z" fill="#FFF8EE" />
        <ellipse cx="30" cy="38" rx="1.9" ry="1.4" fill={INK} />
        <Eyes y={30} />
      </>,
      front: <ellipse cx="30" cy="54" rx="7" ry="6.5" fill="#FFF8EE" opacity=".9" />,
    }
    case 'frog': return {
      body: '#6DB052',
      head: <>
        <circle cx="20.5" cy="18.5" r="6.8" fill="#6DB052" {...sw} /><circle cx="39.5" cy="18.5" r="6.8" fill="#6DB052" {...sw} />
        {head('#6DB052', 18, 13, 31)}
        <circle cx="20.5" cy="18" r="4.4" fill="#fff" /><circle cx="39.5" cy="18" r="4.4" fill="#fff" />
        <circle cx="21" cy="18.6" r="2.3" fill={INK} /><circle cx="39" cy="18.6" r="2.3" fill={INK} />
        <circle cx="21.7" cy="17.8" r=".7" fill="#fff" /><circle cx="39.7" cy="17.8" r=".7" fill="#fff" />
        <path d="M21 34.5Q30 41 39 34.5" fill="none" stroke={INK} strokeWidth="1.5" strokeLinecap="round" />
        <Cheeks y={33.5} c="#F08C8C" />
      </>,
      front: <ellipse cx="30" cy="54" rx="8" ry="6.5" fill="#D9EBB8" />,
    }
    case 'rabbit': return {
      body: '#F8EFF1',
      head: <>
        <ellipse cx="22.5" cy="10" rx="4.8" ry="12.5" fill="#F8EFF1" {...sw} transform="rotate(-9 22.5 14)" />
        <ellipse cx="37.5" cy="10" rx="4.8" ry="12.5" fill="#F8EFF1" {...sw} transform="rotate(9 37.5 14)" />
        <ellipse cx="22.5" cy="10.5" rx="2.2" ry="9" fill="#F2A7BE" transform="rotate(-9 22.5 14)" />
        <ellipse cx="37.5" cy="10.5" rx="2.2" ry="9" fill="#F2A7BE" transform="rotate(9 37.5 14)" />
        {head('#F8EFF1', 15.5, 14.5, 32)}
        <path d="M28.2 35.2h3.6l-1.8 2z" fill="#E8789A" />
        <rect x="28.6" y="37.4" width="2.8" height="2.6" rx=".6" fill="#fff" stroke={OUT} strokeWidth=".5" />
        <Eyes y={32} /><Cheeks y={36.5} c="#F07AA0" />
      </>,
      front: <path d="M24 44l6 2.6 6-2.6-1 4.6-5-1.8-5 1.8z" fill="#E386A8" {...sw} />,
    }
    case 'duck': return {
      body: '#F4CB4C',
      head: <>
        {head('#F4CB4C')}
        <path d="M28.5 15.5q-3.5-6 1.6-7.8q-1 3.4 1.4 7.2" fill="#F4CB4C" {...sw} />
        <ellipse cx="30" cy="36.4" rx="8.4" ry="3.4" fill="#E8892C" {...sw} />
        <ellipse cx="30" cy="35.2" rx="6.6" ry="1.6" fill="#F3A54B" />
        <Eyes y={29.5} dx={6.4} /><Cheeks y={33.5} c="#F0906E" />
      </>,
      front: <>
        <ellipse cx="17.6" cy="51" rx="3.4" ry="6" fill="#E9B93A" {...sw} transform="rotate(20 17.6 51)" />
        <ellipse cx="42.4" cy="51" rx="3.4" ry="6" fill="#E9B93A" {...sw} transform="rotate(-20 42.4 51)" />
      </>,
    }
    case 'penguin': return {
      body: '#2F3542',
      head: <>
        {head('#2F3542')}
        <path d="M30 22.5C24 19 16.5 23 17.5 31.5C18.5 39 24 43 30 43C36 43 41.5 39 42.5 31.5C43.5 23 36 19 30 22.5Z" fill="#FBF8F2" />
        <path d="M27 35h6l-3 3.2z" fill="#E8892C" />
        <Eyes y={31} dx={5.4} /><Cheeks y={36} c="#F08C8C" />
      </>,
      front: <>
        <ellipse cx="30" cy="54.5" rx="7.6" ry="6.6" fill="#FBF8F2" />
        <Scarf c="#8A5CC2" />
      </>,
    }
    case 'cat': return {
      back: <path d="M40 56C50 56 52 48 48 42" fill="none" stroke="#9AA2AC" strokeWidth="3.4" strokeLinecap="round" />,
      body: '#A9B0B9',
      head: <>
        <path d="M15 24L16.5 10L26 17Z" fill="#A9B0B9" {...sw} /><path d="M45 24L43.5 10L34 17Z" fill="#A9B0B9" {...sw} />
        <path d="M17 18L17.6 12.5L22 16Z" fill="#E9B7BE" /><path d="M43 18L42.4 12.5L38 16Z" fill="#E9B7BE" />
        {head('#A9B0B9')}
        <path d="M27 16.5v4M30 15.6v4.6M33 16.5v4" stroke="#7D8590" strokeWidth="1.4" strokeLinecap="round" />
        <ellipse cx="30" cy="37" rx="5.6" ry="3.6" fill="#F1EEEA" />
        <path d="M28.4 34.6h3.2l-1.6 1.7z" fill="#E8789A" />
        <path d="M14.5 34.5l6 .8M14.8 38l6-.6M45.5 34.5l-6 .8M45.2 38l-6-.6" stroke="#6E7681" strokeWidth=".8" strokeLinecap="round" />
        <Eyes y={30.5} />
      </>,
    }
    case 'panda': return {
      body: '#F6F3EE',
      head: <>
        <circle cx="17" cy="18" r="5.6" fill="#2F3238" /><circle cx="43" cy="18" r="5.6" fill="#2F3238" />
        {head('#F6F3EE')}
        <ellipse cx="23.5" cy="31" rx="4" ry="5" fill="#2F3238" transform="rotate(25 23.5 31)" />
        <ellipse cx="36.5" cy="31" rx="4" ry="5" fill="#2F3238" transform="rotate(-25 36.5 31)" />
        <circle cx="24" cy="30.6" r="1.4" fill="#fff" /><circle cx="36" cy="30.6" r="1.4" fill="#fff" />
        <ellipse cx="30" cy="36.6" rx="2.2" ry="1.6" fill={INK} />
      </>,
      front: <>
        <ellipse cx="18.4" cy="51" rx="3.6" ry="5.6" fill="#2F3238" transform="rotate(18 18.4 51)" />
        <ellipse cx="41.6" cy="51" rx="3.6" ry="5.6" fill="#2F3238" transform="rotate(-18 41.6 51)" />
        <Scarf c="#2F9C8F" />
      </>,
    }
    case 'lion': return {
      body: '#E6B260',
      head: <>
        {Array.from({ length: 12 }, (_, k) => {
          const a = (k / 12) * Math.PI * 2
          return <circle key={k} cx={30 + Math.cos(a) * 16} cy={30 + Math.sin(a) * 16} r="6.2" fill="#B8702E" {...sw} />
        })}
        <circle cx="30" cy="30" r="17" fill="#B8702E" />
        {head('#E9B864', 13.5, 13)}
        <ellipse cx="30" cy="35.5" rx="5.6" ry="4" fill="#F7E2B8" />
        <ellipse cx="30" cy="33.6" rx="2.2" ry="1.5" fill="#6B3E22" />
        <Eyes y={29.5} dx={5} />
      </>,
    }
    case 'owl': return {
      body: '#8E6142',
      head: <>
        <path d="M15.5 21L17 9L25 16Z" fill="#8E6142" {...sw} /><path d="M44.5 21L43 9L35 16Z" fill="#8E6142" {...sw} />
        {head('#8E6142')}
        <circle cx="23.6" cy="29.5" r="6.2" fill="#F4E6CC" /><circle cx="36.4" cy="29.5" r="6.2" fill="#F4E6CC" />
        <circle cx="23.6" cy="29.8" r="3.3" fill="#E8A83A" /><circle cx="36.4" cy="29.8" r="3.3" fill="#E8A83A" />
        <circle cx="23.6" cy="29.8" r="1.9" fill={INK} /><circle cx="36.4" cy="29.8" r="1.9" fill={INK} />
        <circle cx="24.3" cy="29" r=".6" fill="#fff" /><circle cx="37.1" cy="29" r=".6" fill="#fff" />
        <path d="M28.4 34.4h3.2L30 38.2z" fill="#E8A83A" />
      </>,
      front: <>
        <ellipse cx="30" cy="54" rx="8" ry="7" fill="#D8B98E" />
        <path d="M26 51.5l2 1.6 2-1.6 2 1.6 2-1.6M26 55.5l2 1.6 2-1.6 2 1.6 2-1.6" fill="none" stroke="#A67C55" strokeWidth=".9" />
      </>,
    }
    case 'pig': return {
      back: <path d="M42 54q5 1 4-3q-1-3-3 0" fill="none" stroke="#E08A7C" strokeWidth="1.6" strokeLinecap="round" />,
      body: '#F4A797',
      head: <>
        <path d="M16 22L15.5 12L24.5 17Z" fill="#F4A797" {...sw} /><path d="M44 22L44.5 12L35.5 17Z" fill="#F4A797" {...sw} />
        {head('#F4A797')}
        <ellipse cx="30" cy="36" rx="6.2" ry="4.4" fill="#E88A7A" {...sw} />
        <ellipse cx="28" cy="36" rx="1.1" ry="1.6" fill="#B8584C" /><ellipse cx="32" cy="36" rx="1.1" ry="1.6" fill="#B8584C" />
        <Eyes y={29} />
      </>,
    }
    case 'koala': return {
      body: '#A2AAB4',
      head: <>
        <circle cx="14" cy="23" r="8.2" fill="#A2AAB4" {...sw} /><circle cx="46" cy="23" r="8.2" fill="#A2AAB4" {...sw} />
        <circle cx="14.6" cy="23.4" r="4.8" fill="#F1EEEA" /><circle cx="45.4" cy="23.4" r="4.8" fill="#F1EEEA" />
        {head('#A2AAB4', 15, 14.5, 31)}
        <ellipse cx="30" cy="35" rx="3.8" ry="4.8" fill="#3A3F47" />
        <Eyes y={29.5} dx={7} />
      </>,
      front: <ellipse cx="30" cy="54" rx="7" ry="6" fill="#E3E6EA" />,
    }
  }
}

// full: 받침대 위 전신 / face: 머리만(목록·순위)
export function Critter({ info, size = 32, mode = 'full', ring = false }: { info: CritterInfo; size?: number; mode?: 'full' | 'face'; ring?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const hi = `cbHi${uid}`
  const p = art(info.kind, hi)
  const face = mode === 'face'
  const vb = face ? '8 8 44 44' : '4 0 52 72'
  const h = face ? size : size * 72 / 52
  return (
    <svg viewBox={vb} width={size} height={h} aria-hidden="true" data-critter={info.kind} style={{ overflow: 'visible', flexShrink: 0, display: 'block' }}>
      <defs>
        <radialGradient id={hi} cx="36%" cy="28%" r="78%">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset=".42" stopColor="#fff" stopOpacity=".06" />
          <stop offset=".8" stopColor="#000" stopOpacity=".1" />
          <stop offset="1" stopColor="#000" stopOpacity=".24" />
        </radialGradient>
      </defs>
      {!face && (
        <>
          {/* 받침대 — 플레이어 색 원판, 차례면 금색 고리 */}
          <ellipse cx="30" cy="66.5" rx="22" ry="5" fill="#19243B" opacity=".22" />
          {ring && <ellipse cx="30" cy="64" rx="24.5" ry="8" fill="none" stroke="#C5A064" strokeWidth="2.6" />}
          <ellipse cx="30" cy="64.6" rx="20" ry="6.4" fill={info.color} />
          <ellipse cx="30" cy="64.6" rx="20" ry="6.4" fill="#000" opacity=".22" />
          <ellipse cx="30" cy="62.6" rx="20" ry="6.2" fill={info.color} stroke="rgba(0,0,0,.18)" strokeWidth=".8" />
          <ellipse cx="27" cy="61.4" rx="12" ry="3" fill="#fff" opacity=".28" />
        </>
      )}
      {!face && p.back}
      {!face && <><ellipse cx="30" cy="52" rx="13" ry="11" fill={p.body} {...sw} /><ellipse cx="30" cy="52" rx="13" ry="11" fill={`url(#${hi})`} /></>}
      {!face && p.front}
      {p.head}
    </svg>
  )
}

// 얼굴 동그라미(목록·순위 작은 자리) — 플레이어 색 테두리
export function CritterBadge({ info, size = 26, ring }: { info: CritterInfo; size?: number; ring?: boolean }) {
  return (
    <span className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-full"
      style={{ width: size, height: size, background: '#FFFFFF', boxShadow: `inset 0 0 0 ${Math.max(1.5, size / 14)}px ${info.color}${ring ? ', 0 0 0 2px #C5A064' : ''}` }}>
      <span style={{ marginTop: size * 0.1 }}><Critter info={info} mode="face" size={size * 0.94} /></span>
    </span>
  )
}
