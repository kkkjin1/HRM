// 이그니스 부동산게임(회사 한 바퀴) 그림 모음 — 칸 아이콘·말·주사위·동전. 모두 인라인 SVG(이미지 파일 없음, 한 판 탭을 열 때만 받는다).
// 아이콘 규칙: 40×40 칸, 진한 갈색 외곽선 1.4px, 면은 2~3색 무광, 아래쪽에 옅은 그림자 하나. 모서리 칸은 금색 선 아이콘(남색 바탕용).
import type { ReactNode } from 'react'

const INK = '#2B3445'
const S = { stroke: INK, strokeWidth: 1.4, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }
const Shadow = () => <ellipse cx="20" cy="35.5" rx="12" ry="2" fill="#2B3445" opacity=".12" />
const Svg = ({ children, size = 40 }: { children: ReactNode; size?: number }) => (
  <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">{children}</svg>
)

// 칸 번호 → 아이콘(장소 16 + 깜짝 카드)
const PLACE: Record<number, ReactNode> = {
  // 로비 — 안내 데스크와 화분
  1: <><Shadow /><rect x="7" y="20" width="22" height="13" rx="1.5" fill="#E9DCC4" {...S} /><rect x="7" y="20" width="22" height="4" fill="#C9B596" {...S} /><rect x="30" y="25" width="5" height="8" rx="1" fill="#B9845A" {...S} /><path d="M32.5 25c-3-3-3-7 0-10 3 3 3 7 0 10z" fill="#7FA46E" {...S} /></>,
  // 탕비실 — 커피잔
  2: <><Shadow /><path d="M9 15h18v10a7 7 0 0 1-7 7h-4a7 7 0 0 1-7-7z" fill="#F4F6FA" {...S} /><path d="M27 18h2.5a3.5 3.5 0 0 1 0 7H26" fill="none" {...S} /><path d="M11 17h14v3H11z" fill="#8A5A3B" /><path d="M14 6c-1.5 2 1.5 3 0 5M19 5c-1.5 2 1.5 3 0 5M24 6c-1.5 2 1.5 3 0 5" fill="none" stroke="#A7B0BD" strokeWidth="1.3" strokeLinecap="round" /></>,
  // 소회의실 — 둥근 탁자와 의자
  4: <><Shadow /><ellipse cx="20" cy="19" rx="11" ry="4" fill="#C08A5C" {...S} /><path d="M20 23v10M16 33h8" fill="none" {...S} /><path d="M5 14v19M5 24h5v9" fill="none" stroke="#5C4A3A" strokeWidth="2" strokeLinecap="round" /><path d="M35 14v19M35 24h-5v9" fill="none" stroke="#5C4A3A" strokeWidth="2" strokeLinecap="round" /></>,
  // 대회의실 — 발표 화면과 막대 그래프
  5: <><Shadow /><rect x="6" y="7" width="28" height="19" rx="1.5" fill="#F4F6FA" {...S} /><rect x="10" y="18" width="3.5" height="5" fill="#4F6FA3" /><rect x="15.5" y="15" width="3.5" height="8" fill="#4F6FA3" /><rect x="21" y="12" width="3.5" height="11" fill="#4F6FA3" /><rect x="26.5" y="10" width="3.5" height="13" fill="#C5A064" /><path d="M20 26v6M14 33l6-3 6 3" fill="none" {...S} /></>,
  // 라운지 — 소파
  7: <><Shadow /><rect x="8" y="13" width="24" height="11" rx="3" fill="#4F6FA3" {...S} /><rect x="5" y="19" width="30" height="9" rx="3" fill="#5D7DB2" {...S} /><path d="M8 28v4M32 28v4" fill="none" {...S} /><path d="M20 21v7" stroke="#3E5A8A" strokeWidth="1.2" /></>,
  // 옥상정원 — 화분 새싹
  8: <><Shadow /><path d="M12 25h16l-2 9H14z" fill="#B9845A" {...S} /><path d="M20 25V13" fill="none" {...S} /><path d="M20 17c-6 0-9-4-9-8 5 0 9 3 9 8z" fill="#7FA46E" {...S} /><path d="M20 14c0-5 4-8 9-8 0 4-3 8-9 8z" fill="#93B57F" {...S} /></>,
  // 사내 카페 — 빨대 꽂은 음료
  10: <><Shadow /><path d="M12 13h16l-2 20H14z" fill="#E8D3B5" {...S} /><path d="M12.6 19h14.8l-1.3 14H14z" fill="#9B6B47" /><path d="M12 13h16" {...S} /><rect x="11" y="10" width="18" height="3" rx="1" fill="#F4F6FA" {...S} /><path d="M21 10l3-6h3" fill="none" stroke="#B5524F" strokeWidth="1.8" strokeLinecap="round" /></>,
  // 헬스장 — 아령
  11: <><Shadow /><rect x="11" y="18" width="18" height="4" rx="1" fill="#8B8F98" {...S} /><rect x="5" y="12" width="5" height="16" rx="1.5" fill="#5A606C" {...S} /><rect x="30" y="12" width="5" height="16" rx="1.5" fill="#5A606C" {...S} /><rect x="2.5" y="15" width="3" height="10" rx="1" fill="#454A55" {...S} /><rect x="34.5" y="15" width="3" height="10" rx="1" fill="#454A55" {...S} /></>,
  // 서버실 — 서버 랙
  13: <><Shadow /><rect x="10" y="5" width="20" height="29" rx="1.5" fill="#4A5160" {...S} />{[8, 15, 22, 29].map(y => <g key={y}><rect x="12.5" y={y - 0.5} width="15" height="4" rx=".8" fill="#5E6676" /><circle cx="25" cy={y + 1.5} r=".9" fill="#7FD18B" /><path d={`M14.5 ${y + 1.5}h6`} stroke="#9AA2B1" strokeWidth="1" /></g>)}</>,
  // 개발팀 — 노트북과 </>
  14: <><Shadow /><rect x="9" y="9" width="22" height="15" rx="1.5" fill="#4F6FA3" {...S} /><path d="M16.5 14l-2.5 2.5 2.5 2.5M23.5 14l2.5 2.5-2.5 2.5M21 13.5l-2 6" fill="none" stroke="#F4F6FA" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /><path d="M5 27h30l-2 4H7z" fill="#B7BCC6" {...S} /></>,
  // 디자인실 — 팔레트
  16: <><Shadow /><path d="M20 6C11 6 5 12 5 19c0 6 5 9 9 9 3 0 2-4 5-4s3 3 3 5c0 3 2 4 5 4 6 0 9-6 9-12C36 11 29 6 20 6z" fill="#E9DCC4" {...S} /><circle cx="12" cy="17" r="2.3" fill="#B5524F" /><circle cx="17" cy="11.5" r="2.3" fill="#C5A064" /><circle cx="24" cy="11" r="2.3" fill="#7FA46E" /><circle cx="29.5" cy="16" r="2.3" fill="#4F6FA3" /></>,
  // 스튜디오 — 카메라
  17: <><Shadow /><rect x="6" y="12" width="28" height="19" rx="2.5" fill="#3E434D" {...S} /><path d="M14 12l2-4h8l2 4" fill="#3E434D" {...S} /><circle cx="20" cy="21.5" r="6" fill="#5E6676" {...S} /><circle cx="20" cy="21.5" r="3" fill="#8FA3C7" /><rect x="27.5" y="14.5" width="3.5" height="2" rx=".6" fill="#C5A064" /></>,
  // 영업팀 — 서류가방
  19: <><Shadow /><rect x="6" y="13" width="28" height="19" rx="2.5" fill="#9B6B47" {...S} /><path d="M15 13v-3a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v3" fill="none" {...S} /><path d="M6 21h28" {...S} /><rect x="17.5" y="19" width="5" height="4.5" rx="1" fill="#C5A064" {...S} /></>,
  // 전시장 — 지붕 큰 전시관
  20: <><Shadow /><path d="M5 17L20 8l15 9z" fill="#4E9C95" {...S} /><rect x="7" y="17" width="26" height="16" fill="#F4F6FA" {...S} />{[11, 17, 23, 29].map(x => <path key={x} d={`M${x} 20v10`} stroke="#A7B0BD" strokeWidth="2" />)}<path d="M20 8V4l4 1.5L20 7" fill="#B5524F" stroke={INK} strokeWidth="1" /></>,
  // 비서실 — 전화 수화기
  22: <><Shadow /><path d="M11 7c2-1 4 0 4.5 2l1.5 4c.4 1.4-.4 2.6-1.6 3.2l-1.5.8c1.5 3.5 4.5 6.6 8 8l.8-1.5c.6-1.2 1.8-2 3.2-1.6l4 1.5c2 .6 3 2.5 2 4.5l-1 2c-1 2-3.5 3-6 2.2C16 29.5 10.5 24 8 15.6c-.8-2.5.2-5 2.2-6z" fill="#B5524F" {...S} /></>,
  // 임원실 — 정장과 넥타이
  23: <><Shadow /><path d="M6 33c0-9 4-14 9-15l5 4 5-4c5 1 9 6 9 15z" fill="#2E3A55" {...S} /><path d="M15 18l5 4 5-4-2-3h-6z" fill="#F4F6FA" {...S} /><path d="M20 22l-1.6 2.5L20 32l1.6-7.5z" fill="#B5524F" stroke={INK} strokeWidth="1" strokeLinejoin="round" /><circle cx="20" cy="10" r="5" fill="#E9C9A6" {...S} /></>,
}
// 깜짝 카드 — 선물 상자
const GIFT = <><Shadow /><rect x="7" y="16" width="26" height="17" rx="1.5" fill="#B5524F" {...S} /><rect x="5" y="11" width="30" height="6" rx="1.5" fill="#C9625E" {...S} /><path d="M20 11v22" stroke="#C5A064" strokeWidth="4" /><path d="M20 11c-2-5-8-6-8-2 0 3 5 2 8 2zM20 11c2-5 8-6 8-2 0 3-5 2-8 2z" fill="#C5A064" {...S} /></>

export function TileIcon({ i, size = 40 }: { i: number; size?: number }) {
  const g = PLACE[i] ?? GIFT
  return <Svg size={size}>{g}</Svg>
}

// 모서리 칸(남색 바탕) — 금색 선 아이콘
const G = { stroke: '#D9B878', strokeWidth: 1.6, fill: 'none', strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }
const CORNER: Record<number, ReactNode> = {
  // 출근 — 문으로 들어가는 화살표
  0: <><rect x="17" y="6" width="16" height="28" rx="1.5" {...G} /><path d="M5 20h17M17 15l5 5-5 5" {...G} /><circle cx="28.5" cy="20.5" r="1" fill="#D9B878" /></>,
  // 야근 — 초승달과 별
  6: <><path d="M26 7a12 12 0 1 0 7 20A10 10 0 0 1 26 7z" fill="#D9B878" stroke="#D9B878" strokeWidth="1.2" strokeLinejoin="round" /><path d="M9 9l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM14 4.5l.6 1.2 1.2.6-1.2.6-.6 1.2-.6-1.2-1.2-.6 1.2-.6z" fill="#F4F6FA" /></>,
  // 연차 — 파라솔과 모래
  12: <><path d="M6 17a14 11 0 0 1 28 0z" fill="#D9B878" stroke="#D9B878" strokeWidth="1.2" strokeLinejoin="round" /><path d="M13 17c0-5 3-9 7-11M27 17c0-5-3-9-7-11" stroke="#19243B" strokeWidth="1.2" fill="none" /><path d="M20 17v14" {...G} /><path d="M6 33c5-3 23-3 28 0" {...G} /></>,
  // 출장 — 비행기
  18: <><path d="M5 22l8-1 7-12h4l-3 11 9-1 3-4h3l-2 7 2 7h-3l-3-4-9-1 3 11h-4l-7-12-8-1z" fill="#D9B878" stroke="#D9B878" strokeWidth="1" strokeLinejoin="round" /></>,
}
export function CornerIcon({ i, size = 44 }: { i: number; size?: number }) {
  return <Svg size={size}>{CORNER[i]}</Svg>
}

// 작은 금화
export function Coin({ size = 13 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="8" cy="8" r="7" fill="#C5A064" stroke="#8C6A35" strokeWidth="1" />
      <circle cx="8" cy="8" r="4.6" fill="none" stroke="#E8D3A3" strokeWidth="1" />
      <path d="M6.6 5.6h2.2a1.3 1.3 0 0 1 0 2.6H6.6zm0 2.6h2.5a1.3 1.3 0 0 1 0 2.6H6.6z" fill="none" stroke="#7A5A2A" strokeWidth=".9" />
    </svg>
  )
}

// 주사위 한 면(눈 1~6)
const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]], 5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
}
export function DieFace({ n, size = 64 }: { n: number; size?: number }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      {(PIPS[n] ?? PIPS[1]).map(([x, y], k) => <circle key={k} cx={x} cy={y} r={n === 1 ? 11 : 8.5} fill={n === 1 ? '#9E3B36' : '#19243B'} />)}
    </svg>
  )
}

// 작은 주사위(제목 줄)
export function DieGlyph({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="4.5" fill="#F4F6FA" stroke="#C5A064" strokeWidth="1.4" />
      {[[8, 8], [16, 8], [12, 12], [8, 16], [16, 16]].map(([x, y], k) => <circle key={k} cx={x} cy={y} r="1.7" fill="#19243B" />)}
    </svg>
  )
}

// EGNIS 워드마크 위 작은 건물 표시
export function BuildingMark({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M4 21V9l8-5 8 5v12z" fill="none" stroke="#C5A064" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M9 21v-5h6v5M8 11h2M14 11h2M8 14h2M14 14h2" stroke="#C5A064" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

// 우승 트로피(금색 선)
export function Trophy({ size = 64 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <ellipse cx="20" cy="36" rx="11" ry="1.8" fill="#2B3445" opacity=".14" />
      <path d="M12 6h16v8a8 8 0 0 1-16 0z" fill="#D9B878" stroke="#8C6A35" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M12 9H7.5c0 4.5 2 7 5.5 7.5M28 9h4.5c0 4.5-2 7-5.5 7.5" fill="none" stroke="#8C6A35" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M18 22h4v5h-4z" fill="#C5A064" stroke="#8C6A35" strokeWidth="1.2" />
      <rect x="13" y="27" width="14" height="6" rx="1" fill="#19243B" stroke="#8C6A35" strokeWidth="1.2" />
      <path d="M15.5 8.5v5" stroke="#F4F6FA" strokeWidth="1.4" strokeLinecap="round" opacity=".7" />
    </svg>
  )
}
