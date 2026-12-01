'use client'

// 오늘의 운동장 — 상단 🎮 아이콘으로 여는 플로팅 팝업(드래그 이동, ✕/Esc 닫기).
// 열면 먼저 🏟 광장(Plaza.tsx, 2026-11-03): 접속한 팀원이 모이는 공용 공간. 입구에서 Space로 퇴근길·레이싱·차고·대결에 들어가고,
// 어디 가 있는지('plaza' 방송의 where)와 오늘 소식(칼퇴·레이스·대결 결과)이 광장에 보인다. 아래 설명은 퇴근길(그날의 칼퇴 게임) 무대.
// 옆에서 본 무대: 🏢 야근 사무실 — ⛰ 퇴근산 — 🏠 칼퇴 집. 각자 야구 캐릭터(장착 장비 그대로) + 닉네임.
// ←→ 걷기(↑↓ 없음 — 앞뒤 자리는 처음 배치로만 엇갈린다) · Space = 평지에선 휘두르기 / 산(사무실 쪽 비탈)에선 점프 / 칼퇴한 사람은 집 쪽 비탈에서 💣 업무 폭탄.
// 산 넘기는 별도 화면 없이 그 자리에서: 정상에서 굴러오는 공용 장애물(lib/playground.ts)을 피해 정상을 넘으면 칼퇴.
// 걸리거나 바로 뒷사람에게 붙잡히면(산에서 앞사람 바로 뒤 Space = 붙잡기) 사무실 쪽 기슭으로 굴러떨어지고 하루 기회(fallLimit — 게임마다 다름)가 줄어든다. 한 마디는 그날만 보인다.
// 퇴근길(무대+게임)은 날짜마다 랜덤으로 바뀐다(lib/playground.ts modeOf·MODES, 그림은 stages.tsx):
// 월 퇴근산 산사태 / 화 사무실 복도 탈출 / 수 업무 탄막 피하기 / 목 옥상 양궁 / 금 단체 줄넘기(+불꽃).
// 🏎 레이싱 버튼: 레이스를 열면 운동장을 연 팀원 누구나 참가(모자라면 🤖 CPU), ←→ 차선·❓ 아이템(🚀🍌📧)·⏩ 발판(RaceArena, lib/race.ts).
// 🚗 내 차고: 선호 구단 도색 + 🪙 코인(완주 보상)으로 팀 버전 부품(RaceGarage, lib/raceGarage.ts, supabase/add_race_garage.sql).
// ⚔ 대결 버튼: 🏸 배드민턴 1:1·2:2 방(BadmintonArena). 🤺 펜싱은 2026-11-18 삭제 — 옛 화면의 펜싱 신청은 무시. 로컬(dev)에선 상단에서 골라 볼 수 있다.
// 대결장의 💥 결재 포격전 탭: 차례제 포격(1:1·2:2·3:3, 빈자리 CPU) — 방 모집 useFortRooms, 화면 FortArena, 전적·꾸미기 useFortProfile(add_fort.sql).
//
// 실시간: Realtime 채널 하나(presence = 접속 표시, broadcast = 이동·휘두르기·붙잡기·폭탄·결과·한마디).
// 저장: playground_state(member_id, day) 1행 — 자리(x, y=앞뒤), 칼퇴 여부(side), 한 마디, 굴러떨어진 횟수(attempts).

import GameArena, { AR, DPad, HoldButton, Joystick, Pill, exitFullscreen, useGameLayout } from './GameArena'
import { FULL_MAX_ZOOM } from './fullStage'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { createClient } from '@/lib/supabase/client'
import { useMembers } from '@/lib/useMembers'
import { useAuthEmail } from '@/lib/useBaseball'
import { useCurrentMember } from '@/lib/useCurrentMember'
import { getServerOffset, kstDate } from '@/lib/serverClock'
import { displayName } from '@/lib/members'
import { DOODLE_PALETTE } from '@/lib/data'
import { CharacterSprite } from '@/components/baseball/three/Sprite3D'
import { NO_EQUIP, equipFromSlots, fullSetTeam, type Equip } from '@/lib/baseballGear'
import {
  ARCH_LINE, ARCH_PASS, ARCH_SHOTS, ARENA_L, ARENA_R, ARROW_G, ARROW_VMAX, BOMB_COOLDOWN_MS, CLIMB_SPEED, DEPTH_SPEED, DESCEND_SPEED,
  BOOTH_BOX, BOOTH_X, atBooth, isMiniMode, CURL_PASS, CURL_STONES, DODGE_SURVIVE_MS, EDGE, GRAVITY, H, HACK_BOX, HACK_X, JUMP_V, KNOCKBACK, MESSAGE_MAX, MODES, MODE_ORDER, MTN_L, MTN_R,
  PATROL_CYCLE_MS, PEAK_X, ROPE_CLEAR, ROPE_HALF_MS, ROPE_L, ROPE_PERIOD_MS, ROPE_R, SHOT_SPEED, SWING_COOLDOWN_MS, W, WALK_SPEED,
  ARCH_BOX, angleAt, arrowPos, arrowScore, atArchLine, bombObstacle, bossCatching, bossLook, clampFlat, dropShadows, grabTarget, hitBy,
  STONE_VMAX, STONE_X0, SWEEP_WINDOW_MS, atHack, curlPowerAt, curlScore, inArena, stoneStep, inRope, liveObstacles, liveShots, modeOf, fallLimit, onClimbSide, onHomeSlope, onMountain, powerAt, ropeAngle,
  ropeBeat, ropeNeed, shotHit, spawnOf, surfaceY, swingTargets, targetH, windAt,
  type BossLook, type Mode, type Obstacle, type Side,
} from '@/lib/playground'
import { ModeLayer, STAGE_KEYFRAMES, StageArt, type ArcheryView, type CurlingView, type DodgeView, type RopeView } from '@/components/playground/stages'
import DuelArena, { type DuelMsg } from '@/components/playground/DuelArena'
import BadmintonArena, { type BmSeat } from '@/components/playground/BadmintonArena'
import { BM_HELP } from '@/lib/badminton'
import { bmSeatsOf, seatTeam, useBadmintonRooms, type BmGameRelay, type BmRoomMsg } from '@/lib/useBadmintonRooms'
import RaceArena, { type RaceMsg } from '@/components/playground/RaceArena'
import RaceGarage from '@/components/playground/RaceGarage'
import PlazaMenu, { type PlazaInvite } from '@/components/playground/PlazaMenu'
import { kitNumber } from '@/lib/soccerKit'
import { carInfo } from '@/lib/raceCars'
import Plaza, { PLAZA_H, PLAZA_SPOTS, SOCCER_ON, plazaSpawn, type PlazaPerson, type PlazaSpotKey, type PlazaWhere } from '@/components/playground/Plaza'
import { RACE_ADMIN_EMAIL, carOf, partInfo, useRaceGarage } from '@/lib/raceGarage'
import { cabinViewOf, rearOfRow } from '@/lib/raceInterior'
import { COUNTDOWN_MS, LOBBY_MS, RACE_PROTO } from '@/lib/race'
import TouchPad from '@/components/playground/TouchPad'
import CommuteMini from '@/components/playground/CommuteMini'
import { miniSeed, type MiniEnd, type MiniKind } from '@/lib/commuteMini'
import { useSeatDrag } from '@/components/playground/useSeatDrag'
import { DUEL_GAMES, isDuelGame, type DSide, type DuelGame } from '@/lib/duel'
import FortArena, { Fortress, type FortGameMsg } from '@/components/playground/FortArena'
import { MODE_LABEL, POOL, SKIN_ORDER, SPECIAL_ORDER, TEAM_COLOR, THEMES, THEME_ORDER, WEAPONS, skinNeedText, skinUnlocked, type FortMode, type FortState, type FortTheme } from '@/lib/fort'
import { isCpuId, seatsOf, slotTeam, useFortRooms, type FortRoomMsg, type ThemePick } from '@/lib/useFortRooms'
import { useFortProfile } from '@/lib/useFortProfile'
import GamepadIcon from '@/components/GamepadIcon'
import BombGame, { BombPracticeModal } from '@/components/playground/bomb/BombGame'
import BombCloset from '@/components/playground/bomb/BombCloset'
import Critter, { type CritterLook } from '@/components/playground/bomb/Critter'
import { TEAM_COLOR as BB_TEAM } from '@/components/playground/bomb/BombArena'
import { saveLook } from '@/lib/bombLook'
import { useBombCloset } from '@/lib/bombCloset'
import { BACKS as BB_BACKS, FACES as BB_FACES, HATS as BB_HATS, OUTFITS as BB_OUTFITS } from '@/components/playground/bomb/Critter'
import type { BombResult } from '@/components/playground/bomb/BombArena'
import { bbSeatsOf, useBombRooms, type BbGameRelay, type BbMapPick, type BbRoomMsg, type BbSize } from '@/lib/useBombRooms'
import { BIG_MAPS as BB_BIG_MAPS, MAPS as BB_MAPS, MAP_ORDER as BB_MAP_ORDER, SMALL_MAPS as BB_SMALL_MAPS } from '@/lib/bomb'
import PgModal from '@/components/playground/PgModal'
import { useSoccerHub } from '@/components/playground/soccer/SoccerHub'
import { useBrawlHub } from '@/components/playground/BrawlHub'
import { gameReward, rewardText } from '@/lib/coins'

type Row = { member_id: string; x: number; y: number; side: Side; message: string | null; attempts: number }
type Spot = { x: number; z: number; jy: number; side: Side; facing: 1 | -1; message: string | null; falls: number; tumbling: boolean }
type Toast = { id: number; text: string }
type Arrow = { id: string; angle: number; power: number; wind: number; firedAt: number; flight: number }
type RaceSession = { rid: string; seed: number; startAt: number; hostId: string; solo: boolean; offset: number }
type RaceOffer = { rid: string; host: string; seed: number; startAt: number; v?: number }
type DuelSession = { id: string; game: DuelGame; role: 'host' | 'guest'; vsCpu: boolean; mySide: DSide; oppId: string }
type LobbyMsg =
  | { type: 'invite'; id: string; from: string; to: string; game: DuelGame }
  | { type: 'accept'; id: string; from: string }
  | { type: 'decline'; id: string; from: string }
  | { type: 'cancel'; id: string; from: string }
  | { type: 'news'; id: string; text: string }

const POS_KEY = 'hrm_playground_widget_pos'
const WIDGET_W = W + 24
const FULL_KEY = 'hrm_playground_full' // PC 풀화면 켬/끔 기억('0' = 작은 창)
const BROADCAST_MS = 120 // 퇴근길 이동 소식 간격(2026-11-05 60→120, 통신 한도). 다른 사람은 transition으로 이어 그림
const SAVE_MS = 1500
const FOOT_X = MTN_L - 18 // 굴러떨어지면 여기로
const TUMBLE_MS = 850
// 로컬(dev)에선 하루 기회 제한 없이 계속 도전해볼 수 있게 — 배포본(production)에서만 3번 제한
const UNLIMITED = process.env.NODE_ENV !== 'production'
// 로컬(dev) 전용 연습봇 — 혼자서도 "같이 오르기·붙잡기"를 해볼 수 있게. 내 화면에만 있고 보내거나 저장하지 않는다.
const BOT_ID = 'bot'
const BOT_EQUIP: Equip = equipFromSlots({ head: { part: 'cap', team: 'kt' }, top: { part: 'uniform', team: 'kt' }, hand: { part: 'bat', team: 'kt' } })
const BOT_SPEED = CLIMB_SPEED * 0.75 // 뒤에서 따라잡아 붙잡아 볼 수 있게 조금 느리게
type Bot = {
  x: number; jy: number; vy: number; tumble: { start: number; fromX: number } | null; restUntil: number; err: number; grabReadyAt: number
  cyc: number; careless: boolean // 순찰 모드용
  dodgeStart: number // 탄막: 주차장에 들어간 서버 시각(-1 = 밖)
  rtK: number; rtMin: number; rJudged: number; rJumped: number // 줄넘기: 판정 중 박자·최저 높이·판정한 박자·뛴 박자
}
type BotCtx = { mode: Mode; day: string; serverNow: number }

const HIT_TEXT: Record<string, string> = {
  '📄': '결재 서류에 걸렸다', '📎': '클립에 미끄러졌다', '☕': '커피 쏟았다',
  '📚': '검토 자료에 깔렸다', '🧑‍💼': '부장님: "잠깐 얘기 좀…"', '📞': '전화 받아버렸다',
  '💬': '"퇴근 전에 이것만…" 메시지', '📧': '긴급 메일 맞음', '🔔': '회의 알림에 붙잡힘', '💣': '업무 폭탄 맞음',
  '👀': '부장님한테 딱 걸렸다', '🕳️': '다리가 없어서 낭떠러지로', '🥌': '컬링 점수 미달 — 처음부터', '🎯': '양궁 점수 미달 — 처음부터', '🗂️': '서류철에 맞았다',
}

function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null
  if (!el || !el.tagName) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

function loadPos(): { x: number; y: number } | null {
  try {
    const p = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null')
    return typeof p?.x === 'number' && typeof p?.y === 'number' ? p : null
  } catch { return null }
}

// 저장된 자리를 무대 규칙에 맞게 — 산 위였으면 기슭으로(새로 열면 다시 올라야 한다)
function settle(r: Row): Spot {
  let x = r.x
  if (r.side === 'night' && (onMountain(x) || x >= MTN_R)) x = FOOT_X
  if (r.side === 'off' && x <= MTN_R) x = MTN_R + 24
  return { x, z: r.y, jy: 0, side: r.side, facing: 1, message: r.message, falls: r.attempts, tumbling: false }
}

// onOpenBaseball: 광장 ⚾ 야구장에서 Space → 페이지가 야구 창(BaseballWidget)을 이 위에 띄운다. baseballOpen이면 광장 키를 놓는다.
export default function PlaygroundWidget({ onClose, onOpenBaseball, baseballOpen = false }: { onClose: () => void; onOpenBaseball?: () => void; baseballOpen?: boolean }) {
  const { members } = useMembers()
  const { me } = useCurrentMember()
  const myId = me?.id ?? null
  const [today, setToday] = useState<string | null>(null)
  const offsetRef = useRef(0)
  const [spots, setSpots] = useState<Map<string, Spot>>(new Map())
  const [equips, setEquips] = useState<Map<string, Equip>>(new Map())
  const [online, setOnline] = useState<Set<string>>(new Set())
  const [loaded, setLoaded] = useState(false)
  const [dbMissing, setDbMissing] = useState(false)
  const [fx, setFx] = useState<Map<string, { swing?: number; hit?: number }>>(new Map())
  const [toasts, setToasts] = useState<Toast[]>([])
  const [draftMsg, setDraftMsg] = useState('')
  const [clock, setClock] = useState(0) // 서버 시각 — 장애물 그리기용, 매 프레임 갱신
  const [bombs, setBombs] = useState<Obstacle[]>([])
  const [lastBomb, setLastBomb] = useState(0) // 서버 시각
  const [meSpot, setMeSpot] = useState<Spot | null>(null)
  // 오늘의 산 방식(날짜 랜덤) — 로컬(dev)에선 상단에서 바꿔 볼 수 있다(내 화면만)
  const [modeOverride, setModeOverride] = useState<Mode | null>(null)
  // 퇴근길 미니게임(부스) — 떠 있는 동안 무대는 키·이동을 안 쓴다
  type MiniOpen = { kind: MiniKind; seed: number; practice: boolean; auto: boolean; notice: string | null }
  const [mini, setMini] = useState<MiniOpen | null>(null)
  const miniRef = useRef(mini)
  const mode: Mode = modeOverride ?? (today ? modeOf(today) : 'landslide')
  const miniOn = mini && mini.kind === mode ? mini : null // 그날 게임이 바뀌면(자정·🧪 선택) 저절로 닫힘
  useEffect(() => { miniRef.current = miniOn }, [miniOn])
  const modeRef = useRef(mode)
  useEffect(() => { modeRef.current = mode }, [mode])
  const [fireworks, setFireworks] = useState(0)

  const memberMap = useMemo(() => new Map(members.map(m => [m.id, m])), [members])
  // 채널 구독·루프 안에서 쓰는 값들은 ref로 — 바뀔 때마다 채널을 다시 만들지 않게
  const memberMapRef = useRef(memberMap)
  useEffect(() => { memberMapRef.current = memberMap }, [memberMap])
  const nickOf = useCallback((id: string) => (id === BOT_ID ? '🤖 연습봇' : displayName(memberMapRef.current.get(id)) || '?'), [])
  const indexRef = useRef(new Map<string, number>())
  useEffect(() => { indexRef.current = new Map(members.map((m, i) => [m.id, i])) }, [members])
  const blank = useCallback((id: string): Spot => ({ ...spawnOf(indexRef.current.get(id) ?? 0), jy: 0, side: 'night', facing: 1, message: null, falls: 0, tumbling: false }), [])

  // ── 위젯 위치(드래그) ──
  const [wpos, setWpos] = useState(() => {
    const saved = typeof window === 'undefined' ? null : loadPos()
    if (typeof window === 'undefined') return { x: 8, y: 64 }
    // 휴대폰 가로 화면처럼 낮은 화면이면 맨 위에 붙여서 창이 아래로 잘리지 않게
    const low = window.innerHeight < 560
    const p = saved ?? { x: Math.max(8, window.innerWidth - WIDGET_W - 24), y: 64 }
    return { x: Math.max(4, Math.min(p.x, window.innerWidth - 120)), y: low ? 4 : Math.max(4, Math.min(p.y, window.innerHeight - 80)) }
  })
  const dragRef = useRef<{ dx: number; dy: number } | null>(null)
  const onDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, select')) return
    dragRef.current = { dx: e.clientX - wpos.x, dy: e.clientY - shownY }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current
    if (!d) return
    setWpos({ x: Math.max(4, Math.min(window.innerWidth - 120, e.clientX - d.dx)), y: Math.max(4, Math.min(window.innerHeight - 80, e.clientY - d.dy)) })
  }
  const onDragEnd = () => {
    if (!dragRef.current) return
    dragRef.current = null
    try { localStorage.setItem(POS_KEY, JSON.stringify(wpos)) } catch { /* 위치 저장 실패는 무시 */ }
  }
  // 창 크기 맞춤 — 가로뿐 아니라 세로도 본다(2026-11-10: 노트북처럼 낮은 화면에서 위젯 아래가 잘리던 문제)
  const widgetRef = useRef<HTMLDivElement>(null)
  const [natH, setNatH] = useState(H + 140) // 위젯 원래 높이(축소 전). 장면마다 아래 안내 줄 수가 달라 실제로 잰다
  const [viewH, setViewH] = useState(() => (typeof window === 'undefined' ? 900 : window.innerHeight))
  const [viewW, setViewW] = useState(() => (typeof window === 'undefined' ? 1600 : window.innerWidth))
  useEffect(() => {
    const onResize = () => { setViewH(window.innerHeight); setViewW(window.innerWidth) }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  useEffect(() => {
    const el = widgetRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setNatH(el.offsetHeight)) // offsetHeight = zoom 적용 전 높이
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // 풀화면(게임 중) — 아래 return 바로 위에서 쓴다
  const [isTouchDev] = useState(() => typeof window !== 'undefined' && (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window))
  const [pcFull, setPcFull] = useState(() => { try { return localStorage.getItem(FULL_KEY) !== '0' } catch { return true } })
  const stageRef = useRef<HTMLDivElement>(null)
  const gameLayout = useGameLayout() // 게임 화면(GameArena) 배치 — 야구식 풀화면
  const [pickSpot, setPickSpot] = useState<PlazaSpotKey>('commute') // 휴대폰 광장: 걷지 않고 고르는 건물
  // 운동장을 닫으면 ⛶ 크게(브라우저 전체화면)도 같이 푼다 — 홈 화면이 전체화면에 갇히지 않게
  useEffect(() => () => { void exitFullscreen() }, [])
  // 경기 판을 담는 고정 상자(아래 gameLayer) — 창 모드면 판 자리(gameSlot)에 붙고, 풀화면이면 판이 body로 따로 그려져 상자 위치는 상관없다
  const [gameBox] = useState<HTMLDivElement | null>(() => {
    if (typeof document === 'undefined') return null
    const el = document.createElement('div')
    el.style.display = 'contents'
    return el
  })
  const gameSlot = useCallback((el: HTMLDivElement | null) => {
    if (el && gameBox && gameBox.parentNode !== el) el.appendChild(gameBox)
  }, [gameBox])
  const togglePcFull = () => {
    const v = !pcFull
    setPcFull(v)
    try { localStorage.setItem(FULL_KEY, v ? '1' : '0') } catch { /* 기억 실패는 무시 */ }
  }
  // 경기 화면을 야구식 게임 화면으로(폰은 늘, PC는 풀화면일 때). PC "창 모드로" = 예전 판 안 화면
  const arenaOpt = isTouchDev || pcFull ? { layout: gameLayout, onWindow: isTouchDev ? undefined : togglePcFull } : undefined
  const [stage, setStage] = useState({ w: 0, h: 0 })
  const zoom = Math.min(1, (viewW - 16) / WIDGET_W, (viewH - 16) / natH)
  // 저장된 위치가 화면 아래쪽이라도 위젯 하단이 화면 안에 들어오게 끌어올려 보여준다(저장 위치 자체는 안 바꿈)
  const shownY = Math.max(4, Math.min(wpos.y, viewH - natH * zoom - 8))

  // 열 때 포커스를 비운다 — 아이콘 버튼에 포커스가 남아 있으면 Space가 그 버튼을 다시 누른다
  useEffect(() => { (document.activeElement as HTMLElement | null)?.blur?.() }, [])

  // ── 오늘 날짜·서버 시각(KST) ──
  useEffect(() => {
    let active = true
    getServerOffset().then(off => {
      if (!active) return
      offsetRef.current = off
      setToday(kstDate(Date.now() + off))
    })
    return () => { active = false }
  }, [])

  const toast = useCallback((text: string) => {
    const id = Date.now() + Math.random()
    setToasts(t => [...t.slice(-2), { id, text }])
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3800)
  }, [])

  const bumpFx = useCallback((id: string, kind: 'swing' | 'hit') => {
    const ts = Date.now()
    setFx(prev => new Map(prev).set(id, { ...prev.get(id), [kind]: ts }))
    setTimeout(() => setFx(prev => {
      if (prev.get(id)?.[kind] !== ts) return prev
      return new Map(prev).set(id, { ...prev.get(id), [kind]: undefined })
    }), kind === 'hit' ? 700 : 400)
  }, [])

  // 불금 칼퇴 축하 불꽃(3초)
  const celebrate = useCallback(() => {
    const ts = Date.now()
    setFireworks(ts)
    setTimeout(() => setFireworks(f => (f === ts ? 0 : f)), 3200)
  }, [])

  // ── 내 상태: 매 프레임 바뀌므로 ref가 원본 ──
  const meRef = useRef<Spot | null>(null)
  const vyRef = useRef(0)
  const tumbleRef = useRef<{ start: number; fromX: number; fromJy: number } | null>(null)
  const botRef = useRef<Bot | null>(UNLIMITED ? { x: FOOT_X, jy: 0, vy: 0, tumble: null, restUntil: 0, err: 0, grabReadyAt: 0, cyc: -1, careless: false, dodgeStart: -1, rtK: -1, rtMin: 0, rJudged: -1, rJumped: -1 } : null)
  const [botSpot, setBotSpot] = useState<Spot | null>(null)
  const dirtyRef = useRef(false)
  const lastSentRef = useRef(0)
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null)
  const spotsRef = useRef(spots)
  const onlineRef = useRef(online)
  const bombsRef = useRef(bombs)
  useEffect(() => { spotsRef.current = spots }, [spots])
  useEffect(() => { onlineRef.current = online }, [online])
  useEffect(() => { bombsRef.current = bombs }, [bombs])

  const saveRow = useCallback(async (memberId: string, s: Spot) => {
    if (!today) return
    // 산 위는 저장하지 않는다(다시 열면 기슭부터) — 칼퇴한 사람은 집 쪽으로
    const x = s.side === 'night' ? (onMountain(s.x) || s.tumbling ? FOOT_X : s.x) : Math.max(MTN_R + 24, s.x)
    const { error } = await createClient().from('playground_state').upsert({
      member_id: memberId, day: today, x: Math.round(x), y: Math.round(s.z), side: s.side,
      message: s.message, attempts: s.falls, updated_at: new Date().toISOString(),
    })
    if (error?.code === '42P01' || error?.code === 'PGRST205') setDbMissing(true)
  }, [today])

  const send = useCallback((event: string, payload: Record<string, unknown>) => {
    void channelRef.current?.send({ type: 'broadcast', event, payload })
  }, [])

  const sendMove = useCallback((s: Spot) => {
    if (!myId) return
    lastSentRef.current = Date.now()
    send('move', { id: myId, x: s.x, z: s.z, jy: s.jy, side: s.side, f: s.facing, tb: s.tumbling })
  }, [myId, send])

  const setMe = useCallback((s: Spot, opts: { broadcast?: boolean; save?: boolean } = {}) => {
    meRef.current = s
    setMeSpot(s)
    dirtyRef.current = true
    if (opts.broadcast) sendMove(s)
    if (opts.save && myId) { dirtyRef.current = false; void saveRow(myId, s) }
  }, [myId, sendMove, saveRow])

  // 굴러떨어지기 시작 — 실제 이동은 루프가 TUMBLE_MS 동안 기슭까지 굴린다
  const startTumble = useCallback((label: string, by?: string, msg?: string) => {
    const cur = meRef.current
    if (!cur || !myId || tumbleRef.current) return
    tumbleRef.current = { start: performance.now(), fromX: cur.x, fromJy: cur.jy }
    vyRef.current = 0
    const falls = cur.falls + 1
    setMe({ ...cur, falls, tumbling: true }, { broadcast: true })
    send('fall', { id: myId, falls, label, by: by ?? null })
    const left = fallLimit(modeRef.current) - falls
    toast(`${by ? `✋ ${nickOf(by)}한테 붙잡혀 끌려내려갔다!` : msg ?? `${label} ${HIT_TEXT[label] ?? '걸렸다'}`} — ${UNLIMITED ? `${falls}번째 (테스트: 무제한)` : left > 0 ? `남은 기회 ${left}` : '오늘 야근 확정 🌙'}`)
  }, [myId, setMe, send, toast, nickOf])

  // ── 처음 불러오기: 오늘 자리 + 장비 ──
  useEffect(() => {
    if (!today) return
    let active = true
    const supabase = createClient()
    ;(async () => {
      const [st, eq] = await Promise.all([
        supabase.from('playground_state').select('member_id, x, y, side, message, attempts').eq('day', today),
        supabase.from('baseball_equip').select('member_id, slots'),
      ])
      if (!active) return
      if (st.error) setDbMissing(true)
      const map = new Map<string, Spot>()
      for (const r of (st.data ?? []) as Row[]) map.set(r.member_id, settle(r))
      setSpots(map)
      const em = new Map<string, Equip>()
      for (const r of (eq.data ?? []) as { member_id: string; slots: unknown }[]) {
        em.set(r.member_id, equipFromSlots(r.slots))
      }
      setEquips(em)
      setLoaded(true)
    })()
    return () => { active = false }
  }, [today])

  // 내 시작 자리
  useEffect(() => {
    if (!loaded || !myId || meRef.current) return
    const start = spots.get(myId) ?? blank(myId)
    meRef.current = start
    setMeSpot(start)
    setDraftMsg(start.message ?? '')
  }, [loaded, myId, spots, blank])

  // ── 수: 업무 탄막 — 주차장에 들어간 시각부터 버틴 시간
  const dodgeStartRef = useRef<number | null>(null)
  const [dodgeSurvived, setDodgeSurvived] = useState<number | null>(null)

  // ── 목: 옥상 양궁 — 사대에서 Space 두 번(각도 → 힘)으로 발사, 3발 합계로 칼퇴/실패
  type Aim = { phase: 'angle' | 'power' | 'wait'; since: number; angle: number }
  const archRef = useRef<Aim>({ phase: 'angle', since: 0, angle: 0 })
  const [archAim, setArchAim] = useState<Aim>({ phase: 'angle', since: 0, angle: 0 })
  const archScoresRef = useRef<number[]>([])
  const [archScores, setArchScores] = useState<number[]>([])
  const [arrows, setArrows] = useState<Arrow[]>([])
  const addArrow = useCallback((a: Arrow) => setArrows(list => [...list.filter(x => x.firedAt > a.firedAt - 8000 && x.id !== a.id), a]), [])
  const setAim = useCallback((a: Aim) => { archRef.current = a; setArchAim(a) }, [])

  // ── 컬링(후보) — 투구 자리에서 Space = 힘 고정 → 스톤 출발, 미끄러지는 동안 ←→ 번갈아 = 스위핑
  type Curl = { phase: 'aim' | 'slide' | 'wait'; since: number }
  const curlRef = useRef<Curl>({ phase: 'aim', since: 0 })
  const [curl, setCurlState] = useState<Curl>({ phase: 'aim', since: 0 })
  const setCurl = useCallback((c: Curl) => { curlRef.current = c; setCurlState(c) }, [])
  const stoneRef = useRef<{ x: number; v: number } | null>(null)
  const [stone, setStone] = useState<{ x: number } | null>(null)
  const sweepTapsRef = useRef<number[]>([])
  const lastSweepKeyRef = useRef<string | null>(null)
  const [sweeping, setSweeping] = useState(false)
  const curlScoresRef = useRef<number[]>([])
  const [curlScores, setCurlScores] = useState<number[]>([])

  // ── ⚔ 1:1 대결
  const [duel, setDuel] = useState<DuelSession | null>(null)
  const duelRef = useRef<DuelSession | null>(null)
  useEffect(() => { duelRef.current = duel }, [duel])
  const [lobbyOpen, setLobbyOpen] = useState(false)
  // ── 🏎 레이싱
  const [race, setRace] = useState<RaceSession | null>(null)
  const raceRef = useRef<RaceSession | null>(null)
  useEffect(() => { raceRef.current = race }, [race])
  const [raceMenu, setRaceMenu] = useState(false)
  const [garageOpen, setGarageOpen] = useState(false)
  const reloadGiftsRef = useRef<() => Promise<void>>(async () => {})
  // ── 🏟 광장: 운동장을 열면 먼저 여기. 퇴근길(그날의 칼퇴 게임)은 게이트로 들어간다
  const [scene, setScene] = useState<'plaza' | 'commute'>('plaza')
  const sceneRef = useRef(scene)
  useEffect(() => { sceneRef.current = scene }, [scene])
  const [plazaPos, setPlazaPos] = useState<Map<string, { x: number; z: number; f: 1 | -1; where: PlazaWhere }>>(new Map())
  const myPlazaRef = useRef<{ x: number; z: number; f: 1 | -1 } | null>(null)
  const [plazaResume, setPlazaResume] = useState<{ x: number; z: number; f: 1 | -1 } | null>(null) // 퇴근길 갔다 오면 그 자리에서 다시
  const [news, setNews] = useState<string[]>([])
  const addNews = useCallback((text: string) => setNews(list => [...list.filter(t => t !== text), text].slice(-6)), [])
  const garage = useRaceGarage(myId)
  const reloadGarage = garage.reload
  const isRaceAdmin = useAuthEmail() === RACE_ADMIN_EMAIL
  useEffect(() => { reloadGiftsRef.current = reloadGarage }, [reloadGarage])
  // 🎁 받은 차 부품 선물 알림 — 마지막으로 본 선물 시각 이후 것만(브라우저에 기억)
  useEffect(() => {
    if (!myId) return
    const mine = garage.gifts.filter(g => g.member_id === myId)
    if (!mine.length) return
    let seen = ''
    try { seen = localStorage.getItem('hrm_race_gift_seen') ?? '' } catch { /* 못 읽으면 전부 새 것 */ }
    const fresh = mine.filter(g => g.created_at > seen)
    if (!fresh.length) return
    const t = setTimeout(() => {
      for (const g of fresh.slice(-3)) toast(`🎁 ${nickOf(g.given_by ?? '')}님이 ${partInfo(g.part)?.emoji ?? ''} ${partInfo(g.part)?.name ?? '차 부품'}${g.expires_at ? '(오늘만)' : ''}을 선물했어요 — 🚗 차고에서 확인`)
      try { localStorage.setItem('hrm_race_gift_seen', fresh[fresh.length - 1].created_at) } catch { /* 저장 못 해도 그만 */ }
    }, 0)
    return () => clearTimeout(t)
  }, [garage.gifts, myId, toast, nickOf])
  const [raceOffers, setRaceOffers] = useState<RaceOffer[]>([])
  const raceListenerRef = useRef<((m: RaceMsg) => void) | null>(null)
  const raceMsgRef = useRef<(m: RaceMsg | { type: 'news'; text: string }) => void>(() => {})
  const [bmSize, setBmSize] = useState<1 | 2>(2)
  const [pendingInvite, setPendingInvite] = useState<{ id: string; to: string; game: DuelGame } | null>(null)
  const pendingRef = useRef(pendingInvite)
  useEffect(() => { pendingRef.current = pendingInvite }, [pendingInvite])
  const [invites, setInvites] = useState<{ id: string; from: string; game: DuelGame }[]>([])
  const arenaListenerRef = useRef<((m: DuelMsg) => void) | null>(null)
  const duelMsgRef = useRef<(m: LobbyMsg | DuelMsg) => void>(() => {})
  // ── 💥 결재 포격전
  const [fortTab, setFortTab] = useState(false)
  const [fortMode, setFortMode] = useState<FortMode>('1v1')
  const [fortTheme, setFortTheme] = useState<ThemePick>('random')
  const [skinView, setSkinView] = useState<FortTheme>('office') // 꾸미기 미리보기 컨셉
  const [drawing, setDrawing] = useState(false) // 🎁 필살기 상자 여는 중
  const fortProfile = useFortProfile(myId, special => {
    // 필살기 없는 팀원이 운동장을 열면 자동으로 받음 — 본인에게 알리고 소식 방송
    const lk = THEMES.office.weapons[special]
    toast(`🎁 필살기 ${lk.emoji} ${lk.name}을(를) 받았어요! 이제 나만 쓸 수 있어요 (포격전 6번 무기)`)
    const text = `🎁 ${myId ? nickOf(myId) : "팀원"}님이 필살기 ${lk.emoji} ${lk.name}을(를) 손에 넣었어요`
    addNews(text)
    send('fort', { type: 'news', text })
  })
  const fort = useFortRooms({
    myId, mySkin: fortProfile.mySkin, mySpecial: fortProfile.mySpecial, toast, addNews, nickOf,
    send: (event, msg) => send(event, msg as unknown as Record<string, unknown>),
  })
  const fortMsg = fort.onMsg
  const fortMsgRef = useRef<(m: FortRoomMsg | FortGameMsg) => void>(() => {})
  useEffect(() => { fortMsgRef.current = fortMsg }, [fortMsg])
  const fortBusy = !!fort.session || !!fort.room
  const fortRef = useRef(false)
  useEffect(() => { fortRef.current = !!fort.session }, [fort.session])
  // ── 🏸 배드민턴(중계 시점 · 1:1/2:2) — 방 모집 useBadmintonRooms, 화면 BadmintonArena(사람끼리는 방장 PC가 진행)
  const bm = useBadmintonRooms({ myId, toast, addNews, nickOf, send: (event, msg) => send(event, msg as unknown as Record<string, unknown>) })
  const bmMsg = bm.onMsg
  const bmMsgRef = useRef<(m: BmRoomMsg | BmGameRelay) => void>(() => {})
  useEffect(() => { bmMsgRef.current = bmMsg }, [bmMsg])
  const bmBusy = !!bm.session || !!bm.room
  const bmRelay = useCallback((bid: string, payload: unknown) => send('bm', { type: 'game', bid, payload } as unknown as Record<string, unknown>), [send])
  // 끝: 결과 알림 + 사람 2명 이상이면 방장이 소식 남김
  const onBmEnd = useCallback((win: boolean, score: { my: number; opp: number }) => {
    toast(`🏸 ${score.my} : ${score.opp} — ${win ? '승리! 🏆' : '아쉽게 패배 😵'}`)
    const ses = bm.session
    if (!ses || !myId || ses.hostId !== myId || ses.players.filter(Boolean).length < 2) return
    const nm = (id: string | null) => (id ? displayName(memberMapRef.current.get(id)) || '?' : '🤖')
    const team = (t: 'A' | 'B') => ses.players.filter((_, i) => (i < ses.size ? 'A' : 'B') === t).map(nm).join('·')
    const myA = ses.players.indexOf(myId) < ses.size
    const sA = myA ? score.my : score.opp, sB = myA ? score.opp : score.my
    const text = `🏸 배드민턴 ${team('A')} ${sA} : ${sB} ${team('B')} — ${sA > sB ? team('A') : team('B')} 승!`
    addNews(text)
    send('bm', { type: 'news', text })
  }, [bm.session, myId, toast, addNews, send])
  const bmRef = useRef(false)
  useEffect(() => { bmRef.current = !!bm.session }, [bm.session])

  // ── 🧨 폭탄 놀이터 — 옷장(모습·🪙·부품·기록, DB bomb_closet) · 방 모집 useBombRooms · 경기 BombGame
  // DB가 안 되면(missing) 예전처럼 이 브라우저 저장으로 — override로 이번 접속 동안은 고른 모습을 쓴다
  const closet = useBombCloset(myId)
  const [lookOverride, setLookOverride] = useState<{ id: string; look: CritterLook } | null>(null)
  const bombLook = closet.missing && lookOverride && lookOverride.id === myId ? lookOverride.look : closet.look
  const [closetOpen, setClosetOpen] = useState(false)
  const [bombLobby, setBombLobby] = useState(false)
  const [bombPractice, setBombPractice] = useState(false)
  const [bbSize, setBbSize] = useState<BbSize>(2)
  const [bbBossMode, setBbBossMode] = useState(false) // 👑 보스전 고름
  const [bbMap, setBbMap] = useState<BbMapPick>('random')
  const [practiceMap, setPracticeMap] = useState<(typeof BB_MAP_ORDER)[number]>('forest')
  const afterCloset = useRef<((look: CritterLook) => void) | null>(null) // 처음 고른 뒤 이어서 할 일(방 참가 등)
  const bb = useBombRooms({
    myId, myLook: bombLook, toast, addNews, nickOf, serverNow: () => Date.now() + offsetRef.current,
    send: (event, msg) => send(event, msg as unknown as Record<string, unknown>),
  })
  const bbMsg = bb.onMsg
  const bbMsgRef = useRef<(m: BbRoomMsg | BbGameRelay) => void>(() => {})
  useEffect(() => { bbMsgRef.current = bbMsg }, [bbMsg])
  const bbBusy = !!bb.session || !!bb.room || bombPractice
  // 대기실 자리 끌어놓기 — 방장만(폭탄·배드민턴·포격전)
  const bbDrag = useSeatDrag(!!bb.room && bb.room.host === myId, bb.swapSeats)
  const bmDrag = useSeatDrag(!!bm.room && bm.room.host === myId, bm.swapSeats)
  const fortDrag = useSeatDrag(!!fort.room && fort.room.host === myId, fort.hostSwap)
  const bbGiftRef = useRef<() => Promise<void>>(async () => {})
  useEffect(() => { bbGiftRef.current = closet.reload }, [closet.reload])
  const withLook = (then: (look: CritterLook) => void) => {
    if (bombLook) { then(bombLook); return }
    afterCloset.current = then
    setClosetOpen(true)
  }
  // 판이 끝나면 🪙 보상 + 새 업적 부품 → 결과 화면에 한 줄로 (반환값)
  const partName = useCallback((k: string) => [...BB_HATS, ...BB_FACES, ...BB_OUTFITS, ...BB_BACKS].find(([x]) => x === k)?.[1] ?? k, [])
  const rewardNote = (res: { coins: number; unlocked: string[] } | null) => {
    if (!res) return closet.missing ? null : '보상을 저장하지 못했어요'
    const parts = res.unlocked.map(k => `🎉 새 부품: ${partName(k)}`)
    return [res.coins > 0 ? `+${res.coins} 🪙` : '오늘 받을 수 있는 🪙를 다 받았어요', ...parts].join(' · ')
  }
  const onPracticeEnd = useCallback(async (r: BombResult) => {
    if (r.practiceTime === undefined || closet.missing) return null
    return rewardNote(await closet.reward(`p-${Date.now()}`, 'practice', 'clear', { rescues: 0, pops: 0, hits: 0 }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closet.missing, closet.reward])
  const onBbEnd = useCallback(async (r: BombResult): Promise<string | null> => {
    if (!r.winner) return null
    toast(r.winner === 'draw' ? '🧨 무승부!' : r.winner === r.myTeam ? '🧨 승리! 🏆' : '🧨 아쉽게 패배 😵')
    const ses = bb.session
    const humans = ses ? ses.players.filter(Boolean).length : 1
    const mine = r.players.find(p => p.id === myId)
    const resP = ses && !closet.missing && mine
      ? closet.reward(ses.bid, humans > 1 ? 'vs' : 'cpu', r.winner === 'draw' ? 'draw' : r.winner === r.myTeam ? 'win' : 'lose', { rescues: mine.rescues, pops: mine.pops, hits: mine.hits })
      : Promise.resolve(null)
    if (ses && myId && ses.hostId === myId && humans >= 2) {
    const team = (t: 'A' | 'B') => r.players.filter(p => p.team === t).map(p => p.name).join('·')
    const best = [...r.players].sort((a, b) => b.rescues - a.rescues)[0]
    const text = `🧨 폭탄 놀이터 ${r.winner === 'draw' ? `${team('A')} vs ${team('B')} 무승부` : `${team(r.winner)} 승!`}${best && best.rescues > 0 ? ` · 💖 ${best.name} 구출 ${best.rescues}번` : ''}`
    addNews(text)
    send('bb', { type: 'news', text })
    }
    const res = await resP
    return ses && !closet.missing && mine ? rewardNote(res) : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bb.session, myId, toast, addNews, send, closet.missing, closet.reward])
  // 받은 선물 알림 (접속했을 때 쌓여 있던 것 + 실시간 'bbGift')
  const giftsShown = useRef(new Set<string>())
  const { newGifts, markGiftsSeen } = closet
  useEffect(() => {
    const fresh = newGifts.filter(g => !giftsShown.current.has(g.id))
    if (!fresh.length) return
    for (const g of fresh) {
      giftsShown.current.add(g.id)
      toast(`🎁 ${nickOf(g.from_id)}님이 ${partName(g.part)}을(를) 선물했어요${g.message ? ` — "${g.message}"` : ''}`)
    }
    void markGiftsSeen()
  }, [newGifts, markGiftsSeen, nickOf, partName, toast])

  // ── ⚽ 축구장 — 오늘의 PK · 미니 축구(방 모집·경기·PK 기록은 SoccerHub 안에서)
  const sc = useSoccerHub({
    myId, memberMap, equips, onlineCount: online.size, toast, addNews, nickOf, send,
    serverNow: () => Date.now() + offsetRef.current,
    arena: arenaOpt,
  })
  const scMsgRef = useRef(sc.onMsg)
  useEffect(() => { scMsgRef.current = sc.onMsg }, [sc.onMsg])

  // ── 🥊 격투장 — 낭떠러지 밀어내기(방 모집·경기는 BrawlHub 안에서)
  const bw = useBrawlHub({
    myId, memberMap, onlineCount: online.size, toast, addNews, nickOf, send,
    serverNow: () => Date.now() + offsetRef.current,
    arena: arenaOpt,
  })
  const bwMsgRef = useRef(bw.onMsg)
  useEffect(() => { bwMsgRef.current = bw.onMsg }, [bw.onMsg])

  // ── 금: 단체 줄넘기 — 박자(k)별로 줄 안에 있던 사람들의 통과 여부를 모아(방송), 전원 통과면 연속 +1
  const ropeResultsRef = useRef(new Map<number, Map<string, boolean>>())
  const ropeTrackRef = useRef({ k: -1, min: 0 })
  const ropeJudgedRef = useRef(-1)
  const ropeEvalRef = useRef(-1)
  const ropeStreakRef = useRef(0)
  const [ropeStreak, setRopeStreak] = useState(0)
  const recordRope = useCallback((k: number, id: string, ok: boolean) => {
    const m = ropeResultsRef.current
    const r = m.get(k) ?? new Map<string, boolean>()
    r.set(id, ok)
    m.set(k, r)
    for (const key of m.keys()) if (key < k - 6) m.delete(key)
  }, [])

  // ── 실시간 채널 ──
  useEffect(() => {
    if (!today || !myId) return
    const supabase = createClient()
    const channel = supabase.channel(`playground-${today}`, { config: { presence: { key: myId }, broadcast: { self: false } } })
    channelRef.current = channel
    const patch = (id: string, p: Partial<Spot>) => setSpots(prev => new Map(prev).set(id, { ...(prev.get(id) ?? blank(id)), ...p }))
    channel
      .on('presence', { event: 'sync' }, () => setOnline(new Set(Object.keys(channel.presenceState()))))
      .on('broadcast', { event: 'move' }, ({ payload }) => {
        const p = payload as { id: string; x: number; z: number; jy: number; side: Side; f: 1 | -1; tb: boolean }
        patch(p.id, { x: p.x, z: p.z, jy: p.jy, side: p.side, facing: p.f, tumbling: p.tb })
      })
      .on('broadcast', { event: 'msg' }, ({ payload }) => {
        const p = payload as { id: string; message: string | null }
        patch(p.id, { message: p.message })
      })
      .on('broadcast', { event: 'swing' }, ({ payload }) => bumpFx((payload as { id: string }).id, 'swing'))
      .on('broadcast', { event: 'hit' }, ({ payload }) => {
        const p = payload as { from: string; to: string; f: 1 | -1 }
        bumpFx(p.to, 'hit')
        const cur = meRef.current
        if (p.to === myId && cur && !onMountain(cur.x)) {
          setMe({ ...cur, x: clampFlat(cur.x + p.f * KNOCKBACK, cur.side) }, { broadcast: true, save: true })
          toast(`💥 ${nickOf(p.from)}한테 맞았다!`)
        }
      })
      .on('broadcast', { event: 'grab' }, ({ payload }) => {
        const p = payload as { from: string; to: string }
        bumpFx(p.to, 'hit')
        const cur = meRef.current
        if (p.to === myId && cur && onClimbSide(cur.x)) startTumble('✋', p.from)
      })
      .on('broadcast', { event: 'bomb' }, ({ payload }) => {
        const p = payload as { id: string; from: string; start: number }
        setBombs(b => [...b.filter(x => x.start > p.start - 8000), bombObstacle(p.id, p.start)])
        toast(`💣 ${nickOf(p.from)}이(가) 업무 폭탄을 굴렸다!`)
      })
      .on('broadcast', { event: 'fall' }, ({ payload }) => {
        const p = payload as { id: string; falls: number; label: string; by: string | null }
        patch(p.id, { falls: p.falls })
        toast(`🪨 ${nickOf(p.id)} 굴러떨어짐 ${p.by ? `(${nickOf(p.by)}한테 붙잡힘)` : p.label}${!UNLIMITED && p.falls >= fallLimit(modeRef.current) ? ' — 야근 확정' : ''}`)
      })
      .on('broadcast', { event: 'arrow' }, ({ payload }) => addArrow(payload as Arrow))
      .on('broadcast', { event: 'duel' }, ({ payload }) => duelMsgRef.current(payload as LobbyMsg | DuelMsg))
      .on('broadcast', { event: 'race' }, ({ payload }) => raceMsgRef.current(payload as RaceMsg))
      .on('broadcast', { event: 'fort' }, ({ payload }) => fortMsgRef.current(payload as FortRoomMsg | FortGameMsg))
      .on('broadcast', { event: 'bm' }, ({ payload }) => bmMsgRef.current(payload as BmRoomMsg | BmGameRelay))
      .on('broadcast', { event: 'bb' }, ({ payload }) => bbMsgRef.current(payload as BbRoomMsg | BbGameRelay))
      .on('broadcast', { event: 'sc' }, ({ payload }) => scMsgRef.current(payload as Parameters<typeof scMsgRef.current>[0]))
      .on('broadcast', { event: 'bw' }, ({ payload }) => bwMsgRef.current(payload as Parameters<typeof bwMsgRef.current>[0]))
      .on('broadcast', { event: 'bbGift' }, ({ payload }) => { if ((payload as { to: string }).to === myId) void bbGiftRef.current() })
      .on('broadcast', { event: 'raceGift' }, ({ payload }) => { if ((payload as { to: string }).to === myId) void reloadGiftsRef.current() })
      .on('broadcast', { event: 'plaza' }, ({ payload }) => {
        const p = payload as { id: string; x: number; z: number; f: 1 | -1; w: PlazaWhere }
        setPlazaPos(prev => new Map(prev).set(p.id, { x: p.x, z: p.z, f: p.f, where: p.w }))
      })
      .on('broadcast', { event: 'rope' }, ({ payload }) => {
        const p = payload as { k: number; id: string; ok: boolean }
        recordRope(p.k, p.id, p.ok)
      })
      .on('broadcast', { event: 'result' }, ({ payload }) => {
        const p = payload as { id: string; result: 'win' | 'back'; news?: string }
        patch(p.id, { side: p.result === 'win' ? 'off' : 'night' })
        toast(p.result === 'win' ? `🎉 ${nickOf(p.id)} ${MODES[modeRef.current].goal} 칼퇴!` : `🌙 ${nickOf(p.id)} 스스로 야근하러 돌아감…`)
        if (p.result === 'win') addNews(p.news ? `☀️ ${nickOf(p.id)} ${p.news} 칼퇴!` : `☀️ ${nickOf(p.id)} 칼퇴!`)
      })
      .subscribe(status => { if (status === 'SUBSCRIBED') void channel.track({ at: Date.now() }) })
    return () => {
      channelRef.current = null
      void supabase.removeChannel(channel)
    }
  }, [today, myId, bumpFx, setMe, toast, nickOf, blank, startTumble, addArrow, recordRope, addNews])

  // ── 키 입력 ──
  const keysRef = useRef(new Set<string>())
  const lastSwingRef = useRef(0)
  const lastBombRef = useRef(0)

  const swing = useCallback(() => {
    const cur = meRef.current
    if (!cur || !myId) return
    const t = Date.now()
    if (t - lastSwingRef.current < SWING_COOLDOWN_MS) return
    lastSwingRef.current = t
    bumpFx(myId, 'swing')
    send('swing', { id: myId })
    const others = members.filter(m => m.id !== myId).map(m => {
      const s = spotsRef.current.get(m.id) ?? blank(m.id)
      return { id: m.id, x: s.x, z: s.z, side: s.side }
    }).filter(o => o.side === cur.side)
    for (const id of swingTargets(cur, cur.facing, others)) {
      bumpFx(id, 'hit')
      send('hit', { from: myId, to: id, f: cur.facing })
      // 상대가 접속 중이 아니면 내가 대신 밀어서 저장한다
      if (!onlineRef.current.has(id)) {
        const base = spotsRef.current.get(id) ?? blank(id)
        const knocked: Spot = { ...base, x: clampFlat(base.x + cur.facing * KNOCKBACK, base.side) }
        setSpots(prev => new Map(prev).set(id, knocked))
        send('move', { id, x: knocked.x, z: knocked.z, jy: 0, side: knocked.side, f: knocked.facing, tb: false })
        void saveRow(id, knocked)
      }
    }
  }, [myId, members, bumpFx, send, saveRow, blank])

  const throwBomb = useCallback(() => {
    if (!myId || modeRef.current !== 'landslide') return // 업무 폭탄은 퇴근산(산사태)에서만
    const start = Date.now() + offsetRef.current
    if (start - lastBombRef.current < BOMB_COOLDOWN_MS) return
    lastBombRef.current = start
    setLastBomb(start)
    const id = `${myId.slice(0, 6)}-${start}`
    setBombs(b => [...b.filter(x => x.start > start - 8000), bombObstacle(id, start)])
    send('bomb', { id, from: myId, start })
    toast('💣 업무 폭탄 투척!')
  }, [myId, send, toast])

  // 정상을 넘는 순간 칼퇴 / 집 쪽에서 정상을 넘어 돌아오면 다시 야근 — 걷기·리듬 계단 공용
  const applyCross = useCallback((cur: Spot, nx: number): Spot => {
    if (!myId) return { ...cur, x: nx }
    if (cur.side === 'night' && cur.x < PEAK_X && nx >= PEAK_X) {
      vyRef.current = 0
      send('result', { id: myId, result: 'win' })
      toast('🎉 칼퇴 성공!')
      return { ...cur, x: nx, side: 'off', jy: 0 }
    }
    if (cur.side === 'off' && cur.x >= PEAK_X && nx < PEAK_X) {
      send('result', { id: myId, result: 'back' })
      toast('🌙 다시 야근하러 간다…')
      return { ...cur, x: nx, side: 'night' }
    }
    return { ...cur, x: nx }
  }, [myId, send, toast])

  // 목: 양궁 — 1번째 Space = 흔들리는 각도 고정, 2번째 = 차오르내리는 힘 고정 → 발사. 화살이 과녁에 닿을 때 점수
  const archPress = useCallback(() => {
    const cur = meRef.current
    if (!cur || !myId || !today) return
    if (!UNLIMITED && cur.falls >= fallLimit(modeRef.current)) { toast('🌙 오늘은 기회를 다 썼어요 — 야근 확정'); return }
    const now = Date.now() + offsetRef.current
    const a = archRef.current
    if (a.phase === 'wait') return
    if (a.phase === 'angle') { setAim({ phase: 'power', since: now, angle: angleAt(now - a.since) }); return }
    const power = powerAt(now - a.since)
    const wind = windAt(today, now)
    const res = arrowScore(ARCH_LINE + 10, a.angle, power, wind, now)
    const arrow: Arrow = { id: `${myId.slice(0, 6)}-${now}`, angle: a.angle, power, wind, firedAt: now, flight: res.flight }
    addArrow(arrow)
    send('arrow', arrow)
    setAim({ phase: 'wait', since: now, angle: a.angle })
    setTimeout(() => {
      setAim({ phase: 'angle', since: Date.now() + offsetRef.current, angle: 0 })
      const scores = [...archScoresRef.current, res.score]
      toast(res.score ? `🎯 ${res.score}점!` : '💨 빗나감')
      archScoresRef.current = scores.length < ARCH_SHOTS ? scores : []
      setArchScores(scores)
      if (scores.length < ARCH_SHOTS) return
      const total = scores.reduce((x, y) => x + y, 0)
      setTimeout(() => setArchScores(archScoresRef.current), 1800)
      const m = meRef.current
      if (!m) return
      if (total >= ARCH_PASS) {
        setMe({ ...m, side: 'off', x: MTN_R + 24 + Math.random() * 70, jy: 0 }, { broadcast: true, save: true })
        send('result', { id: myId, result: 'win' })
        toast(`🎉 ${total}점 — 칼퇴!`)
      } else {
        toast(`🎯 ${total}점 — ${ARCH_PASS}점을 못 넘었다`)
        startTumble('🎯')
      }
    }, res.flight * 1000 + 150)
  }, [myId, today, toast, setAim, addArrow, send, setMe, startTumble])

  // 컬링: Space = 차오르내리는 힘 고정 → 스톤 출발
  const curlPress = useCallback(() => {
    const cur = meRef.current
    if (!cur || !myId) return
    if (!UNLIMITED && cur.falls >= fallLimit(modeRef.current)) { toast('🌙 오늘은 기회를 다 썼어요 — 야근 확정'); return }
    const c = curlRef.current
    if (c.phase !== 'aim') return
    const power = curlPowerAt(Date.now() + offsetRef.current - c.since) // since는 서버 시각(화면 막대와 같은 기준)
    stoneRef.current = { x: STONE_X0, v: power * STONE_VMAX }
    setStone({ x: STONE_X0 })
    sweepTapsRef.current = []
    lastSweepKeyRef.current = null
    keysRef.current.clear()
    setCurl({ phase: 'slide', since: Date.now() })
  }, [myId, toast, setCurl])
  // 스톤이 멈췄을 때 — 점수 기록, 3투면 칼퇴/실패
  const curlStopped = useCallback((x: number) => {
    const score = curlScore(x)
    setCurl({ phase: 'wait', since: Date.now() })
    toast(score ? `🥌 ${score}점!` : '🥌 0점 — 하우스 밖')
    setTimeout(() => {
      setCurl({ phase: 'aim', since: Date.now() + offsetRef.current })
      const scores = [...curlScoresRef.current, score]
      curlScoresRef.current = scores.length < CURL_STONES ? scores : []
      setCurlScores(scores)
      if (scores.length < CURL_STONES) return
      const total = scores.reduce((a, b) => a + b, 0)
      setTimeout(() => { setCurlScores(curlScoresRef.current); setStone(null) }, 1800)
      const m = meRef.current
      if (!m || !myId) return
      if (total >= CURL_PASS) {
        setMe({ ...m, side: 'off', x: MTN_R + 24 + Math.random() * 70, jy: 0 }, { broadcast: true, save: true })
        send('result', { id: myId, result: 'win' })
        toast(`🎉 ${total}점 — 칼퇴!`)
      } else {
        toast(`🥌 ${total}점 — ${CURL_PASS}점을 못 넘었다`)
        startTumble('🥌')
      }
    }, 900)
  }, [myId, toast, setCurl, setMe, send, startTumble])

  // 퇴근길 미니게임 — 부스에서 Space로 열고, 끝나면 칼퇴(집으로) 또는 실패(기회 -1, 사무실로 굴러감)
  // 2026-11-30: 🏢 퇴근길 건물에 들어가면 무대 대신 이 창이 바로 뜬다(부스 Space도 그대로 됨).
  // 이미 칼퇴했거나 기회를 다 쓴 날은 기록 안 남는 연습 판으로 연다.
  const openMini = useCallback((opt?: { practice?: boolean; auto?: boolean }) => {
    const cur = meRef.current
    const md = modeRef.current
    if (!cur || !myId || !today || !isMiniMode(md)) return
    const done = cur.side === 'off'
    const out = !UNLIMITED && cur.falls >= fallLimit(md)
    const practice = !!opt?.practice || done || out
    const notice = done ? '☀️ 오늘은 이미 칼퇴했어요 — 이번 판은 연습' : out ? '🌙 오늘 기회를 다 썼어요 — 이번 판은 연습' : null
    keysRef.current.clear()
    const next: MiniOpen = { kind: md, seed: (miniSeed(today, myId, cur.falls, md) + Math.floor(Math.random() * 1e6)) >>> 0, practice, auto: !!opt?.auto, notice }
    miniRef.current = next
    setMini(next)
  }, [myId, today])
  const openMiniRef = useRef(openMini)
  useEffect(() => { openMiniRef.current = openMini }, [openMini])
  // 끝나는 순간 기록(연습은 기록 안 함). 창은 열어 둔 채 결과 화면(한 번 더 / 광장으로)
  const miniEnd = useCallback((end: MiniEnd) => {
    keysRef.current.clear()
    const m = meRef.current
    if (!m || !myId || miniRef.current?.practice) return
    if (end.win) {
      setMe({ ...m, side: 'off', x: MTN_R + 24 + Math.random() * 70, jy: 0 }, { broadcast: true, save: true })
      send('result', { id: myId, result: 'win', ...(end.news ? { news: end.news } : {}) })
    } else startTumble(end.label, undefined, end.text)
  }, [myId, setMe, send, startTumble])
  const miniExit = useCallback(() => {
    miniRef.current = null
    setMini(null)
    keysRef.current.clear()
    setScene('plaza')
  }, [])

  // ⚔ 대결 — 로비 메시지(신청·수락·거절·취소·소식)와 경기 메시지(DuelArena로 넘김)
  const startDuel = useCallback((d: DuelSession) => {
    keysRef.current.clear()
    setLobbyOpen(false)
    setDuel(d)
  }, [])
  useEffect(() => {
    duelMsgRef.current = msg => {
      if (!myId) return
      if (msg.type === 'invite') {
        if (msg.to !== myId || !isDuelGame(msg.game)) return // 옛 화면의 🤺 펜싱 신청은 무시
        setInvites(list => [...list.filter(i => i.id !== msg.id), { id: msg.id, from: msg.from, game: msg.game }])
        toast(`⚔ ${nickOf(msg.from)}님이 ${DUEL_GAMES[msg.game].emoji} ${DUEL_GAMES[msg.game].name} 대결 신청!`)
      } else if (msg.type === 'cancel') {
        setInvites(list => list.filter(i => i.id !== msg.id))
      } else if (msg.type === 'accept' || msg.type === 'decline') {
        const pend = pendingRef.current
        if (!pend || pend.id !== msg.id) return
        setPendingInvite(null)
        if (msg.type === 'decline') { toast(`🙅 ${nickOf(pend.to)}님이 대결을 거절했어요`); return }
        startDuel({ id: pend.id, game: pend.game, role: 'host', vsCpu: false, mySide: 'L', oppId: pend.to })
      } else if (msg.type === 'news') {
        toast(msg.text)
        addNews(msg.text)
      } else if (duelRef.current && msg.id === duelRef.current.id) {
        arenaListenerRef.current?.(msg)
      }
    }
  })
  const answer = useCallback((inv: { id: string; from: string; game: DuelGame }, ok: boolean) => {
    if (!myId) return
    setInvites(list => list.filter(i => i.id !== inv.id))
    send('duel', { type: ok ? 'accept' : 'decline', id: inv.id, from: myId })
    if (ok) startDuel({ id: inv.id, game: inv.game, role: 'guest', vsCpu: false, mySide: 'R', oppId: inv.from })
  }, [myId, send, startDuel])

  // 🏎 레이싱 — 열기(open)는 여기서 받아 참가 버튼으로, 나머지는 레이스 화면(RaceArena)으로 넘긴다
  useEffect(() => {
    raceMsgRef.current = msg => {
      if (msg.type === 'news') { toast(msg.text); addNews(msg.text); return }
      if (msg.type === 'open') {
        if (msg.host === myId) return
        if (msg.v !== RACE_PROTO) {
          // 버전이 다르면 같이 달릴 수 없다(코스·결승선이 달라짐) — 참가 버튼 대신 새로고침 안내
          toast(`🏎 ${nickOf(msg.host)}님 레이스는 버전이 달라요 — 둘 다 새로고침한 뒤 다시 열어 주세요`)
          return
        }
        setRaceOffers(list => [...list.filter(o => o.rid !== msg.rid), msg])
        toast(`🏎 ${nickOf(msg.host)}님이 퇴근 레이싱을 열었어요!`)
        setTimeout(() => setRaceOffers(list => list.filter(o => o.rid !== msg.rid)), Math.max(0, msg.startAt - COUNTDOWN_MS - (Date.now() + offsetRef.current)))
        return
      }
      if (raceRef.current && msg.rid === raceRef.current.rid) raceListenerRef.current?.(msg)
    }
  })
  const startRace = useCallback((r: Omit<RaceSession, 'offset'>) => {
    keysRef.current.clear()
    setRaceMenu(false)
    setLobbyOpen(false)
    setRaceOffers([])
    setGarageOpen(false)
    void reloadGarage()
    // 서버 시각 보정이 끝난 뒤에 시작 — 열자마자 누르면 보정 전(PC 시계 그대로)이라 출발이 어긋날 수 있다(2026-11-05)
    void getServerOffset().then(off => { offsetRef.current = off; setRace({ ...r, offset: off }) })
  }, [reloadGarage])
  const openRace = useCallback((solo: boolean) => {
    if (!myId) return
    void getServerOffset().then(off => {
      offsetRef.current = off
      const sn = Date.now() + off
      const r = { rid: `r-${myId.slice(0, 6)}-${sn}`, seed: Math.floor(Math.random() * 1e9), startAt: sn + (solo ? 0 : LOBBY_MS) + COUNTDOWN_MS, hostId: myId, solo }
      if (!solo) send('race', { type: 'open', rid: r.rid, host: myId, seed: r.seed, startAt: r.startAt, v: RACE_PROTO })
      startRace(r)
    })
  }, [myId, send, startRace])

  // 산 위 다른 사람들(붙잡기 후보) — 연습봇 포함
  const climbers = useCallback(() => {
    const list: { id: string; x: number; jy: number; tumbling: boolean }[] = []
    for (const [id, sp] of spotsRef.current) if (id !== myId && sp.side === 'night') list.push({ id, x: sp.x, jy: sp.jy, tumbling: sp.tumbling })
    const b = botRef.current
    if (b) list.push({ id: BOT_ID, x: b.x, jy: b.jy, tumbling: !!b.tumble })
    return list
  }, [myId])

  const grab = useCallback((id: string) => {
    if (!myId) return
    bumpFx(id, 'hit')
    toast(`✋ ${nickOf(id)} 붙잡아 끌어내렸다!`)
    const b = botRef.current
    if (id === BOT_ID && b) { b.tumble = { start: performance.now(), fromX: b.x }; b.vy = 0; return }
    send('grab', { from: myId, to: id })
  }, [myId, bumpFx, toast, nickOf, send])

  useEffect(() => {
    function down(e: KeyboardEvent) {
      if (isTyping(e.target) || duelRef.current || bmRef.current || raceRef.current || fortRef.current || sceneRef.current === 'plaza' || miniRef.current) return // 대결·레이싱·광장·미니게임에선 그 화면이 키를 쓴다
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        // 컬링 스톤이 미끄러지는 동안엔 걷지 않고 스위핑 — 직전과 다른 키를 누를 때만 1회
        if (modeRef.current === 'curling' && curlRef.current.phase === 'slide') {
          if (!e.repeat && lastSweepKeyRef.current !== e.key) { sweepTapsRef.current.push(performance.now()); lastSweepKeyRef.current = e.key }
          return
        }
        keysRef.current.add(e.key)
        return
      }
      if (e.code !== 'Space' && e.key !== ' ') return
      e.preventDefault()
      if (e.repeat) return
      const cur = meRef.current
      if (!cur || cur.tumbling) return
      const md = modeRef.current
      if (isMiniMode(md) && cur.side === 'night' && atBooth(cur.x)) {
        openMiniRef.current()
      } else if (md === 'archery' && cur.side === 'night' && atArchLine(cur.x)) {
        archPress()
      } else if (md === 'curling' && cur.side === 'night' && atHack(cur.x)) {
        curlPress()
      } else if (onClimbSide(cur.x)) {
        // 바로 앞에 붙잡을 사람이 있으면 점프 대신 붙잡기(그 순간 장애물이 오면 나도 위험) — 산·복도·눈길에서만
        const target = cur.side === 'night' && (md === 'landslide' || md === 'patrol') ? grabTarget(cur, climbers()) : null
        if (target) grab(target)
        else if (cur.jy === 0) vyRef.current = JUMP_V // 땅에 닿아 있을 때만(공중 점프·선입력 없음)
      } else if (cur.side === 'off' && onHomeSlope(cur.x)) {
        throwBomb()
      } else if (!onMountain(cur.x)) {
        swing()
      }
    }
    function up(e: KeyboardEvent) { keysRef.current.delete(e.key) }
    const clear = () => keysRef.current.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
    }
  }, [swing, throwBomb, climbers, grab, archPress, curlPress])

  // 연습봇(탄막): 주차장 가운데쯤에서 낮은 탄은 (조금 틀리게) 뛰어넘고, 떨어지는 그림자는 옆으로 피한다. 20초 버티면 처음으로
  const botDodge = useCallback((b: Bot, t: number, dt: number, day: string, serverNow: number) => {
    if (t < b.restUntil) return
    const shots = liveShots(day, serverNow)
    let target = ARENA_L + 140
    const shadow = dropShadows(day, serverNow).find(d => Math.abs(d.x - b.x) < 30)
    if (shadow) target = shadow.x > b.x ? b.x - 60 : b.x + 60
    target = Math.max(ARENA_L + 10, Math.min(ARENA_R - 10, target))
    if (Math.abs(target - b.x) > 1) b.x += Math.sign(target - b.x) * Math.min(Math.abs(target - b.x), WALK_SPEED * (shadow ? 1 : 0.6) * dt)
    if (b.jy === 0 && b.vy === 0) {
      const low = shots.find(s => s.kind === 'low' && s.x > b.x && (s.x - b.x) / SHOT_SPEED < 0.12 + b.err)
      const high = shots.some(s => s.kind === 'high' && s.x > b.x && (s.x - b.x) / SHOT_SPEED < 0.7)
      if (low && !high) { b.vy = JUMP_V; b.err = (Math.random() - 0.5) * 0.12 }
    }
    if (b.vy !== 0 || b.jy > 0) {
      b.jy += b.vy * dt
      b.vy -= GRAVITY * dt
      if (b.jy <= 0) { b.jy = 0; b.vy = 0 }
    }
    if (!inArena(b.x)) { b.dodgeStart = -1; return }
    if (b.dodgeStart < 0) b.dodgeStart = serverNow
    if (shotHit(b.x, b.jy, shots)) { b.tumble = { start: t, fromX: b.x }; b.vy = 0; b.dodgeStart = -1; return }
    if (serverNow - b.dodgeStart >= DODGE_SURVIVE_MS) { b.x = FOOT_X; b.jy = 0; b.vy = 0; b.dodgeStart = -1; b.restUntil = t + 2000 }
  }, [])

  // 연습봇(줄넘기): 줄 안 가운데에 서서 박자에 맞춰(±60ms 오차) 뛴다 — 판정 결과는 내 화면에만 더한다
  const botRope = useCallback((b: Bot, _t: number, dt: number, serverNow: number) => {
    const target = (ROPE_L + ROPE_R) / 2 - 30
    if (Math.abs(target - b.x) > 1 && b.jy === 0) b.x += Math.sign(target - b.x) * Math.min(Math.abs(target - b.x), WALK_SPEED * 0.6 * dt)
    if (inRope(b.x)) {
      const { k, off } = ropeBeat(serverNow)
      const nextK = off < 0 ? k : k + 1
      const untilBottom = nextK * ROPE_PERIOD_MS - serverNow
      if (b.jy === 0 && b.vy === 0 && b.rJumped !== nextK && untilBottom <= (JUMP_V / GRAVITY) * 1000 + b.err * 1000) {
        b.vy = JUMP_V
        b.rJumped = nextK
        b.err = (Math.random() - 0.5) * 0.12
      }
      if (Math.abs(off) <= ROPE_HALF_MS) {
        if (b.rtK !== k) { b.rtK = k; b.rtMin = b.jy } else b.rtMin = Math.min(b.rtMin, b.jy)
      } else if (off > ROPE_HALF_MS && b.rtK === k && b.rJudged !== k) {
        b.rJudged = k
        recordRope(k, BOT_ID, b.rtMin > ROPE_CLEAR)
      }
    }
    if (b.vy !== 0 || b.jy > 0) {
      b.jy += b.vy * dt
      b.vy -= GRAVITY * dt
      if (b.jy <= 0) { b.jy = 0; b.vy = 0 }
    }
  }, [recordRope])

  // ── 메인 루프: 이동·점프·충돌·굴러떨어짐 + 보내기/저장 ──
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let lastSave = 0
    let blockedToastAt = 0
    let lastClock = 0
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      const serverNow = Date.now() + offsetRef.current
      // clock이 바뀌면 운동장 창 전체가 다시 그려진다. 매 프레임 필요한 건 퇴근길 화면(장애물 움직임)뿐 —
      // 광장·레이싱·대결 중엔 그 화면이 스스로 그리니 1초에 4번(모집 남은 초·차고 시계용)만(2026-11-05 버벅임 수정)
      const ownScreen = sceneRef.current === 'plaza' || raceRef.current || duelRef.current || bmRef.current || fortRef.current
      if (!ownScreen || serverNow - lastClock >= 250) { lastClock = serverNow; setClock(serverNow) }
      const md = modeRef.current
      const cur = meRef.current
      if (cur && myId && today) {
        let next: Spot | null = null
        const tb = tumbleRef.current
        if (tb) {
          // 기슭까지 데굴데굴
          const p = Math.min(1, (t - tb.start) / TUMBLE_MS)
          const x = tb.fromX + (FOOT_X - tb.fromX) * p
          const jy = Math.max(0, tb.fromJy * (1 - p) + Math.sin(p * Math.PI) * 26)
          next = { ...cur, x, jy: p >= 1 ? 0 : jy, z: 0, side: 'night', tumbling: p < 1 }
          if (p >= 1) tumbleRef.current = null
        } else {
          const k = keysRef.current
          // 대결 중·컬링 스톤이 미끄러지는 중엔 걷지 않는다
          const dx = duelRef.current || bmRef.current || raceRef.current || fortRef.current || sceneRef.current === 'plaza' || miniRef.current || (md === 'curling' && curlRef.current.phase === 'slide') ? 0 : (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0)
          let { x, z, jy, side, facing } = cur
          if (dx) {
            facing = dx > 0 ? 1 : -1
            // 도전 구간 걷는 속도: 산·눈길 = 천천히 오르기 / 복도 = 살금살금 / 주차장·트랙·광장 = 평소대로
            const flat = md !== 'landslide'
            const courseSpeed = md === 'landslide' || md === 'patrol' ? CLIMB_SPEED : WALK_SPEED
            let speed = WALK_SPEED
            if (onClimbSide(x) || (dx > 0 && x >= MTN_L - 1 && x < PEAK_X)) speed = dx > 0 || flat ? courseSpeed : DESCEND_SPEED
            else if (onHomeSlope(x)) speed = flat ? WALK_SPEED : dx < 0 ? CLIMB_SPEED * 1.8 : DESCEND_SPEED
            let nx = x + dx * speed * dt
            // 사무실 쪽에서 도전 구간에 들어서려는데 오늘 기회를 다 썼으면 막는다(줄넘기는 기회 차감 없음)
            if (!UNLIMITED && md !== 'rope' && side === 'night' && cur.falls >= fallLimit(md) && nx > MTN_L - 2) {
              nx = MTN_L - 2
              if (t - blockedToastAt > 3000) { blockedToastAt = t; toast('🌙 오늘은 기회를 다 썼어요 — 야근 확정') }
            }
            nx = Math.max(EDGE, Math.min(W - EDGE, nx))
            // 탄막·양궁·줄넘기 날엔 걸어서 결승선을 넘을 수 없고(버티기·과녁·줄넘기로만), 칼퇴한 쪽에서 되돌아올 수도 없다
            if (md === 'dodge' || md === 'archery' || md === 'rope' || md === 'curling' || isMiniMode(md)) {
              if (side === 'night') nx = Math.min(nx, isMiniMode(md) ? BOOTH_X + BOOTH_BOX : md === 'dodge' ? ARENA_R : md === 'archery' ? ARCH_LINE + ARCH_BOX : md === 'curling' ? HACK_X + HACK_BOX : PEAK_X - 24)
              else nx = Math.max(nx, MTN_R + 4)
            }
            const crossed = applyCross({ ...cur, x, jy, side }, nx)
            x = crossed.x
            side = crossed.side
            jy = crossed.jy
          }
          if (onMountain(x)) z = Math.max(0, z - DEPTH_SPEED * 2 * dt)
          // 점프(도전 구간에서만 vy가 생긴다)
          if (vyRef.current !== 0 || jy > 0) {
            jy += vyRef.current * dt
            vyRef.current -= GRAVITY * dt
            if (jy <= 0) { jy = 0; vyRef.current = 0 }
          }
          if (!onMountain(x) && jy > 0) { jy = 0; vyRef.current = 0 }
          next = { ...cur, x, z, jy, side, facing }
          const moved = next.x !== cur.x || next.z !== cur.z || next.jy !== cur.jy || next.side !== cur.side || next.facing !== cur.facing
          // 충돌·걸림은 가만히 서 있어도 매 프레임 본다
          if (side === 'night' && onClimbSide(x)) {
            const hit = hitBy(x, jy, liveObstacles(today, serverNow, bombsRef.current, md))
            const caught = md === 'patrol' && (x !== cur.x || jy > 0) && bossCatching(today, serverNow)
            const shot = md === 'dodge' ? shotHit(x, jy, liveShots(today, serverNow)) : null
            const label = hit ? hit.label : caught ? '👀' : shot ? shot.label : null
            if (label) {
              meRef.current = next
              startTumble(label)
              raf = requestAnimationFrame(loop)
              return
            }
          }
          if (!moved) next = null
        }
        if (next) {
          const now = Date.now()
          const important = next.tumbling !== cur.tumbling || next.side !== cur.side
          setMe(next, { broadcast: important || now - lastSentRef.current >= BROADCAST_MS, save: important && !next.tumbling })
        }
        // 수: 주차장 안에서 버틴 시간 — 20초면 칼퇴, 밖으로 나가거나 맞으면 0부터
        const md2 = meRef.current
        if (md === 'dodge' && md2) {
          if (md2.side === 'night' && !md2.tumbling && inArena(md2.x)) {
            if (dodgeStartRef.current === null) dodgeStartRef.current = serverNow
            const survived = serverNow - dodgeStartRef.current
            if (survived >= DODGE_SURVIVE_MS) {
              dodgeStartRef.current = null
              setDodgeSurvived(null)
              vyRef.current = 0
              setMe({ ...md2, side: 'off', x: MTN_R + 24 + Math.random() * 70, jy: 0 }, { broadcast: true, save: true })
              send('result', { id: myId, result: 'win' })
              toast('🎉 20초 버티기 성공 — 칼퇴!')
            } else setDodgeSurvived(survived)
          } else if (dodgeStartRef.current !== null) {
            dodgeStartRef.current = null
            setDodgeSurvived(null)
          }
        }
        // 금: 줄이 바닥에 닿는 순간 앞뒤로 줄 안에 있었으면 그동안 가장 낮았던 높이로 통과 판정
        const mr = meRef.current
        if (md === 'rope' && mr && mr.side === 'night' && !mr.tumbling && inRope(mr.x)) {
          const { k: rk, off } = ropeBeat(serverNow)
          const tr = ropeTrackRef.current
          if (Math.abs(off) <= ROPE_HALF_MS) {
            if (tr.k !== rk) ropeTrackRef.current = { k: rk, min: mr.jy }
            else tr.min = Math.min(tr.min, mr.jy)
          } else if (off > ROPE_HALF_MS && tr.k === rk && ropeJudgedRef.current !== rk) {
            ropeJudgedRef.current = rk
            const ok = tr.min > ROPE_CLEAR
            recordRope(rk, myId, ok)
            send('rope', { k: rk, id: myId, ok })
            if (!ok) { bumpFx(myId, 'hit'); toast('🪢 걸렸다! 처음부터') }
          }
        }
        // 멈췄으면 마지막 위치를 한 번 더 보내고, 바뀐 게 있으면 주기적으로 저장
        const me2 = meRef.current
        const now = Date.now()
        if (me2 && dirtyRef.current && !next && now - lastSave >= SAVE_MS) {
          lastSave = now
          dirtyRef.current = false
          sendMove(me2)
          void saveRow(myId, me2)
        }
      }
      const b = botRef.current
      if (b && today) {
        if (md === 'dodge' && !b.tumble) botDodge(b, t, dt, today, serverNow)
        else if (md === 'rope' && !b.tumble) botRope(b, t, dt, serverNow)
        else if (md !== 'archery' && md !== 'curling' && !isMiniMode(md)) stepBot(b, t, dt, liveObstacles(today, serverNow, bombsRef.current, md), { mode: md, day: today, serverNow })
        // 연습봇이 내 바로 뒤에 붙으면 반반 확률로 나를 붙잡는다(2.5초에 한 번만 시도)
        const m = meRef.current
        if (m && myId && (md === 'landslide' || md === 'patrol') && !tumbleRef.current && m.side === 'night' && !b.tumble && t >= b.grabReadyAt && grabTarget(b, [{ id: myId, x: m.x, jy: m.jy, tumbling: false }])) {
          b.grabReadyAt = t + 2500
          if (Math.random() < 0.5) { bumpFx(myId, 'hit'); startTumble('✋', BOT_ID) }
        }
        setBotSpot({ x: b.x, z: 0, jy: b.jy, side: 'night', facing: 1, message: b.tumble ? '으악' : null, falls: 0, tumbling: !!b.tumble })
      }
      // 컬링: 스톤 미끄러짐(스위핑 = 최근 SWEEP_WINDOW_MS 안에 번갈아 2번 이상)
      const st = stoneRef.current
      if (md === 'curling' && st && curlRef.current.phase === 'slide') {
        const recent = sweepTapsRef.current.filter(x => t - x <= SWEEP_WINDOW_MS)
        sweepTapsRef.current = recent
        const sw = recent.length >= 2
        setSweeping(sw)
        const nst = stoneStep(st, sw, dt)
        stoneRef.current = nst
        setStone({ x: nst.x })
        if (nst.v <= 0) { setSweeping(false); curlStopped(nst.x) }
      }
      // 금: 박자마다(결과가 모이도록 300ms 기다린 뒤) 연속 횟수 갱신 — 목표를 채우면 그 박자를 통과한 참여자 전원 칼퇴
      if (md === 'rope' && today) {
        const e = Math.floor((serverNow - ROPE_HALF_MS - 300) / ROPE_PERIOD_MS)
        if (e > ropeEvalRef.current) {
          let streak = ropeStreakRef.current
          for (let q = Math.max(ropeEvalRef.current + 1, e - 2); q <= e; q++) {
            const res = ropeResultsRef.current.get(q)
            if (!res || res.size === 0 || [...res.values()].some(v => !v)) { streak = 0; continue }
            streak++
            if (streak < ropeNeed(res.size)) continue
            streak = 0
            celebrate()
            const m = meRef.current
            if (myId && m && m.side === 'night' && res.get(myId)) {
              vyRef.current = 0
              setMe({ ...m, side: 'off', x: MTN_R + 24 + Math.random() * 90, jy: 0 }, { broadcast: true, save: true })
              send('result', { id: myId, result: 'win' })
              toast('🎉 단체 줄넘기 성공 — 다 같이 칼퇴!')
            }
            if (b && res.get(BOT_ID)) { b.x = FOOT_X; b.jy = 0; b.vy = 0 }
          }
          ropeEvalRef.current = e
          if (streak !== ropeStreakRef.current) { ropeStreakRef.current = streak; setRopeStreak(streak) }
        }
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [myId, today, setMe, send, sendMove, saveRow, startTumble, toast, bumpFx, applyCross, celebrate, recordRope, botDodge, botRope, curlStopped])

  // 닫을 때 마지막 자리 저장
  useEffect(() => () => {
    const cur = meRef.current
    if (cur && myId && dirtyRef.current) void saveRow(myId, cur)
  }, [myId, saveRow])

  // ── 한 마디 ──
  function saveMessage() {
    const cur = meRef.current
    if (!cur || !myId) return
    const message = draftMsg.trim().slice(0, MESSAGE_MAX) || null
    if (message === cur.message) return
    setMe({ ...cur, message }, { save: true })
    send('msg', { id: myId, message })
  }

  // ── 🏟 광장: 내가 어디 있는지(where)·광장 위치 방송 — 바뀔 때 + 3초마다(늦게 들어온 사람도 보이게)
  const myWhere: PlazaWhere = race ? 'race' : duel || bmBusy ? 'duel' : fortBusy ? 'fort' : bbBusy ? 'bomb' : sc.busy ? 'soccer' : bw.busy ? 'brawl' : baseballOpen ? 'baseball' : garageOpen ? 'garage' : scene
  const sendPlaza = useCallback((w: PlazaWhere) => {
    if (!myId) return
    if (!myPlazaRef.current) myPlazaRef.current = plazaSpawn(Math.max(0, members.findIndex(m => m.id === myId))) as { x: number; z: number; f: 1 | -1 }
    const p = myPlazaRef.current
    send('plaza', { id: myId, x: p.x, z: p.z, f: p.f ?? 1, w })
  }, [myId, members, send])
  useEffect(() => {
    sendPlaza(myWhere)
    const t = setInterval(() => sendPlaza(myWhere), 3000)
    return () => clearInterval(t)
  }, [myWhere, sendPlaza, online.size])
  // 내가 칼퇴하면 광장 소식에도
  const myDone = meSpot?.side === 'off'
  const prevDoneRef = useRef<boolean | null>(null)
  useEffect(() => {
    if (prevDoneRef.current === false && myDone && myId) addNews(`☀️ ${nickOf(myId)} 칼퇴!`)
    prevDoneRef.current = myDone ?? null
  }, [myDone, myId, addNews, nickOf])
  // Esc: 광장 위에 뜬 메뉴(레이싱·대결)·차고가 있으면 그것만 닫는다(운동장 창 전체가 닫히지 않게)
  const menuOpen = raceMenu || lobbyOpen || garageOpen || bombLobby || sc.lobby || bw.lobby
  const scSetLobby = sc.setLobby
  const bwSetLobby = bw.setLobby
  useEffect(() => {
    if (!menuOpen) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      setRaceMenu(false); setLobbyOpen(false); setGarageOpen(false); setBombLobby(false); scSetLobby(false); bwSetLobby(false)
    }
    window.addEventListener('keydown', onEsc, true)
    return () => window.removeEventListener('keydown', onEsc, true)
  }, [menuOpen, scSetLobby, bwSetLobby])
  const enterSpot = (spot: PlazaSpotKey) => {
    if (!myId) return
    if (spot === 'commute') { keysRef.current.clear(); setPlazaResume(myPlazaRef.current); setScene('commute'); if (isMiniMode(mode)) openMini() }
    else if (spot === 'race') {
      const offer = raceOffers[0]
      if (offer) startRace({ rid: offer.rid, seed: offer.seed, startAt: offer.startAt, hostId: offer.host, solo: false })
      else { setRaceMenu(true); setLobbyOpen(false) }
    } else if (spot === 'garage') { setGarageOpen(true); setRaceMenu(false) }
    else if (spot === 'duel') {
      const offer = bm.offers[0]
      if (offer && offer.count < bmSeatsOf(offer.size)) bm.join(offer)
      else { setFortTab(false); setLobbyOpen(true); setRaceMenu(false) }
    }
    else if (spot === 'bomb') {
      const offer = bb.offers[0]
      if (offer && offer.count < bbSeatsOf(offer.size)) withLook(look => bb.join(offer, look))
      else withLook(() => { setBombLobby(true); setLobbyOpen(false); setRaceMenu(false) })
    }
    else if (spot === 'baseball') { setLobbyOpen(false); setRaceMenu(false); setBombLobby(false); onOpenBaseball?.() }
    else if (spot === 'soccer') { setLobbyOpen(false); setRaceMenu(false); setBombLobby(false); sc.enter() }
    else if (spot === 'brawl') { setLobbyOpen(false); setRaceMenu(false); setBombLobby(false); sc.setLobby(false); bw.enter() }
    else if (spot === 'fort') {
      const offer = fort.offers[0]
      if (offer && offer.count < seatsOf(offer.mode)) fort.join(offer)
      else { setFortTab(true); setLobbyOpen(true); setRaceMenu(false); void fortProfile.reload() }
    }
  }

  // ── 그리기용 ──
  const people = members.map((m, i) => {
    const s = m.id === myId && meSpot ? meSpot : spots.get(m.id) ?? { ...spawnOf(i), jy: 0, side: 'night' as Side, facing: 1 as const, message: null, falls: 0, tumbling: false }
    return { m, s }
  })
  const renderClimbers = [
    ...people.filter(p => p.m.id !== myId && p.s.side === 'night').map(p => ({ id: p.m.id, x: p.s.x, jy: p.s.jy, tumbling: p.s.tumbling })),
    ...(botSpot ? [{ id: BOT_ID, x: botSpot.x, jy: botSpot.jy, tumbling: botSpot.tumbling }] : []),
  ]
  const nightCount = people.filter(p => p.s.side === 'night').length
  const offCount = people.length - nightCount
  const obstacles = today ? liveObstacles(today, clock, bombs, mode) : []
  const look: BossLook = mode === 'patrol' && today ? bossLook(today, clock) : 'away'
  const myFallLimit = fallLimit(mode)
  const myFallsLeft = UNLIMITED ? myFallLimit : meSpot ? Math.max(0, myFallLimit - meSpot.falls) : myFallLimit
  const bombLeft = Math.max(0, Math.ceil((lastBomb + BOMB_COOLDOWN_MS - clock) / 1000))
  // 수: 탄막 / 목: 양궁 화면 상태
  const dodgeView: DodgeView | null = mode === 'dodge' && today ? { shots: liveShots(today, clock), survived: dodgeSurvived } : null
  const atLineNow = !!meSpot && meSpot.side === 'night' && !meSpot.tumbling && atArchLine(meSpot.x)
  const archeryView: ArcheryView | null = mode === 'archery' && today ? {
    wind: windAt(today, clock), targetH: targetH(clock), atLine: atLineNow, scores: archScores,
    aim: atLineNow && archAim.phase !== 'wait' ? {
      phase: archAim.phase, angle: archAim.phase === 'angle' ? angleAt(clock - archAim.since) : archAim.angle,
      power: archAim.phase === 'power' ? powerAt(clock - archAim.since) : 0,
    } : null,
    arrows: arrows.filter(a => clock - a.firedAt <= a.flight * 1000 + 700).map(a => {
      const sec = Math.max(0, Math.min(a.flight, (clock - a.firedAt) / 1000))
      const p = arrowPos(ARCH_LINE + 10, a.angle, a.power, a.wind, sec)
      const v = a.power * ARROW_VMAX
      return { id: a.id, x: p.x, h: Math.max(0, p.h), rot: (-Math.atan2(v * Math.sin(a.angle) - ARROW_G * sec, v * Math.cos(a.angle) + a.wind * 60 * sec) * 180) / Math.PI }
    }),
  } : null
  const atHackNow = !!meSpot && meSpot.side === 'night' && !meSpot.tumbling && atHack(meSpot.x)
  const curlingView: CurlingView | null = mode === 'curling' ? {
    stone, sweeping, scores: curlScores, power: atHackNow && curl.phase === 'aim' ? curlPowerAt(clock - curl.since) : null,
  } : null
  const lookOf = (id: string) => id === BOT_ID
    ? { name: '🤖 CPU', equip: BOT_EQUIP, palette: DOODLE_PALETTE[5] }
    : { name: displayName(memberMap.get(id)) || '?', equip: equips.get(id) ?? NO_EQUIP, palette: DOODLE_PALETTE[(memberMap.get(id)?.color_key ?? 0) % 8] }
  // 🏸 경기 자리(빈자리 = CPU) — [A0, (A1), B0, (B1)]
  const bmSes = bm.session
  const bmCpuLook = (size: 1 | 2, i: number) => ({ ...lookOf(BOT_ID), name: size === 1 ? '🤖 CPU' : `🤖 CPU ${i + 1}`, palette: DOODLE_PALETTE[[5, 2, 6, 3][i % 4]] })
  const bmSeats: BmSeat[] = bmSes ? bmSes.players.map((id, i) => (id ? { look: lookOf(id), cpu: false } : { look: bmCpuLook(bmSes.size, i), cpu: true })) : []
  const bmHumans = bmSes ? bmSes.players.filter(Boolean).length : 0
  const bmMyIdx = bmSes && myId ? bmSes.players.indexOf(myId) : -1
  const plazaPerson = (id: string, p: { x: number; z: number; f?: 1 | -1 }, where: PlazaWhere): PlazaPerson => {
    const l = lookOf(id)
    const sp = id === myId ? meSpot : spots.get(id)
    return { id, name: l.name, equip: l.equip, palette: l.palette, x: p.x, z: p.z, f: p.f ?? 1, where, message: sp?.message ?? null, done: sp?.side === 'off' }
  }
  // 금: 줄넘기 화면 상태
  const ropeInside = mode === 'rope' ? people.filter(p => p.s.side === 'night' && inRope(p.s.x)).length + (botSpot && inRope(botSpot.x) ? 1 : 0) : 0
  const ropeView: RopeView | null = mode === 'rope' ? { angle: ropeAngle(clock), streak: ropeStreak, need: ropeNeed(Math.max(1, ropeInside)), inside: ropeInside } : null
  let hint: string | null = null
  if (meSpot && !meSpot.tumbling) {
    const night = meSpot.side === 'night'
    if (night && mode === 'curling' && (atHack(meSpot.x) || curl.phase !== 'aim')) {
      hint = curl.phase === 'aim' ? 'Space: 힘 고정 → 투구' : curl.phase === 'slide' ? (sweeping ? '🧹 스위핑 중!' : '←→ 번갈아 연타 = 스위핑') : '🥌 …'
    } else if (night && isMiniMode(mode) && atBooth(meSpot.x)) {
      hint = myFallsLeft <= 0 && !UNLIMITED ? '오늘은 야근 확정 🌙' : `Space: ${MODES[mode].emoji} ${MODES[mode].name} 시작${UNLIMITED ? '' : ` (기회 ${myFallsLeft})`}`
    } else if (night && mode === 'archery' && atArchLine(meSpot.x)) {
      hint = archAim.phase === 'angle' ? 'Space: 각도 고정' : archAim.phase === 'power' ? 'Space: 힘 고정 → 발사!' : '🏹 …'
    } else if (night && !onMountain(meSpot.x) && meSpot.x > MTN_L - 40) {
      hint = myFallsLeft <= 0 && mode !== 'rope' ? '오늘은 야근 확정 🌙'
        : UNLIMITED || mode === 'rope' ? MODES[mode].go : `${MODES[mode].go} (기회 ${myFallsLeft})`
    } else if (night && mode === 'dodge' && inArena(meSpot.x)) {
      hint = 'Space 점프 · ←→ 피하기'
    } else if (night && mode === 'rope') {
      hint = inRope(meSpot.x) ? 'Space — 줄이 바닥에 닿을 때 떠 있기' : '→ 줄 안으로'
    } else if (night && onClimbSide(meSpot.x)) {
      if (mode === 'patrol' && look !== 'away') hint = look === 'look' ? '👀 멈춰!!' : '⚠ 돌아본다!'
      else hint = grabTarget(meSpot, renderClimbers) ? '✋ Space 붙잡기!' : 'Space 점프!'
    } else if (mode === 'landslide' && meSpot.side === 'off' && onHomeSlope(meSpot.x)) hint = bombLeft > 0 ? `💣 ${bombLeft}초 뒤 다시` : 'Space: 💣 업무 폭탄'
    else if (mode === 'landslide' && meSpot.side === 'off' && meSpot.x < MTN_R + 40) hint = '← 비탈에서 💣 던지기'
  }

  // 공통 모달(PgModal)이 하나라도 떠 있는지 — 알림 위치 결정용
  const pgModalOpen = !!myId && (
    (raceMenu && !race && !duel && !garageOpen) ||
    (lobbyOpen && !duel && !bmBusy && !fortBusy) ||
    (bombLobby && !bbBusy && !!bombLook) ||
    (!!fort.room && !fort.session) || (!!bb.room && !bb.session) || (!!bm.room && !bm.session) || sc.modalOpen || bw.modalOpen
  )

  // ── 풀화면(2026-11-21 STEP A) — 게임 중이면 야구처럼 화면 전체를 쓰고 게임판을 화면에 맞게 최대한 키운다.
  // 예전엔 1080×320 판을 작은 창에 넣고 줄이기만 해서 폰 세로에선 0.36배(손바닥 반만 한 띠), PC에선 1배를 못 넘었다.
  // 대상: 퇴근길·배드민턴·1:1 대결·포격전·레이스 경기 중. PC 광장은 예전 창 그대로.
  // PC는 ⤡ 작게로 예전 창으로 돌아갈 수 있고(기억함), 휴대폰·태블릿은 항상 풀화면.
  // STEP C(같은 날): 휴대폰·태블릿은 광장까지 늘 풀화면(작은 창은 0.36배라 문·글씨가 안 보였다). 🚗 차고도 판 안 화면이라 경기처럼 취급.
  const inGame = !!myId && (!!duel || !!race || !!fort.session || !!bmSes || scene === 'commute' || garageOpen)
  const full = isTouchDev || (inGame && pcFull)
  // 차고는 판 높이(H) 화면이라, 광장에서 차고를 열면 판을 H로 줄인다(아래로 광장이 비쳐 보이지 않게)
  const boardH = scene === 'plaza' && !garageOpen ? PLAZA_H : H
  // 판을 담을 남은 자리 — 크기를 재서 배율을 정한다(위아래 줄 높이는 화면마다 달라 계산 대신 실제로 잰다)
  useEffect(() => {
    const el = stageRef.current
    if (!full || !el) return
    const fit = () => setStage({ w: el.clientWidth, h: el.clientHeight })
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [full])
  const fullZoom = stage.w && stage.h ? Math.max(0.2, Math.min(FULL_MAX_ZOOM, stage.w / W, stage.h / boardH)) : 1

  // PC 광장 = 고르기 화면(PlazaMenu, 2026-11-24). 휴대폰은 예전 Plaza(pick).
  // 누가 방을 열면 고르기 화면 맨 위 띠에 '참가하기' — PC 광장에선 예전 떠다니는 모집 카드 대신 이것만 띄운다.
  const pcMenu = !isTouchDev && scene === 'plaza'
  const nm = (id: string) => displayName(memberMap.get(id)) || '?'
  const noGame = !race && !duel && !bmBusy && !fortBusy && !bbBusy && !garageOpen && !sc.busy && !bw.busy
  const plazaSubs: Partial<Record<PlazaSpotKey, string>> = {
    commute: `오늘: ${MODES[mode].emoji} ${MODES[mode].name}`,
    race: raceOffers[0] ? `${displayName(memberMap.get(raceOffers[0].host))}님 모집 ${Math.max(0, Math.ceil((raceOffers[0].startAt - COUNTDOWN_MS - clock) / 1000))}초 · 참가` : '다같이 · CPU랑',
    garage: garage.mine?.team ? `🪙 ${garage.mine.coins}` : '구단 고르기',
    duel: bm.offers[0] ? `${displayName(memberMap.get(bm.offers[0].host))}님 모집 중 · 참가` : '1:1 · 2:2 · CPU',
    fort: fort.offers[0] ? `${displayName(memberMap.get(fort.offers[0].host))}님 모집 중 · 참가` : '1:1 · 2:2 · 3:3 팀전 · CPU',
    bomb: bb.offers[0] ? `${displayName(memberMap.get(bb.offers[0].host))}님 모집 중 · 참가` : bombLook ? '1:1 · 2:2 · 내 캐릭터로' : '캐릭터 고르기',
    soccer: sc.sub,
    baseball: '개인전 · 대결 · 토너먼트',
    brawl: bw.sub,
  }
  const myCar = myId && pcMenu ? carOf(garage.mine, garage.gifts, clock) : null
  const plazaMe = myId && pcMenu ? {
    name: nm(myId), number: kitNumber(memberMap.get(myId)?.back_number, nm(myId)), equip: lookOf(myId).equip, color: lookOf(myId).palette.bg,
    car: myCar, coins: garage.mine ? garage.mine.coins : null, carName: myCar ? `${carInfo(myCar.body).emoji} ${carInfo(myCar.body).name}` : '',
  } : null
  const plazaInvites: PlazaInvite[] = !noGame ? [] : [
    ...raceOffers.flatMap(o => {
      const left = Math.max(0, Math.ceil((o.startAt - COUNTDOWN_MS - clock) / 1000))
      return left <= 0 ? [] : [{ id: 'r' + o.rid, spot: 'race' as const, emoji: '🏎️', color: '#DC2626', text: `${nm(o.host)}님이 퇴근 레이싱 모집 중`, sub: `${left}초 안에 참가하면 같이 달려요`, full: false,
        onJoin: () => startRace({ rid: o.rid, seed: o.seed, startAt: o.startAt, hostId: o.host, solo: false }), onDismiss: () => setRaceOffers(list => list.filter(x => x.rid !== o.rid)) }]
    }),
    ...fort.offers.slice(0, 1).map(o => ({ id: 'f' + o.fid, spot: 'fort' as const, emoji: '💥', color: '#EA580C', text: `${nm(o.host)}님이 포격전 ${MODE_LABEL[o.mode] ?? o.mode} 모집 중`, sub: `${o.count}/${seatsOf(o.mode)}명 · 빈자리는 CPU`, full: o.count >= seatsOf(o.mode),
      onJoin: () => { setLobbyOpen(false); fort.join(o) }, onDismiss: () => fort.dismissOffer(o.fid) })),
    ...bb.offers.slice(0, 1).map(o => ({ id: 'b' + o.bid, spot: 'bomb' as const, emoji: '🧨', color: '#F2734F', text: `${nm(o.host)}님이 폭탄 놀이터 ${o.size}:${o.size} 모집 중`, sub: `${o.count}/${bbSeatsOf(o.size)}명 · 빈자리는 CPU`, full: o.count >= bbSeatsOf(o.size),
      onJoin: () => { setLobbyOpen(false); setBombLobby(false); withLook(look => bb.join(o, look)) }, onDismiss: () => bb.dismissOffer(o.bid) })),
    ...(SOCCER_ON && sc.invite ? [{ id: 's' + sc.invite.id, spot: 'soccer' as const, emoji: '⚽', color: '#16A34A', text: `${nm(sc.invite.host)}님이 ${sc.invite.label} 모집 중`, sub: `${sc.invite.count}/${sc.invite.cap}명 · 빈자리는 CPU`, full: sc.invite.count >= sc.invite.cap, onJoin: sc.invite.join, onDismiss: sc.invite.dismiss }] : []),
    ...(bw.invite ? [{ id: 'w' + bw.invite.id, spot: 'brawl' as const, emoji: '🥊', color: '#E11D48', text: `${nm(bw.invite.host)}님이 ${bw.invite.label} 모집 중`, sub: `${bw.invite.count}/${bw.invite.cap}명 · 빈자리는 CPU`, full: bw.invite.count >= bw.invite.cap, onJoin: bw.invite.join, onDismiss: bw.invite.dismiss }] : []),
    ...bm.offers.slice(0, 1).map(o => ({ id: 'm' + o.bid, spot: 'duel' as const, emoji: '🏸', color: '#2563EB', text: `${nm(o.host)}님이 배드민턴 ${o.size === 1 ? '1:1' : '2:2'} 모집 중`, sub: `${o.count}/${bmSeatsOf(o.size)}명 · 빈자리는 CPU`, full: o.count >= bmSeatsOf(o.size),
      onJoin: () => { setLobbyOpen(false); bm.join(o) }, onDismiss: () => bm.dismissOffer(o.bid) })),
  ]

  // 운동장 판 안쪽(광장·퇴근길 그림·캐릭터·장애물·알림·모집 카드·로비 창 등) — 예전 창과 퇴근길 게임 화면이 같이 쓴다
  // 경기 판(포격전·배드민턴·대결·폭탄·레이싱·축구·격투)은 화면 틀(풀화면 GameArena / 예전 창)과 상관없이 늘 같은 자리(각 return의 첫 자식)에서 그린다.
  // 예전엔 boardContent 안에 있어서 PC "창 모드로 ↔ ⤢ 크게"를 누르면 틀이 바뀌며 판이 새로 만들어져 게임이 처음부터 다시 시작됐다(2026-11-26).
  // 늘 같은 DOM 상자(gameBox)에 포털로 그리고, 그 상자를 지금 화면의 판 자리(gameSlot)로 옮겨 붙인다 — 포털 대상이 바뀌면 React가 새로 만들기 때문.
  const gameLayer = gameBox ? createPortal(<>
          {fort.session && myId && (
            <FortArena key={fort.session.fid} fid={fort.session.fid} hostId={fort.session.hostId} myId={myId} offset={fort.session.offset}
              initial={fort.session.initial} humans={fort.session.humans}
              lookOf={id => (isCpuId(id) ? { name: `🤖 CPU${id.slice(4)}`, equip: BOT_EQUIP, palette: DOODLE_PALETTE[5] } : lookOf(id))}
              send={msg => send('fort', msg as unknown as Record<string, unknown>)}
              listen={fort.setArenaListener}
              onEnd={(st: FortState) => {
                const ses = fort.session
                if (!ses) return
                const mine = st.players.find(p => p.id === myId)
                const result = st.winner === 'draw' ? 'draw' : mine && st.winner === mine.team ? 'win' : 'lose'
                toast(result === 'win' ? '🏆 포격전 승리!' : result === 'draw' ? '🤝 포격전 무승부' : '😵 포격전 패배')
                void fortProfile.record(ses.fid, result, ses.humans, st.mode)
                void gameReward('fort', ses.fid, result, 0, ses.humans).then(got => { const t = rewardText(got); if (t) toast(t) })
                if (ses.humans > 1 && ses.hostId === myId) {
                  const team = (t: 'A' | 'B') => st.players.filter(p => p.team === t).map(p => (isCpuId(p.id) ? 'CPU' : nickOf(p.id))).join('·')
                  const text = st.winner === 'draw' ? `💥 포격전 ${team('A')} vs ${team('B')} 무승부` : `💥 포격전 ${team(st.winner as 'A' | 'B')} 승리! (vs ${team(st.winner === 'A' ? 'B' : 'A')})`
                  addNews(text)
                  send('fort', { type: 'news', text })
                }
              }}
              onClose={() => fort.endSession()}
              // 야구식 게임 화면(2026-11-22). PC에서 ⤡ 작게(창 모드)면 예전처럼 판 안에
              arena={arenaOpt}
            />
          )}
          {bmSes && myId && bmMyIdx >= 0 && (
            <BadmintonArena key={bmSes.bid} size={bmSes.size} seats={bmSeats} myIdx={bmMyIdx}
              net={bmHumans > 1 ? { bid: bmSes.bid, role: bmSes.hostId === myId ? 'host' : 'guest', seed: bmSes.seed, relay: payload => bmRelay(bmSes.bid, payload), listen: bm.setArenaListener } : undefined}
              onEnd={onBmEnd}
              onClose={() => bm.endSession()}
              arena={arenaOpt}
            />
          )}
          {duel && myId && (
            <DuelArena key={duel.id} id={duel.id} game={duel.game} role={duel.role} vsCpu={duel.vsCpu} mySide={duel.mySide}
              looks={duel.mySide === 'L' ? { L: lookOf(myId), R: lookOf(duel.oppId) } : { L: lookOf(duel.oppId), R: lookOf(myId) }}
              send={msg => send('duel', msg)}
              listen={fn => { arenaListenerRef.current = fn }}
              onEnd={(winner, score) => {
                const names = duel.mySide === 'L' ? [lookOf(myId).name, lookOf(duel.oppId).name] : [lookOf(duel.oppId).name, lookOf(myId).name]
                const text = `⚔ ${DUEL_GAMES[duel.game].emoji} ${names[0]} ${score.L} : ${score.R} ${names[1]} — ${winner === 'L' ? names[0] : names[1]} 승!`
                toast(text)
                if (!duel.vsCpu) addNews(text)
                if (!duel.vsCpu && duel.role === 'host') send('duel', { type: 'news', id: duel.id, text })
              }}
              onClose={() => setDuel(null)}
            />
          )}
          {bb.session && myId && (
            <BombGame key={bb.session.bid} session={bb.session} myId={myId} nickOf={nickOf}
              relay={payload => send('bb', { type: 'game', bid: bb.session!.bid, payload } as unknown as Record<string, unknown>)}
              setRelayListener={bb.setRelayListener}
              onEnd={onBbEnd}
              onClose={() => bb.endSession()}
              arena={arenaOpt} />
          )}
          {bombPractice && myId && bombLook && (
            <BombPracticeModal look={bombLook} name={displayName(memberMap.get(myId)) || '나'} map={practiceMap} onEnd={onPracticeEnd} onClose={() => setBombPractice(false)}
              arena={arenaOpt} />
          )}
          {race && myId && (
            <RaceArena key={race.rid} rid={race.rid} seed={race.seed} startAt={race.startAt} hostId={race.hostId} myId={myId} solo={race.solo}
              offset={race.offset}
              interior={cabinViewOf(garage.mine, carOf(garage.mine, garage.gifts, clock).body)}
              lookOf={id => { const l = lookOf(id); const row = garage.rows.get(id); const c = carOf(row, garage.gifts, clock); return { name: l.name, palette: l.palette, car: { ...c, cabin: rearOfRow(row, c.body, c.team) } } }}
              send={msg => send('race', msg)}
              listen={fn => { raceListenerRef.current = fn }}
              onEnd={text => { toast(text); if (!race.solo) { addNews(text); send('race', { type: 'news', text }) } }}
              onFinish={(rank, humans) => {
                void garage.reward(race.rid, rank, humans).then(got => {
                  if (got === null) return
                  toast(got > 0 ? `🪙 코인 +${got} (차고에서 부품을 살 수 있어요)` : rank > 0 ? '🪙 오늘 받을 수 있는 코인을 다 받았어요' : '⏱ 시간 초과 — 코인 없음')
                })
              }}
              onClose={() => setRace(null)}
              arena={arenaOpt}
            />
          )}
          {/* ── ⚽ 축구장: 로비 · 대기실 · 경기 창 · PK 창 · 모집 카드 */}
          {sc.ui}
          {/* ── 🥊 격투장: 로비 · 대기실 · 경기 창 · 모집 카드 */}
          {bw.ui}
    </>, gameBox) : null

  const boardContent = (
    <>
          {pcMenu && !garageOpen && ( // 차고가 열리면 뒤의 3D 두 개(차·선수)를 내린다 — 차고 들어갈 때 렉
            <div className="absolute inset-0 z-[35]">
              <PlazaMenu
                active={!race && !duel && !bmBusy && !fortBusy && !bbBusy && !sc.busy && !bw.busy && !garageOpen && !raceMenu && !lobbyOpen && !bombLobby && !sc.lobby && !bw.lobby && !closetOpen && !baseballOpen}
                selected={pickSpot} onSelect={setPickSpot} onEnter={key => { setPickSpot(key); enterSpot(key) }}
                subs={plazaSubs} invites={plazaInvites}
                here={[...(myId ? [{ id: myId, name: nm(myId), isMe: true }] : []), ...members.filter(m => m.id !== myId && online.has(m.id) && (plazaPos.get(m.id)?.where ?? 'plaza') === 'plaza').map(m => ({ id: m.id, name: nm(m.id), isMe: false }))]}
                others={members.filter(m => m.id !== myId && online.has(m.id)).map((m, i) => plazaPerson(m.id, plazaPos.get(m.id) ?? plazaSpawn(i + 1), plazaPos.get(m.id)?.where ?? 'plaza'))}
                news={news.length ? news[news.length - 1] : null}
                me={plazaMe}
              />
            </div>
          )}
          {scene === 'plaza' && !pcMenu && (
            <div className="absolute inset-0 z-[35]">
              <Plaza
                active={!(isTouchDev && arenaOpt) && !race && !duel && !bmBusy && !fortBusy && !bbBusy && !sc.busy && !bw.busy && !garageOpen && !raceMenu && !lobbyOpen && !bombLobby && !sc.lobby && !bw.lobby && !closetOpen && !baseballOpen}
                pick={isTouchDev && arenaOpt ? { selected: pickSpot } : undefined}
                me={myId ? plazaPerson(myId, plazaResume ?? plazaSpawn(Math.max(0, members.findIndex(m => m.id === myId))), 'plaza') : null}
                others={members.filter(m => m.id !== myId && online.has(m.id)).map((m, i) => plazaPerson(m.id, plazaPos.get(m.id) ?? plazaSpawn(i + 1), plazaPos.get(m.id)?.where ?? 'plaza'))}
                subs={plazaSubs}
                hot={raceOffers[0] ? 'race' : fort.offers[0] ? 'fort' : bb.offers[0] ? 'bomb' : SOCCER_ON && sc.hasOffer ? 'soccer' : bw.hasOffer ? 'brawl' : bm.offers[0] ? 'duel' : null}
                news={news.length ? news[news.length - 1] : null}
                onMove={(x, z, f) => { myPlazaRef.current = { x, z, f }; if (myId) send('plaza', { id: myId, x, z, f, w: 'plaza' }) }}
                onEnter={enterSpot}
              />
            </div>
          )}
          <StageArt mode={mode} />
          <ModeLayer mode={mode} look={look} curling={curlingView} dodge={dodgeView} archery={archeryView} rope={ropeView} />
          {miniOn && scene === 'commute' && <CommuteMini key={miniOn.seed} kind={miniOn.kind} seed={miniOn.seed} practice={miniOn.practice} notice={miniOn.notice} autoStart={miniOn.auto}
            chancesLeft={UNLIMITED ? 999 : myFallsLeft} onEnd={miniEnd} onAgain={practice => openMini({ practice, auto: true })} onExit={miniExit} />}
          {fireworks > 0 && (
            <div className="pointer-events-none absolute inset-0 z-40">
              {[[W - 230, 60, 0], [W - 140, 34, 180], [W - 70, 90, 360], [PEAK_X + 120, 54, 520], [W - 300, 110, 260], [PEAK_X + 220, 30, 700]].map(([x, y, d], i) => (
                <span key={i} className="absolute text-[30px]" style={{ left: x, top: y, animation: `pg-firework 900ms ease-out ${d}ms infinite` }}>{i % 3 === 0 ? '🎆' : i % 3 === 1 ? '🎇' : '✨'}</span>
              ))}
              <div className="absolute inset-x-0 top-14 text-center text-[18px] font-black text-[#FFF7ED] drop-shadow">🎉 불금 칼퇴 축하합니다 🎉</div>
            </div>
          )}
          <ZoneTag className="left-2 top-2" text={`🌙 야근 ${nightCount}명`} dark />
          <ZoneTag className="right-2 top-2" text={`☀️ 칼퇴 ${offCount}명`} />

          {obstacles.map(o => {
            const size = Math.min(o.top - o.bottom, o.w) * 0.85
            const rolled = o.kind === 'ping' ? 0 : ((PEAK_X - o.x) / (o.w / 2)) * (180 / Math.PI)
            return (
              <div key={o.id} className="pointer-events-none absolute z-20 flex items-center justify-center rounded-md border"
                style={{
                  left: o.x - o.w / 2, top: surfaceY(o.x, mode) - o.top, width: o.w, height: o.top - o.bottom,
                  background: o.kind === 'ping' ? 'rgba(254,226,226,0.95)' : o.kind === 'bomb' ? 'rgba(254,215,170,0.95)' : 'rgba(255,247,237,0.95)',
                  borderColor: o.kind === 'ping' || o.kind === 'bomb' ? '#E11D48' : '#7C5A3A',
                }}>
                <span style={{ fontSize: size, lineHeight: 1, transform: `rotate(${-rolled}deg)` }}>{o.label}</span>
              </div>
            )
          })}

          {botSpot && (
            <Character mode={mode} spot={botSpot} isMe={false} online nickname="🤖 연습봇" equip={BOT_EQUIP} palette={DOODLE_PALETTE[5]}
              swinging={false} hurt={!!fx.get(BOT_ID)?.hit} hint={null} />
          )}
          {[...people].sort((a, b) => b.s.z - a.s.z).map(({ m, s }) => {
            const isMe = m.id === myId
            const f = fx.get(m.id)
            return (
              <Character key={m.id} mode={mode}
                spot={s} isMe={isMe} online={isMe || online.has(m.id)}
                nickname={displayName(m)}
                equip={equips.get(m.id) ?? NO_EQUIP}
                palette={DOODLE_PALETTE[m.color_key % 8]}
                swinging={!!f?.swing} hurt={!!f?.hit}
                hint={isMe ? hint : null}
              />
            )
          })}

          {/* 로비·대기실 모달(PgModal)이 떠 있으면 게임판이 가려지므로 알림은 화면 맨 위에 띄운다 */}
          {(() => {
            const list = toasts.map(t => (
              <div key={t.id} className="rounded-full bg-[#0F172A]/90 px-3.5 py-1.5 text-[11.5px] font-semibold text-white shadow-[0_8px_20px_-8px_rgba(15,23,42,0.6)]" style={{ animation: 'pg-toast 220ms ease-out' }}>{t.text}</div>
            ))
            return pgModalOpen
              ? createPortal(<div className="pointer-events-none fixed inset-x-0 top-6 z-[330] flex flex-col items-center gap-1">{list}</div>, document.body)
              : <div className="pointer-events-none absolute inset-x-0 top-9 z-40 flex flex-col items-center gap-1">{list}</div>
          })()}
          {!loaded && <div className="absolute inset-0 z-50 flex items-center justify-center bg-white/60 text-[12px] text-[#5B6472]">불러오는 중…</div>}
          {loaded && !myId && <div className="absolute inset-x-0 bottom-2 z-50 text-center text-[11.5px] text-white">로그인 계정과 팀원이 연결되지 않아 구경만 할 수 있어요</div>}


          {/* 경기 판 자리 — 판 자체는 gameLayer(고정 위치)에서 그리고, 창 모드일 때 이 자리로 옮겨 붙인다 */}
          <div ref={gameSlot} style={{ display: 'contents' }} />

          {fort.room && !fort.session && myId && (
            <PgModal icon="💥" iconBg="#FFEDD5"
              title={`결재 포격전 ${fort.room.mode === '1v1' ? '1:1' : `${MODE_LABEL[fort.room.mode]} 팀전`}`}
              sub={fort.room.theme === 'random' ? '🎲 컨셉 랜덤' : `${THEMES[fort.room.theme].emoji} ${THEMES[fort.room.theme].name}`}
              left={<>
                <p className="text-[11px] text-[#64748B]">{fort.room.host === myId ? '팀원이 참가하면 아래에 보여요 · 빈자리는 CPU가 채워요' : `${displayName(memberMap.get(fort.room.host))}님이 시작하기를 기다리는 중…`}</p>
                {fort.room.mode !== '1v1' && <p className="text-[10.5px] font-semibold text-[#2563EB]">↔ 상대 팀 칸을 누르면 그 팀으로 옮겨요(빈칸이면 이동, 사람이 있으면 맞바꿈){fort.room.host === myId ? ' · 방장은 아무 칸이나 끌어서 다른 칸에 놓을 수 있어요' : ''}</p>}
                {fortDrag.ghost}
              <div className="grid grid-cols-2 gap-1.5">
                {Array.from({ length: seatsOf(fort.room.mode) }, (_, i) => {
                  const seat = fort.room!.seats.find(s => s.slot === i)
                  const team = slotTeam(i)
                  const mySlot = fort.room!.seats.find(s => s.id === myId)?.slot
                  const canMove = mySlot !== undefined && slotTeam(mySlot) !== team
                  const isMe = seat?.id === myId
                  return (
                    <button key={i} type="button" disabled={!canMove && fort.room!.host !== myId} onMouseDown={e => e.preventDefault()}
                      onClick={() => { if (canMove) fort.moveTo(i) }} title={canMove ? (seat ? `${displayName(memberMap.get(seat.id))}님과 자리 바꾸기` : '이 팀으로 옮기기') : undefined}
                      {...fortDrag.seatProps(i, seat ? displayName(memberMap.get(seat.id)) : 'CPU')}
                      className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 text-left transition-shadow ${canMove ? 'cursor-pointer hover:shadow-[0_0_0_2px_rgba(37,99,235,0.35)]' : 'cursor-default'} ${isMe ? 'ring-2 ring-[#E0A526]' : ''} ${fortDrag.seatClass(i)}`}
                      style={{ borderColor: TEAM_COLOR[team] + '55', background: TEAM_COLOR[team] + '10', ...fortDrag.seatStyle }}>
                      <span className="h-2 w-2 rounded-full" style={{ background: TEAM_COLOR[team] }} />
                      <span className="font-semibold text-[#0F172A]">{seat ? `${displayName(memberMap.get(seat.id))}${seat.id === fort.room!.host ? ' 👑' : ''}${isMe ? ' (나)' : ''}` : '🤖 CPU (빈자리)'}</span>
                      {canMove && <span className="ml-auto text-[10px] font-bold text-[#2563EB]">{seat ? '맞바꾸기' : '여기로'}</span>}
                    </button>
                  )
                })}
              </div>
              </>}
              right={<>
                <p className="text-[10.5px] leading-relaxed text-[#64748B]">{fort.room.host === myId ? '사람이 다 모이면 시작하세요 · 빈자리는 CPU가 채워요' : '방장이 시작하면 바로 경기가 열려요'}</p>
                {fort.room.host === myId && (
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={fort.start} className="rounded-xl bg-[#0F172A] px-3 py-2.5 text-[13px] font-extrabold text-white hover:bg-[#1E293B]">▶ 시작</button>
                )}
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={fort.leave} className="rounded-xl bg-[#F1F5F9] px-3 py-2 font-semibold text-[#0F172A] hover:bg-[#E2E8F0]">{fort.room.host === myId ? '방 닫기' : '나가기'}</button>
              </>} />
          )}

          {/* ── 💣 폭탄 놀이터: 로비 · 대기실 · 모집 카드 · 꾸미기 · 경기 창 */}
          {bombLobby && !bbBusy && myId && bombLook && (
            <PgModal icon="🧨" iconBg="#FFE4D6" title="폭탄 놀이터" onClose={() => setBombLobby(false)}
              left={<>
              <div className="flex items-center gap-3 rounded-xl bg-[#FFF8EF] p-2">
                <Critter look={bombLook} size={58} />
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] text-[#7a6a60]">내 캐릭터</span>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => setClosetOpen(true)}
                    className="rounded-lg bg-white px-2.5 py-1 text-[11.5px] font-bold text-[#3d2b2b] ring-1 ring-[#eee2d8] hover:bg-[#FFF1E8]">🎀 꾸미기</button>
                </div>
              </div>
              <div className="flex gap-1 rounded-xl bg-[#F1F5F9] p-1">
                {([1, 2, 3] as const).map(n => (
                  <button key={n} type="button" onMouseDown={e => e.preventDefault()} onClick={() => { setBbSize(n); setBbBossMode(false) }}
                    className={`flex-1 rounded-lg py-1 text-[11.5px] font-bold ${bbSize === n && !bbBossMode ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'}`}>{n}:{n}{n === 3 ? ' 넓은 맵' : ''}</button>
                ))}
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => setBbBossMode(true)}
                  className={`flex-1 rounded-lg py-1 text-[11.5px] font-bold ${bbBossMode ? 'bg-white text-[#B45309] shadow-sm' : 'text-[#64748B]'}`}>👑 보스전</button>
              </div>
              <BbMapPicker value={bbMap} onChange={setBbMap} />
              </>}
              right={<>
                <p className="text-[10.5px] leading-relaxed text-[#64748B]">{bbBossMode ? '👑 큰 보스(목숨 3개) 1명 vs 나머지 모두 · 시간까지 버티면 보스 승' : '방향키 이동 · Space 폭탄(2.5초 뒤 십자로 펑) · 맞으면 유령 — 같은 팀이 닿으면 부활, 상대가 닿으면 탈락 · 상대 팀을 모두 유령으로 만들면 승리'}</p>
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { bb.openRoom(bbSize, false, bbMap, bbBossMode ? 'random' : undefined); setBombLobby(false) }}
                  className="rounded-xl bg-[#0F172A] px-3 py-2 text-left font-semibold text-white transition-colors hover:bg-[#1E293B]">👥 방 열기 <span className="font-normal text-white/60">· 팀원 모집, 빈자리는 CPU</span></button>
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { bb.openRoom(bbSize, true, bbMap, bbBossMode ? 'cpu' : undefined); setBombLobby(false) }}
                  className="rounded-xl bg-[#F1F5F9] px-3 py-2 text-left font-semibold text-[#0F172A] transition-colors hover:bg-[#E2E8F0]">🤖 CPU랑 바로{bbBossMode ? ' (나+CPU vs 👑 CPU 보스)' : bbSize > 1 ? ` (나+CPU ${bbSize - 1} vs CPU ${bbSize})` : ''}</button>
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { setPracticeMap(bbMap === 'random' ? BB_MAP_ORDER[Math.floor(Math.random() * BB_MAP_ORDER.length)] : bbMap); setBombPractice(true); setBombLobby(false) }}
                  className="rounded-xl bg-[#FFF1E8] px-3 py-2 text-left font-semibold text-[#C2410C] transition-colors hover:bg-[#FFE4D6]">🎯 혼자 연습판 <span className="font-normal text-[#C2410C]/70">· 상자 다 부수기</span></button>
                <p className="text-[10px] text-[#94A3B8]">지금 운동장 연 팀원 {Math.max(0, online.size - 1)}명</p>
              </>} />
          )}

          {bb.room && !bb.session && myId && (
            <PgModal icon="🧨" iconBg="#FFE4D6"
              title={bb.room.boss ? '폭탄 놀이터 👑 보스전' : `폭탄 놀이터 ${bb.room.size}:${bb.room.size}${bb.room.size === 1 ? '' : ' 팀전'}`}
              sub={bb.room.map === 'random' ? '🎲 맵 무작위' : `${BB_MAPS[bb.room.map].emoji} ${BB_MAPS[bb.room.map].name}`}
              left={<>
                <p className="text-[11px] text-[#64748B]">{bb.room.host === myId ? (bb.room.boss ? '이름을 누르면 그 사람이 👑 보스' : '팀원이 참가하면 아래에 보여요 · 빈자리는 CPU가 채워요 · 이름을 누르면 옆 자리와 팀이 바뀌어요 · 끌어서 원하는 칸에 놓아도 돼요') : `${displayName(memberMap.get(bb.room.host))}님이 시작하기를 기다리는 중…`}</p>
              {bb.room.boss ? (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    {bb.room.seats.filter(Boolean).map(seat => {
                      const isBoss = bb.room!.boss === seat
                      const lk = bb.room!.looks[seat]
                      return (
                        <button key={seat} type="button" disabled={bb.room!.host !== myId} onMouseDown={e => e.preventDefault()} onClick={() => bb.setRoomBoss(isBoss ? 'random' : seat)}
                          className="flex items-center gap-2 rounded-xl border px-2 py-1 text-left" style={{ borderColor: isBoss ? '#F59E0B' : '#E2E8F0', background: isBoss ? '#FEF3C7' : '#fff' }}>
                          {lk ? <Critter look={lk} size={30} animate={false} /> : <span className="flex h-[34px] w-[30px] items-center justify-center text-[16px]">🙂</span>}
                          <span className="font-semibold text-[#0F172A]">{isBoss ? '👑 ' : ''}{displayName(memberMap.get(seat))}</span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="flex gap-1 rounded-xl bg-[#F1F5F9] p-1">
                    {([['random', '🎲 랜덤 보스'], ['cpu', '🤖 CPU 보스']] as const).map(([k, label]) => (
                      <button key={k} type="button" disabled={bb.room!.host !== myId} onMouseDown={e => e.preventDefault()} onClick={() => bb.setRoomBoss(k)}
                        className={`flex-1 rounded-lg py-1 text-[11.5px] font-bold ${bb.room!.boss === k ? 'bg-white text-[#B45309] shadow-sm' : 'text-[#64748B]'}`}>{label}</button>
                    ))}
                  </div>
                </>
              ) : (
              <div className="grid grid-cols-2 gap-1.5">
                {Array.from({ length: bbSeatsOf(bb.room.size) }, (_, i) => {
                  const seat = bb.room!.seats[i] || null
                  const team = i % 2 === 0 ? 'A' : 'B'
                  const lk = seat ? bb.room!.looks[seat] : null
                  return (
                    <button key={i} type="button" disabled={bb.room!.host !== myId} onMouseDown={e => e.preventDefault()}
                      onClick={() => bb.swapSeats(i, i % 2 === 0 ? i + 1 : i - 1)}
                      {...bbDrag.seatProps(i, seat ? displayName(memberMap.get(seat)) : 'CPU')}
                      className={`flex items-center gap-2 rounded-xl border px-2 py-1 text-left ${bbDrag.seatClass(i)}`} style={{ borderColor: BB_TEAM[team].main + '66', background: BB_TEAM[team].soft, ...bbDrag.seatStyle }}>
                      {lk ? <Critter look={lk} size={30} animate={false} /> : <span className="flex h-[34px] w-[30px] items-center justify-center text-[16px]">{seat ? '🙂' : '🤖'}</span>}
                      <span className="font-semibold text-[#0F172A]">{seat ? `${displayName(memberMap.get(seat))}${seat === bb.room!.host ? ' 👑' : ''}` : 'CPU (빈자리)'}</span>
                    </button>
                  )
                })}
              </div>
              )}
                {bbDrag.ghost}
                {bb.room.host === myId && <BbMapPicker value={bb.room.map} onChange={bb.setRoomMap} />}
              </>}
              right={<>
                <p className="text-[10.5px] leading-relaxed text-[#64748B]">{bb.room.boss ? '👑 보스(목숨 3개) vs 모두 · 시간까지 버티면 보스 승' : bb.room.host === myId ? '사람이 다 모이면 시작하세요 · 빈자리는 CPU가 채워요' : '방장이 시작하면 바로 경기가 열려요'}</p>
                {bb.room.host === myId && (
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={bb.start} className="rounded-xl bg-[#0F172A] px-3 py-2.5 text-[13px] font-extrabold text-white hover:bg-[#1E293B]">▶ 시작</button>
                )}
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={bb.leave} className="rounded-xl bg-[#F1F5F9] px-3 py-2 font-semibold text-[#0F172A] hover:bg-[#E2E8F0]">{bb.room.host === myId ? '방 닫기' : '나가기'}</button>
              </>} />
          )}

          {!pcMenu && bb.offers.length > 0 && !bbBusy && !bmBusy && !fortBusy && !race && !duel && !garageOpen && (
            <div className={`absolute left-1/2 z-[55] flex -translate-x-1/2 flex-col gap-1.5 ${scene === 'plaza' ? (raceOffers.length || fort.offers.length || bm.offers.length ? 'bottom-48' : 'bottom-11') : 'top-24'}`}>
              {bb.offers.slice(0, 2).map(o => (
                <div key={o.bid} className="flex items-center gap-3 rounded-2xl bg-[#0F172A] py-2 pl-2.5 pr-2 text-white shadow-[0_18px_40px_-12px_rgba(15,23,42,0.6)] ring-1 ring-white/10" style={{ animation: 'pg-toast 220ms ease-out' }}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FF8A5C] text-[18px]">🧨</span>
                  <div className="leading-tight">
                    <p className="text-[12.5px] font-bold">{displayName(memberMap.get(o.host))}님이 폭탄 놀이터 {o.boss ? '👑 보스전' : `${o.size}:${o.size}`} 모집 중</p>
                    <p className="text-[11px] text-white/65">{o.count}/{bbSeatsOf(o.size)}명 · {o.map === 'random' ? '🎲 맵 무작위' : `${BB_MAPS[o.map].emoji} ${BB_MAPS[o.map].name}`} · 빈자리는 CPU</p>
                  </div>
                  <button type="button" disabled={o.count >= bbSeatsOf(o.size)} onMouseDown={e => e.preventDefault()} onClick={() => { setLobbyOpen(false); setBombLobby(false); withLook(look => bb.join(o, look)) }}
                    className="rounded-xl bg-[#FACC15] px-4 py-2 text-[12.5px] font-extrabold text-[#0F172A] transition-colors hover:bg-[#FDE047] disabled:opacity-40">{o.count >= bbSeatsOf(o.size) ? '꽉 참' : '참가하기'}</button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => bb.dismissOffer(o.bid)}
                    className="rounded-lg px-2 py-1 text-[11px] font-semibold text-white/55 transition-colors hover:text-white">다음에</button>
                </div>
              ))}
            </div>
          )}

          {closetOpen && myId && (
            <BombCloset initial={bombLook} row={closet.missing ? null : closet.mine}
              members={members.filter(m => m.id !== myId).map(m => ({ id: m.id, name: displayName(m) || '?' }))}
              onClose={() => { setClosetOpen(false); afterCloset.current = null }}
              onBuy={closet.buy}
              onGift={async (to, part, message) => {
                const err = await closet.gift(to, part, message)
                if (!err) send('bbGift', { to, from: myId, part, message })
                return err
              }}
              onSave={async look => {
                if (closet.missing) { saveLook(myId, look); setLookOverride({ id: myId, look }) }
                else {
                  const err = await closet.setLook(look)
                  if (err) return err
                }
                setClosetOpen(false)
                const then = afterCloset.current
                afterCloset.current = null
                then?.(look)
                return null
              }} />
          )}

          {/* PC 창 모드: 화면을 덮는 자체 창으로 뜨는 게임(축구·PK·폭탄·격투기)은 위쪽 ⤢ 크게 버튼이 안 보여서
              풀화면으로 돌아갈 길이 없었다(2026-11-24) — 창 위 오른쪽에 같은 버튼을 띄운다. 풀화면 쪽은 GameArena의 '창 모드로' */}
          {!isTouchDev && !pcFull && (sc.playing || bw.playing || !!bb.session || bombPractice || !!bmSes) && createPortal(
            <button type="button" onMouseDown={e => e.preventDefault()} onClick={togglePcFull} title="화면 가득"
              className="fixed right-4 top-3 z-[400] rounded-xl bg-white/95 px-3 py-1.5 text-[12.5px] font-bold text-[#0F172A] shadow-lg ring-1 ring-black/10 transition-colors hover:bg-white">⤢ 크게</button>,
            document.body,
          )}
          {!pcMenu && !bbBusy && !bmBusy && !fortBusy && !race && !duel && !garageOpen && !sc.busy && bw.offerCards(scene === 'plaza' ? 'bottom-[22rem]' : 'top-40')}
          {!pcMenu && !bbBusy && !bmBusy && !fortBusy && !race && !duel && !garageOpen && !bw.busy && sc.offerCards(scene === 'plaza' ? (raceOffers.length || fort.offers.length || bm.offers.length || bb.offers.length ? 'bottom-[17rem]' : 'bottom-11') : 'top-24')}

          {bm.room && !bm.session && myId && (
            <PgModal icon="🏸" iconBg="#DCFCE7"
              title={`배드민턴 ${bm.room.size === 1 ? '1:1' : '2:2 복식'}`}
              sub={'📺 중계 시점'}
              left={<>
                <p className="text-[11px] text-[#64748B]">{bm.room.host === myId ? '팀원이 참가하면 아래에 보여요 · 빈자리는 CPU가 채워요 · 이름을 누르면 옆 자리와 팀이 바뀌어요 · 끌어서 원하는 칸에 놓아도 돼요' : `${displayName(memberMap.get(bm.room.host))}님이 시작하기를 기다리는 중…`}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {Array.from({ length: bmSeatsOf(bm.room.size) }, (_, i) => {
                  const seat = bm.room!.seats[i] || null
                  const team = seatTeam(i)
                  return (
                    <button key={i} type="button" disabled={bm.room!.host !== myId} onMouseDown={e => e.preventDefault()}
                      onClick={() => bm.swapSeats(i, i % 2 === 0 ? i + 1 : i - 1)}
                      {...bmDrag.seatProps(i, seat ? displayName(memberMap.get(seat)) : 'CPU')}
                      className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 text-left ${bmDrag.seatClass(i)}`} style={{ borderColor: TEAM_COLOR[team] + '55', background: TEAM_COLOR[team] + '10', ...bmDrag.seatStyle }}>
                      <span className="h-2 w-2 rounded-full" style={{ background: TEAM_COLOR[team] }} />
                      <span className="font-semibold text-[#0F172A]">{seat ? `${displayName(memberMap.get(seat))}${seat === bm.room!.host ? ' 👑' : ''}` : '🤖 CPU (빈자리)'}</span>
                    </button>
                  )
                })}
              </div>
              </>}
              right={<>
                <p className="text-[10.5px] leading-relaxed text-[#64748B]">{bm.room.host === myId ? '사람이 다 모이면 시작하세요 · 빈자리는 CPU가 채워요' : '방장이 시작하면 바로 경기가 열려요'}</p>
                {bm.room.host === myId && (
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={bm.start} className="rounded-xl bg-[#0F172A] px-3 py-2.5 text-[13px] font-extrabold text-white hover:bg-[#1E293B]">▶ 시작</button>
                )}
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={bm.leave} className="rounded-xl bg-[#F1F5F9] px-3 py-2 font-semibold text-[#0F172A] hover:bg-[#E2E8F0]">{bm.room.host === myId ? '방 닫기' : '나가기'}</button>
              </>} />
          )}

          {!pcMenu && bm.offers.length > 0 && !bmBusy && !fortBusy && !race && !duel && !garageOpen && (
            <div className={`absolute left-1/2 z-[55] flex -translate-x-1/2 flex-col gap-1.5 ${scene === 'plaza' ? (raceOffers.length || fort.offers.length ? 'bottom-36' : 'bottom-11') : 'top-24'}`}>
              {bm.offers.slice(0, 2).map(o => (
                <div key={o.bid} className="flex items-center gap-3 rounded-2xl bg-[#0F172A] py-2 pl-2.5 pr-2 text-white shadow-[0_18px_40px_-12px_rgba(15,23,42,0.6)] ring-1 ring-white/10" style={{ animation: 'pg-toast 220ms ease-out' }}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#16A34A] text-[18px]">🏸</span>
                  <div className="leading-tight">
                    <p className="text-[12.5px] font-bold">{displayName(memberMap.get(o.host))}님이 배드민턴 {o.size === 1 ? '1:1' : '2:2'} 모집 중</p>
                    <p className="text-[11px] text-white/65">{o.count}/{bmSeatsOf(o.size)}명 · 📺 중계 시점 · 빈자리는 CPU</p>
                  </div>
                  <button type="button" disabled={o.count >= bmSeatsOf(o.size)} onMouseDown={e => e.preventDefault()} onClick={() => { setLobbyOpen(false); bm.join(o) }}
                    className="rounded-xl bg-[#FACC15] px-4 py-2 text-[12.5px] font-extrabold text-[#0F172A] transition-colors hover:bg-[#FDE047] disabled:opacity-40">{o.count >= bmSeatsOf(o.size) ? '꽉 참' : '참가하기'}</button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => bm.dismissOffer(o.bid)}
                    className="rounded-lg px-2 py-1 text-[11px] font-semibold text-white/55 transition-colors hover:text-white">다음에</button>
                </div>
              ))}
            </div>
          )}

          {!pcMenu && fort.offers.length > 0 && !fortBusy && !bmBusy && !race && !duel && !garageOpen && (
            <div className={`absolute left-1/2 z-[55] flex -translate-x-1/2 flex-col gap-1.5 ${scene === 'plaza' ? (raceOffers.length ? 'bottom-24' : 'bottom-11') : 'top-24'}`}>
              {fort.offers.slice(0, 2).map(o => (
                <div key={o.fid} className="flex items-center gap-3 rounded-2xl bg-[#0F172A] py-2 pl-2.5 pr-2 text-white shadow-[0_18px_40px_-12px_rgba(15,23,42,0.6)] ring-1 ring-white/10" style={{ animation: 'pg-toast 220ms ease-out' }}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EA580C] text-[18px]">💥</span>
                  <div className="leading-tight">
                    <p className="text-[12.5px] font-bold">{displayName(memberMap.get(o.host))}님이 포격전 {MODE_LABEL[o.mode] ?? o.mode} 모집 중</p>
                    <p className="text-[11px] text-white/65">{o.count}/{seatsOf(o.mode)}명 · {o.theme === 'random' ? '🎲 랜덤 컨셉' : `${THEMES[o.theme].emoji} ${THEMES[o.theme].name}`} · 빈자리는 CPU</p>
                  </div>
                  <button type="button" disabled={o.count >= seatsOf(o.mode)} onMouseDown={e => e.preventDefault()} onClick={() => { setLobbyOpen(false); fort.join(o) }}
                    className="rounded-xl bg-[#FACC15] px-4 py-2 text-[12.5px] font-extrabold text-[#0F172A] transition-colors hover:bg-[#FDE047] disabled:opacity-40">{o.count >= seatsOf(o.mode) ? '꽉 참' : '참가하기'}</button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => fort.dismissOffer(o.fid)}
                    className="rounded-lg px-2 py-1 text-[11px] font-semibold text-white/55 transition-colors hover:text-white">다음에</button>
                </div>
              ))}
            </div>
          )}


          {/* 누가 레이스를 열면 어느 화면에 있든(광장·퇴근길) 위에 참가 카드가 뜬다 — 문까지 걸어가지 않아도 바로 참가(2026-11-05) */}
          {!pcMenu && raceOffers.length > 0 && !race && !duel && !bmBusy && !garageOpen && (
            <div className={`absolute left-1/2 z-[55] flex -translate-x-1/2 flex-col gap-1.5 ${scene === 'plaza' ? 'bottom-11' : 'top-12'}`}>
              {raceOffers.map(o => {
                const left = Math.max(0, Math.ceil((o.startAt - COUNTDOWN_MS - clock) / 1000))
                if (left <= 0) return null
                return (
                  <div key={o.rid} className="flex items-center gap-3 rounded-2xl bg-[#0F172A] py-2 pl-2.5 pr-2 text-white shadow-[0_18px_40px_-12px_rgba(15,23,42,0.6)] ring-1 ring-white/10" style={{ animation: 'pg-toast 220ms ease-out' }}>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#DC2626] text-[18px]" style={{ animation: 'pg-bob 700ms ease-in-out infinite' }}>🏎️</span>
                    <div className="leading-tight">
                      <p className="text-[12.5px] font-bold">{displayName(memberMap.get(o.host))}님이 퇴근 레이싱 모집 중</p>
                      <p className="text-[11px] text-white/65">{left}초 안에 참가하면 같이 달려요</p>
                    </div>
                    <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => startRace({ rid: o.rid, seed: o.seed, startAt: o.startAt, hostId: o.host, solo: false })}
                      className="rounded-xl bg-[#FACC15] px-4 py-2 text-[12.5px] font-extrabold text-[#0F172A] transition-colors hover:bg-[#FDE047]">참가하기</button>
                    <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => setRaceOffers(list => list.filter(x => x.rid !== o.rid))}
                      className="rounded-lg px-2 py-1 text-[11px] font-semibold text-white/55 transition-colors hover:text-white">다음에</button>
                  </div>
                )
              })}
            </div>
          )}

          {garageOpen && !race && !duel && myId && (
            <RaceGarage name={lookOf(myId).name} color={lookOf(myId).palette.bg} row={garage.mine} missing={garage.missing}
              gifts={garage.gifts} nowMs={clock} isAdmin={isRaceAdmin}
              members={members.map(m => ({ id: m.id, name: displayName(m) || '?' }))} nameOf={nickOf}
              gift={async (to, part, team, days, message) => {
                const err = await garage.gift(to, part, team, days, message)
                if (!err) send('raceGift', { to })
                return err
              }}
              lookOfMember={id => ({ car: carOf(garage.rows.get(id), garage.gifts, clock), color: lookOf(id).palette.bg })}
              buy={garage.buy} set={garage.set} onClose={() => setGarageOpen(false)}
              buyInterior={garage.buyInterior} drawInterior={garage.drawInterior} setInterior={garage.setInterior}
              giftInterior={async (to, key) => {
                const err = await garage.giftInterior(to, key)
                if (!err) send('raceGift', { to })
                return err
              }}
              tickets={garage.tickets} redeemTicket={garage.redeemTicket}
              giveTicket={async (to, kind, message) => {
                const err = await garage.giveTicket(to, kind, message)
                if (!err) send('raceGift', { to })
                return err
              }} />
          )}

          {raceMenu && !race && !duel && !garageOpen && myId && (
            <PgModal icon="🏎" iconBg="#FEE2E2" title="퇴근 레이싱" onClose={() => setRaceMenu(false)}
              left={<>
                <p className="text-[11.5px] leading-relaxed text-[#64748B]">카트는 자동으로 달려요 · ←→ 차선 · Space 아이템<br />매번 다른 코스(40종 + 🎁 가끔 히든 코스) · 장애물 피하기 · 💥 차끼리 부딪히면 튕김(뒤에서 받으면 내가 느려짐, 🚀 중엔 박힌 쪽이 빙글) · ⏩ 발판 = 가속 · ❓ 상자 = 🚀 부스터 / 🍌 바나나 / 📎 클립 3연발 / 📧 메일(앞사람 멈춤) / 🛡️ 결재 도장(한 번 막기) / 📢 전체 공지(1등 멈춤, 뒤쪽만) — 먼저 먹으면 없어져요</p>
              </>}
              right={<>
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => openRace(false)}
                  className="rounded-xl bg-[#0F172A] px-3 py-2 text-left font-semibold text-white transition-colors hover:bg-[#1E293B]">🏁 다같이 레이스 열기 <span className="font-normal text-white/60">· {LOBBY_MS / 1000}초 모집</span></button>
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => openRace(true)}
                  className="rounded-xl bg-[#F1F5F9] px-3 py-2 text-left font-semibold text-[#0F172A] transition-colors hover:bg-[#E2E8F0]">🤖 CPU랑 바로 달리기</button>
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { setGarageOpen(true); setRaceMenu(false) }}
                  className="rounded-xl bg-[#FEF3C7] px-3 py-2 text-left font-semibold text-[#0F172A] transition-colors hover:bg-[#FDE68A]">🚗 내 차고 · 🪙 {garage.mine?.coins ?? 0}{garage.mine?.team ? '' : ' (선호 구단 고르기)'}</button>
                <p className="px-1 pt-0.5 text-[10.5px] text-[#94A3B8]">지금 운동장 연 팀원 {Math.max(0, online.size - 1)}명 — 4명보다 적으면 CPU가 채워요</p>
              </>} />
          )}

          {invites.length > 0 && !duel && !bmBusy && (
            <div className="absolute left-1/2 top-12 z-50 flex -translate-x-1/2 flex-col gap-1">
              {invites.map(inv => (
                <div key={inv.id} className="flex items-center gap-3 rounded-2xl bg-[#0F172A] py-2 pl-2.5 pr-2 text-[12px] text-white shadow-[0_18px_40px_-12px_rgba(15,23,42,0.6)] ring-1 ring-white/10" style={{ animation: 'pg-toast 220ms ease-out' }}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-[17px]">⚔</span>
                  <span className="font-bold">{displayName(memberMap.get(inv.from))}님이 {DUEL_GAMES[inv.game].emoji} {DUEL_GAMES[inv.game].name} 대결 신청</span>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => answer(inv, true)} className="rounded-xl bg-[#FACC15] px-3.5 py-1.5 text-[12px] font-extrabold text-[#0F172A] hover:bg-[#FDE047]">수락</button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => answer(inv, false)} className="rounded-lg px-2 py-1 text-[11px] font-semibold text-white/55 hover:text-white">거절</button>
                </div>
              ))}
            </div>
          )}

          {lobbyOpen && !duel && !bmBusy && !fortBusy && myId && (fortTab ? (
            <PgModal icon="💥" iconBg="#FFEDD5" title="결재 포격전" onClose={() => setLobbyOpen(false)} width={1000} rightWidth={290}
              left={<>
                  <div className="flex gap-1 rounded-xl bg-[#F1F5F9] p-1">
                    {(['random', ...THEME_ORDER] as ThemePick[]).map(t => (
                      <button key={t} type="button" onMouseDown={e => e.preventDefault()} onClick={() => { setFortTheme(t); if (t !== 'random') setSkinView(t) }}
                        className={`flex-1 rounded-lg py-1 text-[10.5px] font-bold ${fortTheme === t ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'}`}>{t === 'random' ? '🎲 랜덤' : `${THEMES[t].emoji} ${THEMES[t].name}`}</button>
                    ))}
                  </div>
                  <p className="rounded-lg bg-[#FFF7ED] px-2 py-1.5 text-[10.5px] leading-relaxed text-[#7C2D12]">🎒 무기 = 기본탄(무제한) + <b>10종 중 랜덤 4개</b>(판마다 사람마다 다름) + <b>내 필살기 1번</b><br />
                    <span className="text-[#9A3412]/80">{POOL.map(w => `${THEMES[skinView].weapons[w].emoji} ${WEAPONS[w].tag}`).join(' · ')}</span></p>
                  <p className="flex items-center gap-1 text-[11px] font-bold text-[#0F172A]">🔥 고유 필살기 <span className="font-normal text-[#64748B]">· {SPECIAL_ORDER.length}종이 한 사람에 하나씩 · 한 판에 1번</span></p>
                  {!fortProfile.mySpecial && (
                    <button type="button" disabled={drawing || fortProfile.specialMissing || fortProfile.specialsLeft === 0} onMouseDown={e => e.preventDefault()}
                      onClick={() => {
                        setDrawing(true)
                        void fortProfile.drawSpecial().then(({ special, error }) => {
                          setDrawing(false)
                          if (error || !special) { toast(error ?? '상자를 열지 못했어요'); return }
                          const lk = THEMES[skinView].weapons[special]
                          toast(`🎉 필살기 ${lk.emoji} ${lk.name} 획득! 이제 나만 쓸 수 있어요`)
                          const text = `🎁 ${nickOf(myId)}님이 필살기 ${lk.emoji} ${lk.name}을(를) 손에 넣었어요`
                          addNews(text)
                          send('fort', { type: 'news', text })
                        })
                      }}
                      className="rounded-xl bg-gradient-to-r from-[#F97316] to-[#FACC15] px-3 py-2 text-left text-[12px] font-extrabold text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
                      style={drawing ? { animation: 'pg-bob 300ms ease-in-out infinite' } : undefined}>
                      🎁 필살기 상자 열기 <span className="font-semibold text-white/85">· 남은 {fortProfile.specialsLeft}개 중 랜덤 1개가 영구히 내 것</span>
                    </button>
                  )}
                  {fortProfile.specialMissing && <p className="text-[10px] text-[#C2410C]">⚠ 필살기 표(add_fort_unique_special.sql)가 아직 없어 상자를 열 수 없어요</p>}
                  <div className="grid grid-cols-3 gap-1">
                    {SPECIAL_ORDER.map(k => {
                      const owner = fortProfile.specials.get(k) ?? null
                      const mineK = owner === myId
                      const lk = THEMES[skinView].weapons[k]
                      return (
                        <div key={k} title={WEAPONS[k].help}
                          className={`flex items-start gap-1.5 rounded-lg border px-1.5 py-1 ${mineK ? 'border-[#F97316] bg-[#FFF7ED]' : owner ? 'border-[#E2E8F0] bg-[#F8FAFC]' : 'border-dashed border-[#E2E8F0] bg-white'}`}>
                          <span className="text-[16px] leading-none">{lk.emoji}</span>
                          <span className="flex min-w-0 flex-col leading-tight">
                            <span className="truncate text-[10.5px] font-bold text-[#0F172A]">{lk.name}</span>
                            <span className="truncate text-[9.5px] font-semibold text-[#EA580C]">{WEAPONS[k].tag.replace('필살 · ', '')}</span>
                            <span className="line-clamp-2 text-[9.5px] text-[#64748B]">{WEAPONS[k].help}</span>
                            <span className={`text-[9.5px] font-bold ${mineK ? 'text-[#EA580C]' : owner ? 'text-[#334155]' : 'text-[#94A3B8]'}`}>{mineK ? '👑 내 필살기' : owner ? `주인: ${displayName(memberMap.get(owner)) || '?'}` : '주인 없음'}</span>
                          </span>
                        </div>
                      )
                    })}
                  </div>
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[#0F172A]">🏗 내 요새
                    {THEME_ORDER.map(t => (
                      <button key={t} type="button" onMouseDown={e => e.preventDefault()} onClick={() => setSkinView(t)} title={`${THEMES[t].name}에서는 이렇게 보여요`}
                        className={`rounded px-1 text-[11px] ${skinView === t ? 'bg-[#E2E8F0]' : 'opacity-50'}`}>{THEMES[t].emoji}</button>
                    ))}
                    <span className="font-normal text-[#64748B]">{fortProfile.mine ? `· ${fortProfile.mine.wins}승 ${fortProfile.mine.losses}패 (${fortProfile.mine.games}판)` : '· 전적 없음'}</span></p>
                  <div className="grid grid-cols-6 gap-1">
                    {SKIN_ORDER.map(k => {
                      const open = skinUnlocked(k, fortProfile.mine)
                      const on = fortProfile.mySkin === k
                      return (
                        <button key={k} type="button" disabled={!open} onMouseDown={e => e.preventDefault()}
                          onClick={() => { void fortProfile.setSkin(k).then(err => { if (err) toast(err) }) }}
                          className={`flex flex-col items-center rounded-lg border px-1 py-1 text-[10px] font-semibold ${on ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E3A8A]' : open ? 'border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC]' : 'border-dashed border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8]'}`}>
                          <svg width="44" height="30" viewBox="-22 -28 44 30" aria-hidden><Fortress theme={skinView} skin={k} team="A" x={0} y={0} facing={1} dead={!open} /></svg>
                          <span>{THEMES[skinView].skins[k]}</span>
                          {!open && <span className="text-[9.5px]">🔒 {skinNeedText(k)}</span>}
                        </button>
                      )
                    })}
                  </div>
              </>}
              right={<>
                  <p className="text-[10.5px] leading-relaxed text-[#64748B]">차례대로 요새 위에서 🏹 활로 쏘는 포격전 · ←→ 이동 · ↑↓ 각도 · Space 꾹 → 떼면 발사 · 🌬 바람 조심 · 체력 0이 되거나 화면 밖으로 밀리거나 바닥까지 파이면 탈락</p>
                  <div className="flex gap-1 rounded-xl bg-[#F1F5F9] p-1">
                    {(['1v1', '2v2', '3v3'] as FortMode[]).map(m => (
                      <button key={m} type="button" onMouseDown={e => e.preventDefault()} onClick={() => setFortMode(m)}
                        className={`flex-1 rounded-lg py-1 text-[11.5px] font-bold ${fortMode === m ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'}`}>{m === '1v1' ? '1:1' : `${MODE_LABEL[m]} 팀전`}</button>
                    ))}
                  </div>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { fort.openRoom(fortMode, false, fortTheme); setLobbyOpen(false) }}
                    className="rounded-xl bg-[#0F172A] px-3 py-2 text-left font-semibold text-white transition-colors hover:bg-[#1E293B]">👥 방 열기 <span className="font-normal text-white/60">· 팀원 모집, 빈자리는 CPU</span></button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { fort.openRoom(fortMode, true, fortTheme); setLobbyOpen(false) }}
                    className="rounded-xl bg-[#F1F5F9] px-3 py-2 text-left font-semibold text-[#0F172A] transition-colors hover:bg-[#E2E8F0]">🤖 CPU랑 바로 {fortMode === '2v2' ? '(나+CPU vs CPU 2)' : fortMode === '3v3' ? '(나+CPU 2 vs CPU 3)' : ''}</button>
                  {fortProfile.missing && <p className="text-[10px] text-[#C2410C]">⚠ 전적 테이블(add_fort.sql)이 아직 없어 꾸미기는 이 브라우저에만 기억되고 전적은 쌓이지 않아요</p>}
                  <p className="text-[10px] text-[#94A3B8]">전적은 사람 2명 이상 판만 기록 · 지금 운동장 연 팀원 {Math.max(0, online.size - 1)}명</p>
              </>} />
          ) : (
            <PgModal icon="🏸" iconBg="#DBEAFE" title="배드민턴" onClose={() => setLobbyOpen(false)}
              left={<>
                <>
                  <p className="mb-2 text-[10.5px] leading-relaxed text-[#64748B]">📺 중계 시점 · {BM_HELP}</p>
                  <div className="mb-2 flex gap-1 rounded-xl bg-[#F1F5F9] p-1">
                    {([1, 2] as const).map(n => (
                      <button key={n} type="button" onMouseDown={e => e.preventDefault()} onClick={() => setBmSize(n)}
                        className={`flex-1 rounded-lg py-1 text-[11.5px] font-bold ${bmSize === n ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'}`}>{n === 1 ? '1:1' : '2:2 복식'}</button>
                    ))}
                  </div>
                </>
              </>}
              right={<>
                <div className="flex flex-col gap-1.5">
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { bm.openRoom(bmSize, false); setLobbyOpen(false) }}
                    className="rounded-xl bg-[#0F172A] px-3 py-2 text-left font-semibold text-white transition-colors hover:bg-[#1E293B]">👥 방 열기 <span className="font-normal text-white/60">· 팀원 모집, 빈자리는 CPU</span></button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { bm.openRoom(bmSize, true); setLobbyOpen(false) }}
                    className="rounded-xl bg-[#F1F5F9] px-3 py-2 text-left font-semibold text-[#0F172A] transition-colors hover:bg-[#E2E8F0]">🤖 CPU랑 바로{bmSize === 2 ? ' (나+CPU vs CPU 2)' : ''}</button>
                  <p className="text-[10px] text-[#94A3B8]">지금 운동장 연 팀원 {Math.max(0, online.size - 1)}명</p>
                </div>
              </>} />
          ))}
    </>
  )

  // ── 퇴근길 게임 화면(야구식, 2026-11-22) — 폰은 늘, PC는 풀화면일 때. 운동장 창 대신 GameArena로 ──
  if (scene === 'commute' && arenaOpt && myId) {
    const lay = arenaOpt.layout
    const fireKey = (type: 'keydown' | 'keyup', key: string) => window.dispatchEvent(new KeyboardEvent(type, { key, code: key === ' ' ? 'Space' : key, bubbles: true, cancelable: true }))
    // 휴대폰: 좌우 걷기 조이스틱(2026-11-22 십자 버튼 대신)
    const WALK = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' } as const
    const walkStick = (size: number) => <Joystick size={size} mode="h" onDir={(d, v) => fireKey(v ? 'keydown' : 'keyup', WALK[d])} />
    const actBtn = (size: number) => (
      <HoldButton tone="red" ariaLabel="Space" onHold={v => fireKey(v ? 'keydown' : 'keyup', ' ')}
        className="rounded-full border-[3px] font-black shadow-[0_6px_18px_rgba(0,0,0,0.35)]" style={{ width: size, height: size, borderColor: 'rgba(255,255,255,0.85)', fontSize: Math.round(size * 0.3) }}>A</HoldButton>
    )
    const chance = UNLIMITED ? '∞' : Array.from({ length: myFallLimit }, (_, k) => (k < myFallsLeft ? '●' : '○')).join('')
    const status = (
      <>
        <Pill tone="hot" title="오늘 굴러떨어질 수 있는 남은 횟수">기회 {chance}</Pill>
        <Pill>🌙 야근 {nightCount} · ☀️ 칼퇴 {offCount}</Pill>
        <Pill tone="blue">● {online.size}명 접속</Pill>
      </>
    )
    const hintLine = <span className="min-w-0 flex-1 truncate text-[13px] font-semibold" style={{ color: hint ? '#FDE68A' : AR.muted }}>{hint ?? `${MODES[mode].place} — ${MODES[mode].help}`}</span>
    const msgInput = (
      <input value={draftMsg} onChange={e => setDraftMsg(e.target.value.slice(0, MESSAGE_MAX))}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveMessage(); (e.target as HTMLInputElement).blur() } }}
        onBlur={saveMessage} placeholder="오늘의 한 마디 (Enter로 남기기, 내일 사라짐)"
        className="h-10 min-w-0 flex-1 rounded-xl border px-3.5 text-[13px] outline-none placeholder:text-[#7D8BA0] focus:border-[#4C8DFF]"
        style={{ background: AR.tile, borderColor: AR.line, color: AR.text }} />
    )
    const deck = lay === 'wide' ? (
      <div className="flex flex-col gap-2 rounded-2xl px-4 py-3" style={{ background: AR.card }}>
        <div className="flex items-center gap-3">{hintLine}<span className="shrink-0 text-[12.5px]" style={{ color: AR.muted }}>←→ 걷기 · Space 점프·휘두르기·붙잡기</span></div>
        <div className="flex items-center gap-2">{msgInput}</div>
      </div>
    ) : lay === 'landscape' ? (
      // 판이 3.4:1로 길어 양옆 대신 아래 한 줄
      <div className="flex items-center gap-3">
        {walkStick(96)}
        {hintLine}
        {actBtn(64)}
      </div>
    ) : (
      <div className="flex flex-1 flex-col gap-2.5">
        {hint && <div className="flex items-center">{hintLine}</div>}
        <p className="text-[12.5px] leading-relaxed" style={{ color: AR.muted }}>{MODES[mode].place} — {MODES[mode].help}</p>
        <div className="flex items-center gap-2">{msgInput}</div>
        <div className="mt-auto flex items-end justify-between gap-3 pt-1">
          <div className="mb-2 ml-3">{walkStick(128)}</div>
          {actBtn(108)}
        </div>
      </div>
    )
    return (
      <>{gameLayer}
        <style>{KEYFRAMES + STAGE_KEYFRAMES}</style>
        <GameArena layout={lay} z={290} title={`${MODES[mode].emoji} 퇴근길 · ${MODES[mode].name}`} sub={MODES[mode].place}
          backLabel="광장" onBack={() => { miniExit() }} onClose={onClose} onWindow={arenaOpt.onWindow}
          world={{ w: W, h: H }} scene={<div className="absolute inset-0 overflow-hidden">{boardContent}</div>}
          status={status} portraitFit deck={deck}
          // 폰 가로 야구식: 판을 화면 높이에 꽉 채우고 카메라가 나를 따라감, 버튼은 반투명으로 위에
          focusX={meSpot?.x}
          overlay={lay === 'landscape' ? (
            <>
              <div className="pointer-events-auto absolute" style={{ left: 18, bottom: 14 }}>{walkStick(116)}</div>
              <div className="pointer-events-none absolute inset-x-[150px] bottom-1 flex justify-center">
                <span className="max-w-full truncate rounded-full px-3 py-1 text-[12.5px] font-semibold" style={{ background: AR.glass, color: hint ? '#FDE68A' : AR.sub }}>{hint ?? `${MODES[mode].place} — ${MODES[mode].help}`}</span>
              </div>
              <div className="pointer-events-auto absolute bottom-0 right-0">{actBtn(76)}</div>
            </>
          ) : undefined} />
      </>
    )
  }

  // ── 광장 게임 화면(야구식) — 폰은 늘, PC는 풀화면일 때. 야구장을 열면 야구 화면이 위로 오게 이 화면은 내린다 ──
  if (scene === 'plaza' && arenaOpt && !baseballOpen) {
    const lay = arenaOpt.layout
    const fireKey = (type: 'keydown' | 'keyup', key: string) => window.dispatchEvent(new KeyboardEvent(type, { key, code: key === ' ' ? 'Space' : key, bubbles: true, cancelable: true }))
    const DIR = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' } as const
    const onDir = (d: 'up' | 'down' | 'left' | 'right', v: boolean) => fireKey(v ? 'keydown' : 'keyup', DIR[d])
    const enterBtn = (size: number) => (
      <HoldButton tone="blue" ariaLabel="들어가기(Space)" onHold={v => fireKey(v ? 'keydown' : 'keyup', ' ')}
        className="flex-col rounded-full border-[3px] leading-tight shadow-[0_6px_18px_rgba(0,0,0,0.35)]" style={{ width: size, height: size, borderColor: 'rgba(255,255,255,0.85)', fontSize: Math.round(size * 0.17) }}>
        <span style={{ fontSize: Math.round(size * 0.3) }}>🚪</span>들어가기
      </HoldButton>
    )
    const newsLine = <span className="min-w-0 flex-1 truncate text-[13px] font-semibold" style={{ color: news.length ? '#FDE68A' : AR.muted }}>{news.length ? `📣 ${news[news.length - 1]}` : '문 앞에 서서 들어가기(Space)로 각 게임에'}</span>
    const msgInput = (
      <input value={draftMsg} onChange={e => setDraftMsg(e.target.value.slice(0, MESSAGE_MAX))} disabled={!myId}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveMessage(); (e.target as HTMLInputElement).blur() } }}
        onBlur={saveMessage} placeholder="오늘의 한 마디 (Enter로 남기기, 내일 사라짐)"
        className="h-10 min-w-0 flex-1 rounded-xl border px-3.5 text-[13px] outline-none placeholder:text-[#7D8BA0] focus:border-[#4C8DFF]"
        style={{ background: AR.tile, borderColor: AR.line, color: AR.text }} />
    )
    const status = (
      <>
        <Pill tone="blue">● {online.size}명 접속</Pill>
        <Pill>오늘의 퇴근길 {MODES[mode].emoji} {MODES[mode].name}</Pill>
        {!loaded && <Pill>불러오는 중…</Pill>}
      </>
    )
    const deck = lay === 'wide' ? (
      <div className="flex flex-col gap-2 rounded-2xl px-4 py-3" style={{ background: AR.card }}>
        <div className="flex items-center gap-3">{newsLine}<span className="shrink-0 text-[12.5px]" style={{ color: AR.muted }}>방향키 걷기 · 문 앞에서 Space = 들어가기</span></div>
        <div className="flex items-center gap-2">{msgInput}</div>
      </div>
    ) : lay === 'landscape' ? (
      <div className="flex items-center gap-2">
        <Joystick size={96} mode="eight" onDir={onDir} />
        {newsLine}
        {enterBtn(62)}
      </div>
    ) : (
      <div className="flex flex-1 flex-col gap-2.5">
        <div className="flex items-center">{newsLine}</div>
        <div className="flex items-center gap-2">{msgInput}</div>
        <div className="mt-auto flex items-end justify-between gap-3 pt-1">
          <div className="mb-2 ml-3"><DPad size={62} onDir={onDir} /></div>
          {enterBtn(108)}
        </div>
      </div>
    )
    // 휴대폰: 걷지 않고 고르기 — ◀▶ 옆 건물, ▲▼ 앞뒤 줄(4채씩), 들어가기 / 건물 탭 = 바로 들어가기
    if (isTouchDev) {
      const idx = Math.max(0, PLAZA_SPOTS.findIndex(sp => sp.key === pickSpot))
      const cur = PLAZA_SPOTS[idx]
      const move = (d: 'up' | 'down' | 'left' | 'right') => {
        const n = PLAZA_SPOTS.length
        const k = d === 'left' ? (idx + n - 1) % n : d === 'right' ? (idx + 1) % n : (idx + 4) % n
        setPickSpot(PLAZA_SPOTS[k].key)
      }
      // 조이스틱 한 번 밀 때마다 한 칸(◀▶ 옆 건물, ▲▼ 앞뒤 줄) — 2026-11-22 십자 버튼 대신
      const pickStick = (size: number) => <Joystick size={size} mode="four" onDir={(d, v) => { if (v) move(d) }} />
      const goBtn = (size: number) => (
        <HoldButton tone="blue" ariaLabel={`${cur.name} 들어가기`} onHold={v => { if (v) enterSpot(cur.key) }}
          className="flex-col rounded-full border-[3px] leading-tight shadow-[0_6px_18px_rgba(0,0,0,0.35)]" style={{ width: size, height: size, borderColor: 'rgba(255,255,255,0.85)', fontSize: Math.round(size * 0.16) }}>
          <span style={{ fontSize: Math.round(size * 0.3) }}>{cur.emoji}</span>들어가기
        </HoldButton>
      )
      const subOf = (k: PlazaSpotKey) => ({
        commute: `오늘: ${MODES[mode].emoji} ${MODES[mode].name}`, race: '다같이 · CPU랑', garage: '내 차 꾸미기', duel: '🏸 배드민턴',
        fort: '1:1 · 2:2 · 3:3 · CPU', bomb: '1:1 · 2:2 · 내 캐릭터로', soccer: sc.sub, baseball: '개인전 · 대결 · 토너먼트', brawl: bw.sub,
      } as Record<PlazaSpotKey, string>)[k]
      const curLine = <span className="min-w-0 flex-1 truncate text-[14px] font-bold"><span className="text-[#FDE68A]">{cur.emoji} {cur.name}</span> <span className="text-[12.5px] font-semibold" style={{ color: AR.muted }}>{subOf(cur.key)}</span></span>
      const pickDeck = lay === 'landscape' ? (
        <div className="flex items-center gap-2">
          {pickStick(96)}
          {curLine}
          {goBtn(62)}
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-2.5">
          <p className="text-[12.5px]" style={{ color: AR.muted }}>건물을 바로 누르거나, 화살표로 고르고 들어가기</p>
          {/* 8채 바로가기 — 한 번에 고르기 */}
          <div className="grid grid-cols-4 gap-1.5">
            {PLAZA_SPOTS.map(sp => (
              <button key={sp.key} type="button" onMouseDown={e => e.preventDefault()} onClick={() => setPickSpot(sp.key)}
                className="flex h-[52px] flex-col items-center justify-center rounded-xl border text-[11.5px] font-bold leading-tight"
                style={sp.key === pickSpot ? { background: AR.blue, borderColor: AR.blue, color: '#fff' } : { background: AR.tile, borderColor: AR.line, color: AR.text }}>
                <span className="text-[18px] leading-none">{sp.emoji}</span>{sp.name}
              </button>
            ))}
          </div>
          <div className="flex items-center">{curLine}</div>
          <div className="mt-auto flex items-end justify-between gap-3 pt-1">
            <div className="mb-2 ml-3">{pickStick(124)}</div>
            {goBtn(104)}
          </div>
        </div>
      )
      return (
        <>{gameLayer}
          <style>{KEYFRAMES + STAGE_KEYFRAMES}</style>
          <GameArena layout={lay} z={290} title="🎮 오늘의 운동장" sub="건물을 눌러 들어가기"
            backLabel="닫기" onBack={onClose} onClose={onClose} onWindow={arenaOpt.onWindow}
            world={{ w: W, h: PLAZA_H }} scene={<div className="absolute inset-0 overflow-hidden">{boardContent}</div>}
            status={status} portraitFit deck={pickDeck} />
        </>
      )
    }
    return (
      <>{gameLayer}
        <style>{KEYFRAMES + STAGE_KEYFRAMES}</style>
        <GameArena layout={lay} z={290} title="🎮 오늘의 운동장" sub={pcMenu ? '광장 — 방향키로 고르고 Enter' : '광장 — 문 앞에서 들어가기'}
          backLabel="닫기" onBack={onClose} onClose={onClose} onWindow={arenaOpt.onWindow}
          world={{ w: W, h: boardH }} scene={<div className="absolute inset-0 overflow-hidden">{boardContent}</div>}
          status={status} portraitFit deck={deck} />
      </>
    )
  }

  return (
    <>{gameLayer}
    {/* 휴대폰·태블릿이면 화면 아래 ◀ ▶ A 버튼(키보드 대신) */}
    <TouchPad />
    {/* 바깥 = 화면 위치(축소 안 함), 안쪽 = 축소(zoom). zoom을 바깥에 걸면 left/top까지 같이 줄어 위치 계산이 어긋난다 */}
    <div className={full ? 'fixed inset-0 z-[60] flex flex-col bg-[#E9EEF5]' : 'fixed z-[60]'}
      // 자기 레이어로 띄운다(배경 흐림 없음) — 게임 화면이 매 프레임 바뀔 때 아래 페이지(흐림 필터 등)까지 다시 칠하지 않게(야구 위젯과 같은 처리, 2026-10-24)
      style={full
        ? { height: '100dvh', padding: 'env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)', willChange: 'transform' }
        : { left: wpos.x, top: shownY, willChange: 'transform' }}>
    <div ref={widgetRef} className={full ? 'flex min-h-0 flex-1 select-none flex-col' : 'select-none rounded-[22px] border border-[#E2E8F0] bg-white shadow-[0_24px_60px_-18px_rgba(15,23,42,0.45)]'}
      style={full ? undefined : { width: WIDGET_W, zoom }}>
      <style>{KEYFRAMES + STAGE_KEYFRAMES}</style>
      <div className={`flex items-center justify-between gap-3 ${full ? 'shrink-0 bg-white px-3 py-1.5 shadow-[0_1px_0_#E2E8F0]' : 'cursor-move touch-none px-4 pb-2 pt-3'}`}
        {...(full ? {} : { onPointerDown: onDragStart, onPointerMove: onDragMove, onPointerUp: onDragEnd, onPointerCancel: onDragEnd })}>
        <div className={`flex min-w-0 items-center gap-2.5 ${full ? 'overflow-hidden' : ''}`}>
          <span className={`h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#4C7FE0] text-white shadow-[0_4px_10px_-3px_rgba(76,127,224,0.7)] ${full ? 'hidden sm:flex' : 'flex'}`}>
            <GamepadIcon size={17} className="text-white" />
          </span>
          <div className="min-w-0 leading-tight">
            <p className="whitespace-nowrap text-[14px] font-extrabold tracking-tight text-[#0F172A]">오늘의 운동장</p>
            <p className={`truncate text-[11px] text-[#64748B] ${full ? 'hidden sm:block' : ''}`}>{scene === 'plaza' ? (pcMenu ? '광장 — 방향키로 고르고 Enter' : '광장 — 문 앞에서 Space로 들어가요') : `퇴근길 · ${MODES[mode].place} · ${MODES[mode].emoji} ${MODES[mode].name}`}</p>
          </div>
          <span className={`ml-1 shrink-0 items-center gap-1.5 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#047857] ${full ? 'hidden md:inline-flex' : 'inline-flex'}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />{online.size}명 접속 중
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
          {scene === 'commute' && (
            <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { miniExit() }}
              className="rounded-xl bg-[#EEF3FD] px-3 py-1.5 text-[11.5px] font-bold text-[#2C5BB8] transition-colors hover:bg-[#E0E9FB]">← 광장으로</button>
          )}
          {UNLIMITED && scene === 'commute' && (
            <select value={mode} title="로컬 테스트용 — 내 화면에서만 방식을 바꿔 봐요"
              onChange={e => { setModeOverride(e.target.value as Mode); e.currentTarget.blur() }}
              className="rounded-md border border-[#E5E8EB] bg-white px-1.5 py-0.5 text-[11px] text-[#3A4249]">
              {MODE_ORDER.map(m => <option key={m} value={m}>🧪 {MODES[m].emoji} {MODES[m].name}</option>)}
            </select>
          )}
          {scene === 'commute' && <span className="rounded-full bg-[#F1F5F9] px-2.5 py-1 text-[11px] font-semibold text-[#475569]" title="오늘 굴러떨어질 수 있는 남은 횟수">
            기회 {UNLIMITED ? '∞ (테스트)' : Array.from({ length: myFallLimit }, (_, i) => (i < myFallsLeft ? '●' : '○')).join('')}
          </span>}
          {inGame && !isTouchDev && (
            <button type="button" onMouseDown={e => e.preventDefault()} onClick={togglePcFull} title={full ? '작은 창으로' : '화면 가득'}
              className="rounded-xl px-2.5 py-1.5 text-[11.5px] font-semibold text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]">{full ? '⤡ 작게' : '⤢ 크게'}</button>
          )}
          <button type="button" onMouseDown={e => e.preventDefault()} onClick={onClose} aria-label="닫기"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[14px] text-[#94A3B8] transition-colors hover:bg-[#F1F5F9] hover:text-[#334155]">✕</button>
        </div>
      </div>

      <div className={full ? 'flex min-h-0 flex-1 flex-col px-2 pb-2 pt-2' : 'px-3 pb-3'}>
        {/* 풀화면: 남은 자리(stage)를 재서 판(W×boardH)을 그 안에 꽉 차게 키운다. 휴대폰은 위에 붙여 아래 십자·A 버튼과 덜 겹치게 */}
        <div ref={stageRef} className={full ? `flex min-h-0 flex-1 justify-center ${isTouchDev ? 'items-start' : 'items-center'}` : 'contents'}>
        <div style={full ? { zoom: fullZoom } : undefined}>
        <div className="relative overflow-hidden rounded-2xl ring-1 ring-black/10" style={{ width: W, height: boardH }}>
          {boardContent}
        </div>
        </div>
        </div>

        <div className={`flex items-center gap-2 ${full ? "mt-2 shrink-0 overflow-hidden" : "mt-2.5"}`}>
          <input
            value={draftMsg}
            onChange={e => setDraftMsg(e.target.value.slice(0, MESSAGE_MAX))}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveMessage(); (e.target as HTMLInputElement).blur() } }}
            onBlur={saveMessage}
            disabled={!myId}
            placeholder="오늘의 한 마디 (Enter로 남기기, 내일 사라짐)"
            className="min-w-0 flex-1 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-[12px] text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:border-[#4C7FE0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4C7FE0]/15"
          />
          {scene === 'commute' && <span className={`whitespace-nowrap text-[10.5px] text-[#94A3B8] ${full ? 'hidden truncate lg:inline' : ''}`}>←→ 걷기 · 평지 Space 휘두르기 · 산에서 앞사람 바로 뒤 Space = 붙잡기</span>}
        </div>
        {scene === 'commute' && <p className={`mt-1.5 px-1 text-[11px] text-[#64748B] ${full ? 'shrink-0 truncate' : ''}`}><b className="text-[#0F172A]">{MODES[mode].emoji} 오늘의 퇴근길 · {MODES[mode].name}</b> ({MODES[mode].place}) — {MODES[mode].help}</p>}
        {dbMissing && <p className="mt-1 text-[10.5px] text-[#C2410C]">⚠ 저장 테이블(playground_state)이 아직 없어 자리·한 마디가 저장되지 않아요(실시간은 동작)</p>}
      </div>
    </div>
    </div>
    </>
  )
}

// 연습봇 한 프레임 — 방식별로:
// 산사태·불금 = 오르며 다가오는 땅 장애물을 (약간 틀리게) 뛰어넘음 / 순찰 = 부장님이 돌아보면 멈춤(가끔 방심) /
// (탄막·줄넘기는 컴포넌트 안 botDodge·botRope, 양궁·컬링 날엔 쉼) 걸리면 굴러떨어지고, 정상에 닿으면 기슭으로 리셋.
function stepBot(b: Bot, t: number, dt: number, obstacles: ReturnType<typeof liveObstacles>, ctx: BotCtx) {
  if (b.tumble) {
    const p = Math.min(1, (t - b.tumble.start) / TUMBLE_MS)
    b.x = b.tumble.fromX + (FOOT_X - b.tumble.fromX) * p
    b.jy = p >= 1 ? 0 : Math.sin(p * Math.PI) * 26
    if (p >= 1) { b.tumble = null; b.restUntil = t + 1500 }
    return
  }
  if (t < b.restUntil) return
  const { mode, day, serverNow } = ctx
  const reset = () => { b.x = FOOT_X; b.jy = 0; b.vy = 0; b.restUntil = t + 2000 }
  let frozen = false
  if (mode === 'patrol') {
    const cyc = Math.floor(serverNow / PATROL_CYCLE_MS)
    if (cyc !== b.cyc) { b.cyc = cyc; b.careless = Math.random() < 0.15 }
    frozen = !b.careless && onClimbSide(b.x) && bossLook(day, serverNow) !== 'away'
  }
  if (!frozen) {
    if (b.jy === 0 && onClimbSide(b.x)) {
      const next = obstacles.filter(o => o.kind !== 'ping' && o.x > b.x).sort((a, c) => a.x - c.x)[0]
      if (next && (next.x - b.x) / (next.speed + BOT_SPEED) <= JUMP_V / GRAVITY + b.err) {
        b.vy = JUMP_V
        b.err = (Math.random() - 0.5) * 0.14 // 다음 점프 타이밍 오차(±70ms)
      }
    }
    b.x += BOT_SPEED * dt
  }
  if (b.vy !== 0 || b.jy > 0) {
    b.jy += b.vy * dt
    b.vy -= GRAVITY * dt
    if (b.jy <= 0) { b.jy = 0; b.vy = 0 }
  }
  if (b.x >= PEAK_X) { reset(); return }
  const caught = mode === 'patrol' && !frozen && onClimbSide(b.x) && bossCatching(day, serverNow)
  if (caught || hitBy(b.x, b.jy, obstacles)) { b.tumble = { start: t, fromX: b.x }; b.vy = 0 }
}

function Character(props: {
  mode: Mode
  spot: Spot; isMe: boolean; online: boolean; nickname: string; equip: Equip; palette: { bg: string; fg: string }
  swinging: boolean; hurt: boolean; hint: string | null
}) {
  const { spot, isMe } = props
  const setTeam = fullSetTeam(props.equip)
  const feet = surfaceY(spot.x, props.mode) - spot.z * 0.8 - spot.jy
  const anim = spot.tumbling ? 'pg-tumble 380ms linear infinite' : props.hurt ? 'pg-hit 520ms ease-out' : props.swinging ? 'pg-swing 260ms ease-out' : undefined
  return (
    <div className={`absolute ${isMe ? 'z-30' : 'z-[25] transition-[left,top] duration-[120ms] ease-linear'}`}
      style={{ left: spot.x, top: feet, transform: 'translate(-50%, -100%)', opacity: props.online ? 1 : 0.55 }}>
      <div className="flex flex-col items-center">
        {props.hint ? (
          <span className="mb-0.5 whitespace-nowrap rounded-md bg-[#FFD166] px-1.5 py-0.5 text-[10.5px] font-bold text-[#1F2933] shadow" style={{ animation: 'pg-bob 900ms ease-in-out infinite' }}>{props.hint}</span>
        ) : spot.message ? (
          <span className="mb-0.5 max-w-[130px] truncate rounded-lg bg-white px-1.5 py-0.5 text-[10.5px] text-[#1F2933] shadow">{spot.message}</span>
        ) : null}
        {/* 같은 구단 3자리 이상(풀세트)이면 이름표 테두리를 구단 색으로 + 🏅 */}
        <span className={`mb-[1px] whitespace-nowrap rounded-full px-1.5 py-[1px] text-[10px] font-semibold shadow ${isMe ? 'bg-[#E0A526] text-white ring-1 ring-white' : 'bg-white/90 text-[#1F2933]'}`}
          style={setTeam ? { boxShadow: `0 0 0 2px ${setTeam.primary === '#FFFFFF' ? setTeam.secondary : setTeam.primary}` } : undefined}>
          {setTeam && '🏅'}{props.nickname}{spot.falls > 0 ? <span className="ml-0.5 font-normal opacity-80">🪨{spot.falls}</span> : null}
        </span>
        <div className="relative">
          {props.hurt && <span className="absolute -top-2 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap text-[13px] font-black text-[#E11D48]" style={{ animation: 'pg-pop 600ms ease-out forwards' }}>퍽!💥</span>}
          <div style={{ transform: `scaleX(${spot.facing})` }}>
            <div key={anim ?? 'idle'} className="origin-bottom" style={{ animation: anim, transformOrigin: spot.tumbling ? '50% 60%' : undefined }}>
              {/* 3D 피규어 그림(야구와 같은 캐릭터) — 준비 전·WebGL 불가 땐 2D */}
              <CharacterSprite equip={props.equip} name={props.nickname} size={34} colorBg={props.palette.bg} colorFg={props.palette.fg} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function ZoneTag({ className, text, dark = false }: { className: string; text: string; dark?: boolean }) {
  return <div className={`pointer-events-none absolute z-10 rounded-md px-2 py-0.5 text-[11px] font-bold shadow ${dark ? 'bg-[#1E2A4A]/85 text-white' : 'bg-white/90 text-[#1F2933]'} ${className}`}>{text}</div>
}

const KEYFRAMES = `
@keyframes pg-swing { 0% { transform: rotate(0deg) } 40% { transform: rotate(-28deg) } 75% { transform: rotate(32deg) } 100% { transform: rotate(0deg) } }
@keyframes pg-hit { 0% { transform: translateX(0) rotate(0) } 25% { transform: translateX(-6px) rotate(-25deg) } 55% { transform: translateX(5px) rotate(18deg) } 100% { transform: translateX(0) rotate(0) } }
@keyframes pg-tumble { from { transform: rotate(0deg) } to { transform: rotate(-360deg) } }
@keyframes pg-pop { 0% { transform: translate(-50%, 6px) scale(.6); opacity: 0 } 30% { opacity: 1; transform: translate(-50%, 0) scale(1.15) } 100% { transform: translate(-50%, -10px) scale(1); opacity: 0 } }
@keyframes pg-toast { 0% { transform: translateY(6px); opacity: 0 } 100% { transform: translateY(0); opacity: 1 } }
@keyframes pg-bob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-3px) } }
@keyframes pg-pulse { 0% { box-shadow: 0 0 0 0 var(--pg-c) } 100% { box-shadow: 0 0 0 14px transparent } }
@keyframes pg-firework { 0% { transform: scale(.3); opacity: 0 } 30% { transform: scale(1.2); opacity: 1 } 100% { transform: scale(1.7); opacity: 0 } }
`

// 🧨 폭탄 놀이터 맵 고르기 (로비·대기실)
function BbMapPicker({ value, onChange }: { value: BbMapPick; onChange: (m: BbMapPick) => void }) {
  // 작은 맵 / 큰 맵(31×21, 카메라가 따라감 — 2026-11-30) 두 묶음
  const small: BbMapPick[] = ['random', ...BB_SMALL_MAPS]
  const btn = (m: BbMapPick) => (
    <button key={m} type="button" onMouseDown={e => e.preventDefault()} onClick={() => onChange(m)} title={m === 'random' ? '시작할 때 무작위로 (2:2·3:3은 가끔 큰 맵)' : BB_MAPS[m].help}
      className={`truncate rounded-lg border px-1.5 py-1 text-[11px] font-bold ${value === m ? 'border-[#FF8A5C] bg-[#FFF1E8] text-[#C2410C]' : 'border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC]'}`}>
      {m === 'random' ? '🎲 무작위' : `${BB_MAPS[m].emoji} ${BB_MAPS[m].name}`}
    </button>
  )
  return (
    <div className="mb-2">
      <div className="grid grid-cols-3 gap-1">{small.map(btn)}</div>
      <p className="mb-0.5 mt-1.5 text-[10px] font-bold text-[#64748B]">🗺 큰 맵 — 화면이 나를 따라가요</p>
      <div className="grid grid-cols-3 gap-1">{BB_BIG_MAPS.map(btn)}</div>
      {value !== 'random' && <p className="mt-1 text-[10px] text-[#94A3B8]">{BB_MAPS[value].help}</p>}
    </div>
  )
}
