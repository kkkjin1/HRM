'use client'

// 🏠 호떡 집(2026-12-01) — 강아지보다 크게 직접 그린다. 두 겹으로 나눠 강아지를 사이에 끼운다:
//   back  = 문 안쪽(어두운 속 + 방석) · 강아지보다 뒤
//   front = 벽·지붕(문 자리는 뚫림) · 강아지보다 앞 → 문 안에 누운 호떡이 보이고 몸 끝은 벽에 가린다
// viewBox 120×110, 바닥 y=110. 문 = 가로 28~92, 위 끝 y≈54 아치.
export type HouseKind = 'house_box' | 'house_wood' | 'house_red'
export const HOUSE_RATIO = 110 / 120
const DOOR = 'M28 110 V86 A32 32 0 0 1 92 86 V110 Z'

export default function PetHouse({ kind, layer, width, night }: { kind: HouseKind; layer: 'back' | 'front'; width: number; night?: boolean }) {
  const h = Math.round(width * HOUSE_RATIO)
  return (
    <svg viewBox="0 0 120 110" width={width} height={h} style={{ display: 'block', overflow: 'visible' }} aria-hidden>
      {layer === 'back' ? <Inside night={night} /> : kind === 'house_box' ? <BoxFront /> : kind === 'house_wood' ? <WoodFront /> : <RedFront />}
    </svg>
  )
}

function Inside({ night }: { night?: boolean }) {
  return (
    <g>
      <path d={DOOR} fill={night ? '#241A14' : '#4A3526'} />
      <path d="M28 96 A32 14 0 0 1 92 96 V110 H28 Z" fill="#000" opacity={0.18} />
      {/* 방석 */}
      <ellipse cx={60} cy={106} rx={30} ry={5.5} fill="#E9A3A0" />
      <ellipse cx={60} cy={104.5} rx={26} ry={3.2} fill="#F4C2BF" />
    </g>
  )
}

const LINE = '#5A3E28'

function BoxFront() {
  return (
    <g>
      {/* 열린 뚜껑 날개 */}
      <path d="M12 42 L2 22 L56 26 L58 42 Z" fill="#D8AE73" stroke={LINE} strokeWidth={1.4} strokeLinejoin="round" />
      <path d="M108 42 L118 20 L64 25 L62 42 Z" fill="#CFA367" stroke={LINE} strokeWidth={1.4} strokeLinejoin="round" />
      <path fillRule="evenodd" d={`M10 40 H110 V110 H10 Z ${DOOR}`} fill="#C99A5B" stroke={LINE} strokeWidth={1.6} strokeLinejoin="round" />
      <rect x={10} y={40} width={100} height={7} fill="#B98A4E" />
      <rect x={52} y={40} width={16} height={14} fill="#E8D7AE" opacity={0.85} />
      <text x={98} y={104} fontSize={7} fill="#7A5634" textAnchor="middle" fontWeight={700}>↑↑</text>
    </g>
  )
}

function WoodFront() {
  const planks = [58, 70, 82, 94, 106].map(y => <path key={y} d={`M14 ${y} H106`} stroke="#8A5C30" strokeWidth={1} opacity={0.55} />)
  return (
    <g>
      <g>
        <path fillRule="evenodd" d={`M14 48 H106 V110 H14 Z ${DOOR}`} fill="#B07A43" stroke={LINE} strokeWidth={1.6} strokeLinejoin="round" />
        <clipPath id="pet-wood-walls"><path clipRule="evenodd" fillRule="evenodd" d={`M14 48 H106 V110 H14 Z ${DOOR}`} /></clipPath>
        <g clipPath="url(#pet-wood-walls)">{planks}</g>
      </g>
      <path d={DOOR} fill="none" stroke="#7A4E2A" strokeWidth={4} />
      {/* 지붕 */}
      <path d="M60 4 L-2 52 L8 58 L60 18 L112 58 L122 52 Z" fill="#7A4E2A" stroke={LINE} strokeWidth={1.6} strokeLinejoin="round" />
      <path d="M60 18 L8 58 H112 Z" fill="#B07A43" stroke={LINE} strokeWidth={1.2} />
      <circle cx={60} cy={38} r={6} fill="#5A3E28" />
      <circle cx={60} cy={38} r={3.6} fill="#F2D38C" />
    </g>
  )
}

function RedFront() {
  return (
    <g>
      {/* 굴뚝 */}
      <rect x={84} y={6} width={12} height={26} fill="#A8463C" stroke={LINE} strokeWidth={1.3} />
      <rect x={82} y={4} width={16} height={5} fill="#8E3A31" stroke={LINE} strokeWidth={1.2} />
      <path fillRule="evenodd" d={`M14 50 H106 V110 H14 Z ${DOOR}`} fill="#F3E3C3" stroke={LINE} strokeWidth={1.6} strokeLinejoin="round" />
      <path d={DOOR} fill="none" stroke="#D9483B" strokeWidth={4} />
      {/* 지붕 */}
      <path d="M60 6 L-4 56 H124 Z" fill="#D9483B" stroke={LINE} strokeWidth={1.6} strokeLinejoin="round" />
      <path d="M60 6 L-4 56 H124 Z" fill="url(#pet-roof-tiles)" opacity={0.35} />
      <defs>
        <pattern id="pet-roof-tiles" width={10} height={8} patternUnits="userSpaceOnUse"><path d="M0 8 Q5 2 10 8" fill="none" stroke="#8E2A22" strokeWidth={1} /></pattern>
      </defs>
      {/* 문패 */}
      <rect x={44} y={34} width={32} height={12} rx={3} fill="#FFF8E7" stroke={LINE} strokeWidth={1.1} />
      <text x={60} y={43} fontSize={8} textAnchor="middle" fill="#6B3A20" fontWeight={800}>호떡</text>
    </g>
  )
}
