'use client'

// team-log — 팀원들이 비밀번호로 접근하는 독립 앱. jin-dashboard와는 별도
// 저장소/배포이며, 공유하는 것은 같은 Supabase 프로젝트뿐 (테이블은 team_log_*로 격리).
// 상단 메뉴로 일상/업무/회의록/일정/목표 등 섹션을 오간다.

import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { format, parseISO, isToday, isYesterday } from 'date-fns'
import { ko } from 'date-fns/locale'
import { createClient } from '@/lib/supabase/client'
import { rpcTodayDate } from '@/lib/serverToday'
import DailyMessage from '@/components/DailyMessage'
import MenuRouletteTabs from '@/components/MenuRouletteTabs'
import DailyFortuneCard from '@/components/DailyFortuneCard'
import MemberNote, { type NoteLocks, type ProgressRow } from '@/components/MemberNote'
import { canPinRr } from '@/lib/rrMemo'
import TeamLottery from '@/components/TeamLottery'
import DuelWatcher from '@/components/baseball/DuelWatcher'
// 게임 화면(물리·3D·운동장 게임 전체)은 열 때만 받는다 — 홈 첫 로딩을 가볍게(2026-11-18)
const BaseballWidget = dynamic(() => import('@/components/BaseballWidget'), { ssr: false })
const PlaygroundWidget = dynamic(() => import('@/components/playground/PlaygroundWidget'), { ssr: false })
// 홈(일상) 밖의 화면도 열 때만 받는다 — 노트 편집기(tiptap)·목표 지도(@xyflow) 등이 홈 첫 로딩 묶음에 같이 실려 오던 것(2026-11-23)
const PanelLoading = () => <div className="py-20 text-center text-sm text-gray-400">불러오는 중...</div>
const YearPlanPanel = dynamic(() => import('@/components/YearPlanPanel'), { ssr: false, loading: PanelLoading })
const RetroHub = dynamic(() => import('@/components/goals/RetroHub'), { ssr: false, loading: PanelLoading })
const RrMemoPanel = dynamic(() => import('@/components/RrMemoPanel'), { ssr: false })
const HistoryTimeline = dynamic(() => import('@/components/HistoryTimeline'), { ssr: false, loading: PanelLoading })
const TeamPersona = dynamic(() => import('@/components/TeamPersona'), { ssr: false, loading: PanelLoading })
const RoutineCalendar = dynamic(() => import('@/components/RoutineCalendar'), { ssr: false, loading: PanelLoading })
const ArchivingPanel = dynamic(() => import('@/components/ArchivingPanel'), { ssr: false, loading: PanelLoading })
const QuizModal = dynamic(() => import('@/components/QuizModal'), { ssr: false })
const PersonalNotesBoard = dynamic(() => import('@/components/PersonalNotesBoard'), { ssr: false, loading: PanelLoading })
import GiftBoxModal from '@/components/baseball/GiftBoxModal'
import DoodleBoard from '@/components/DoodleBoard'
import TeamTree from '@/components/TeamTree'
import { SeasonHeaderBand, SeasonCompleteChip, useSeasonHeaderDark } from '@/components/SeasonTheme'
import TeamFate from '@/components/TeamFate'
import AnonChat from '@/components/AnonChat'
import SosPopup from '@/components/SosPopup'
import AnonPollPopup from '@/components/AnonPollPopup'
import HistoryCard from '@/components/HistoryCard'
import { TEAM_VIEWS, type TeamView } from '@/lib/teamViews'
import ProfileButton from '@/components/ProfileButton'
import ClickableAvatar from '@/components/ClickableAvatar'
import NotificationBell from '@/components/NotificationBell'
import QuickLinks from '@/components/QuickLinks'
import ScheduleTagSelect, { prefetchScheduleTags } from '@/components/ScheduleTagSelect'
import ActionItemReminderModal from '@/components/ActionItemReminderModal'
import GamepadIcon from '@/components/GamepadIcon'
import ActionItemReminderWidget from '@/components/ActionItemReminderWidget'
import QuizTurnBanner from '@/components/QuizTurnBanner'
import QuizStatusCard from '@/components/QuizStatusCard'
import { useQuizAutomation } from '@/lib/useQuizAutomation'
import { useQuizMyTurn } from '@/lib/useQuizMyTurn'
import { useQuizEnabled, setQuizEnabled } from '@/lib/useQuizEnabled'
import PetCard from '@/components/pet/PetCard'
import { usePet, petCallout } from '@/lib/pet'
import CollabAgendaField, { type AgendaFieldSnapshot } from '@/components/CollabAgendaField'
import ReportTable, { ReportConflictDialog, DEFAULT_COL_WIDTHS, type ColWidths, type LinkedMeetingItem, type ReportLocks, type ReportSection } from '@/components/ReportTable'
import ResizableImage from '@/components/ResizableImage'
import type { PersonalNote } from '@/components/PersonalNotesBoard'
import PanZoomPane from '@/components/PanZoomPane'
import { useMembers } from '@/lib/useMembers'
import { useCurrentMember } from '@/lib/useCurrentMember'
import { useMembersContext } from '@/lib/MembersProvider'
import { MEETING_CACHE_TTL_MS, invalidateReportCache, isMeetingCacheTrusted, prefetchWorkReport, setMeetingCacheTrusted, useWorkReport } from '@/lib/useWorkReport'
import { useFieldLocks, type FieldLock } from '@/lib/useFieldLocks'
import { inOwnerSection, inTodayAgenda, ownerIdsOf, type ReportItem } from '@/lib/workReport'
import { communityDayOf, communityDaysAround, lastThursday, monthKey } from '@/lib/communityDay'
import type { NotificationMeta } from '@/lib/notifications'
import { purgeDrafts } from '@/lib/team/r0Draft'
import { customBlockIdOf, customBlockKey, insertBlockAfter, isCustomBlockVisible, columnBlockId, newCustomBlockId, nextDay, normalizeBlockOrder, parseCustomBlocks, type CustomMeetingBlock } from '@/lib/customMeetingBlocks'
import BlockNameInput, { type BlockEditorValue } from '@/components/BlockNameInput'

type Subtask = {
  id: string
  item_id: string
  author: string
  entry_type: '업무기록' | '보고일정'
  entry_date: string
  title: string
  content: string
  sort_order: number
  created_at: string
}
const RR_COLLAPSED_KEY = 'hrm.rr.collapsedItems'
type Item = { id: string; group_id: string; title: string; status: 'active' | 'hold' | 'done'; sort_order: number; pinned?: boolean; subtasks: Subtask[] }
type Group = { id: string; name: string; color: string; sort_order: number; items: Item[] }
type SubForm = { type: '업무기록' | '보고일정'; date: string; title: string; content: string }
type Meeting = {
  id: string; title: string; meeting_date: string; meeting_time: string; attendees: string; agenda: string; created_at: string
  // 안건 optimistic concurrency control — agenda_version이 저장 시 기대 version, 나머지 둘은 충돌 화면 표시용
  agenda_version: number; agenda_updated_at: string | null; agenda_updated_by: string | null
}
type PrevComment = { member_id: string; meeting_id: string; meeting_date: string; content: string }
type MeetingProgress = { id: string; meeting_id: string; member_id: string; kind: 'note' | 'comment'; content: string; updated_at: string | null; version: number; updated_by: string | null }
type MeetingFilter = '전체' | '내회의' | '이번주' | '이번달'
type MeetingListRow = { kind: 'single'; meeting: Meeting } | { kind: 'group'; title: string; meetings: Meeting[] }
type MeetingItem = {
  id: string; meeting_id: string; kind: 'decision' | 'action' | 'memo' | 'contract_leave' | 'custom'; content: string; owner: string; due_date: string | null
  done: boolean; sort_order: number; created_at: string
  image_url: string | null; image_width: number | null; image_height: number | null
  // 업무보고 행에서 등록한 결정사항/액션아이템이면 그 행 id
  report_item_id?: string | null
  // 회의창 "내가 만든 박스"의 카드면 그 박스 id(kind 'custom')
  block_id?: string | null
}
// 첨부(캡처화면) 확정 후 실제로 addMeetingItem에 넘기는 "업로드 완료" 모양.
type MemoImageDraft = { url: string; width: number; height: number }
// "+추가"를 누르기 전까지는 아직 아무 것도 업로드하지 않는다 — 로컬 File과 브라우저 objectURL
// 미리보기만 들고 있다가, 커밋(addMeetingItem) 시점에 비로소 Storage 업로드를 시도한다.
// uploadedUrl은 업로드가 한 번 성공한 뒤 저장 자체(=meeting_item insert)가 실패해서 재시도할 때
// 같은 파일을 또 업로드(=orphan 누적)하지 않기 위한 캐시.
type PendingMemoImage = { file: File; previewUrl: string; width: number; height: number; uploadedUrl?: string }
// 회의창 인력관리의 근태(memo) / 계약·휴직(contract_leave) 칸, 내가 만든 박스(`custom:<박스 id>`) — 칸마다 따로 쓰는 입력줄 상태.
type MemoKind = 'memo' | 'contract_leave' | `custom:${string}`
type MemoComposer = { text: string; image: PendingMemoImage | null; uploading: boolean; submitting: boolean }
const EMPTY_MEMO_COMPOSER: MemoComposer = { text: '', image: null, uploading: false, submitting: false }
// 회의창 본문 박스(고정 안건·오늘 안건·인력관리·업무보고·결정/액션 + 팀장이 만든 박스 'c:<id>') — 팀장이 왼쪽 ⠿로 끌어 순서를 바꾸면 팀 전체에 같은 순서로 보인다.
// 순서 정리 규칙은 lib/customMeetingBlocks의 normalizeBlockOrder.
type MeetingBlock = string
type EventStatus = 'done' | 'delayed' | 'cancelled'
type ScheduleEvent = {
  id: string; title: string; event_date: string; note: string; assignee: string; tag: string | null
  source_type: 'item' | 'subtask' | 'meeting' | null; source_id: string | null; status: EventStatus | null; created_at: string
}
type Member = { id: string; name: string; sort_order: number; color_key: number; calendar_color: string | null }
type EventDraft = { id: string | null; title: string; date: string; assignee: string; tag: string; note: string; status: EventStatus | null }
type FamilyDay = { id: string; date: string; note: string; created_at: string }
type Holiday = { id: string; date: string; name: string; created_at: string }
type Section = 'life' | 'work' | 'meetings' | 'schedule' | 'goals' | 'retro' | 'archiving' | 'team' | 'history' | 'quiz' | 'personal'
const SECTION_STORAGE_KEY = 'hrm_last_section'
const WORK_TAB_STORAGE_KEY = 'hrm_last_work_tab'
const KEEP_ALIVE_SECTIONS: Section[] = ['life', 'history']
function isSection(v: string | null): v is Section {
  return v === 'life' || v === 'work' || v === 'meetings' || v === 'schedule' || v === 'goals' || v === 'retro' || v === 'archiving' || v === 'team' || v === 'history' || v === 'quiz' || v === 'personal'
}

const GROUP_COLORS = ['#4C7FE0', '#F59E0B', '#10B981', '#EF4444', '#8B5CF6', '#EC4899', '#9CA3AF']
const STATUS_LABEL: Record<Item['status'], string> = { active: '진행중', hold: '보류', done: '완료' }
const STATUS_NEXT: Record<Item['status'], Item['status']> = { active: 'hold', hold: 'done', done: 'active' }
// R&R 행 상태는 글자 대신 색 점(좁은 노트북 화면에서 업무명이 잘리지 않게) — 누르면 진행 → 보류 → 완료
const STATUS_DOT: Record<Item['status'], string> = {
  active: 'bg-[#4C7FE0]',
  hold: 'bg-amber-400',
  done: 'bg-gray-300',
}
const EMPTY_SUB_FORM: SubForm = { type: '업무기록', date: '', title: '', content: '' }
const EVENT_STATUS_LABEL: Record<EventStatus, string> = { done: '완료', delayed: '지연', cancelled: '취소' }
const EVENT_STATUS_STYLE: Record<EventStatus, string> = {
  done: 'bg-[#ECFDF5] text-[#059669]',
  delayed: 'bg-[#FFF7ED] text-[#C2410C]',
  cancelled: 'bg-gray-100 text-gray-500',
}

// 일정 진행상태 배지 — 완료(연한 초록)/지연(연한 주황)/취소(연한 회색) 네모 텍스트 배지.
function EventStatusStamp({ status }: { status: EventStatus | null }) {
  if (!status) return null
  return (
    <span className={`flex-shrink-0 text-[10px] font-semibold rounded-[4px] px-1.5 py-0.5 leading-none ${EVENT_STATUS_STYLE[status]}`}>
      {EVENT_STATUS_LABEL[status]}
    </span>
  )
}
// 회의 상세의 "메모·캡처" — 상세 화면 칸(compact)과 창 전체를 쓰는 크게보기(large)
// 양쪽에서 똑같이 쓴다. 캡처화면은 큰 뷰에서 더 넓게 리사이즈할 수 있게 maxWidth만 다르게 준다.
function MeetingMemoSection({
  title, helperText, placeholder,
  items, newText, onNewTextChange, onPaste, uploading, newImage, onImageResizeEnd, onRemoveImage,
  onSubmit, submitting = false, onDeleteItem, onResizeItemImage, large = false, onExpand, onClose, labelFor, readOnly = false, twoColumns = false,
}: {
  title: string
  helperText: string
  placeholder: string
  items: MeetingItem[]
  newText: string
  onNewTextChange: (v: string) => void
  onPaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void
  uploading: boolean
  newImage: PendingMemoImage | null
  onImageResizeEnd: (w: number, h: number) => void
  onRemoveImage: () => void
  onSubmit: () => void
  submitting?: boolean
  onDeleteItem: (item: MeetingItem) => void
  onResizeItemImage: (item: MeetingItem, w: number, h: number) => void
  large?: boolean
  onExpand?: () => void
  onClose?: () => void
  labelFor?: (item: MeetingItem) => string | null
  // readOnly: 새 메모 추가 칸 없이 이미 있는 메모만 보여준다(회의창 인력관리). twoColumns: 메모 카드를 한 줄에 2개씩.
  readOnly?: boolean
  twoColumns?: boolean
}) {
  const imageMaxWidth = large ? 1000 : 360
  // 미리보기 이미지를 감싼 칸은 inline-block이라 이미지 "현재" 크기에 딱 맞춰 줄어든다 — 그 칸 자체를
  // ResizableImage의 드래그 상한 기준(parentElement)으로 쓰면 항상 지금 크기가 상한이 돼버려 못 키운다.
  // 그래서 실제로 늘어날 수 있는 진짜 폭을 가진 이 바깥 상자를 기준으로 잡는다.
  const composerBoxRef = useRef<HTMLDivElement>(null)
  return (
    <div>
      {title && <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-baseline gap-2 min-w-0">
          <label className="text-[12px] font-medium text-[#7A8491] flex-shrink-0">{title}</label>
          <span className="text-[11px] text-[#B0B8C1]">{helperText}</span>
        </div>
        {onExpand && (
          <button type="button" onClick={onExpand} title="크게 보기/편집" className="text-[12px] text-[#B0B8C1] hover:text-[#4C7FE0] flex-shrink-0">⤢</button>
        )}
        {onClose && (
          <button type="button" onClick={onClose} className="text-[13px] font-medium text-[#7A8491] hover:text-[#1F2933] px-2.5 py-1.5 rounded-md hover:bg-black/[0.04] flex-shrink-0">닫기</button>
        )}
      </div>}
      {items.length > 0 && (
        <div className={twoColumns ? 'grid grid-cols-1 sm:grid-cols-2 gap-2 items-start' : 'space-y-2 mb-2'}>
          {items.map(item => (
            <div key={item.id} className="flex items-start gap-2 bg-[#FAFBFB] border border-[#EEF0F2] rounded-lg px-3 py-2 group">
              <div className="flex-1 min-w-0 space-y-2">
                {labelFor?.(item) && <span className="inline-block text-[10.5px] font-medium text-[#7A8491] bg-[#EEF0F2] rounded px-1.5 py-px">{labelFor(item)}</span>}
                {item.content && <p className={`${large ? 'text-[14px]' : 'text-[13px]'} text-[#3A4249] whitespace-pre-wrap break-words`}>{item.content}</p>}
                {item.image_url && (
                  <ResizableImage
                    key={item.id}
                    src={item.image_url}
                    width={item.image_width ?? (large ? 420 : 240)}
                    height={item.image_height ?? (large ? 280 : 160)}
                    maxWidth={imageMaxWidth}
                    onResizeEnd={(w, h) => onResizeItemImage(item, w, h)}
                  />
                )}
              </div>
              <button onClick={() => onDeleteItem(item)} className="text-[11px] text-[#C4CBD2] hover:text-red-500 opacity-0 group-hover:opacity-100 flex-shrink-0">✕</button>
            </div>
          ))}
        </div>
      )}
      {!readOnly && <div ref={composerBoxRef} className="border border-dashed border-[#D3D8DD] rounded-lg px-3 py-2 space-y-2">
        <textarea
          value={newText}
          onChange={e => onNewTextChange(e.target.value)}
          onPaste={onPaste}
          placeholder={placeholder}
          rows={large ? 4 : 2}
          className="w-full text-[13px] border-0 focus:outline-none resize-none bg-transparent"
        />
        {uploading && <p className="text-[11px] text-[#B0B8C1]">이미지 처리 중…</p>}
        {newImage && (
          <div>
            <div className="relative inline-block">
              <ResizableImage
                src={newImage.previewUrl} width={newImage.width} height={newImage.height} maxWidth={imageMaxWidth}
                containerRef={composerBoxRef}
                onResizeEnd={onImageResizeEnd}
              />
              <button
                onClick={onRemoveImage}
                className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-white border border-[#E5E8EB] text-[10px] text-[#B0B8C1] hover:text-red-500 flex items-center justify-center leading-none"
              >✕</button>
            </div>
            <p className="text-[10.5px] text-amber-600 mt-1">저장되지 않은 첨부 — 추가 버튼을 눌러야 저장됩니다.</p>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10.5px] text-[#B0B8C1]">작성 후 추가 버튼을 눌러야 저장됩니다.</p>
          <button
            onClick={onSubmit}
            disabled={(!newText.trim() && !newImage) || submitting}
            className="flex-shrink-0 text-[12px] font-medium text-white bg-[#4C7FE0] hover:bg-[#3A6CC8] disabled:opacity-40 disabled:cursor-not-allowed rounded-md px-3 py-1.5"
          >
            {submitting ? '저장 중…' : '+ 추가'}
          </button>
        </div>
      </div>}
    </div>
  )
}
// 캘린더 셀에서 다른 일정을 덮고 통째로 강조 표시되는 "휴가류" 태그 — 종일(휴가)
// 외에 반차/반반차도 같은 방식으로 강조하되, 셀 안 텍스트는 태그명 그대로 보여준다.
const LEAVE_TAGS = new Set(['휴가', '오전반차', '오후반차', '오전반반차', '오후반반차'])
const WEEKDAYS = ['월', '화', '수', '목', '금']
// 팀 달력 업무 칩 — 칩은 한 가지 아주 연한 블루그레이고, 앞의 원형 블릿만 담당 팀원 색.
// 팀원 색 = team_log_members.calendar_color(직접 고른 색), 없으면 color_key 순번의 기본색.
const CAL_CHIP_BG = '#F1F4F9'
const CAL_MEMBER_COLORS = ['#E0A23B', '#2FA88A', '#D9608A', '#D2504B', '#4A8FD9', '#6FA640', '#8C8A80', '#E07A55']
// 색 고르기 창의 추천 팔레트(보라 계열 제외). 이 밖의 색은 "직접 고르기"로.
const CAL_COLOR_SWATCHES = [
  '#E0A23B', '#E07A55', '#D2504B', '#D9608A', '#C2417A', '#B4532A', '#A3B53A', '#6FA640',
  '#2FA88A', '#0E8C7A', '#3FA7C9', '#4A8FD9', '#2F5FB3', '#5A6B85', '#8C8A80', '#3A3F47',
]
// 오늘 열은 한 장의 카드처럼 위로 떠 보이게 — 칸마다 같은 좌우 테두리·그림자를 이어 붙이고, 맨 위/맨 아래 칸만 둥글게 닫는다.
// 좌우 그림자는 blur 없이 겹겹이 쌓는다(blur를 주면 칸 위아래 끝에서 그림자가 줄어 칸 경계마다 끊겨 보인다).
const TODAY_COL_SIDE = 'relative z-[2] shadow-[inset_1.5px_0_0_#8FB0EE,inset_-1.5px_0_0_#8FB0EE,-2px_0_0_rgba(36,50,77,0.09),2px_0_0_rgba(36,50,77,0.09),-4px_0_0_rgba(36,50,77,0.05),4px_0_0_rgba(36,50,77,0.05),-6px_0_0_rgba(36,50,77,0.025),6px_0_0_rgba(36,50,77,0.025)]'
const TODAY_COL_TOP = 'relative z-[2] rounded-t-xl shadow-[inset_1.5px_0_0_#8FB0EE,inset_-1.5px_0_0_#8FB0EE,inset_0_1.5px_0_#8FB0EE,-2px_0_0_rgba(36,50,77,0.09),2px_0_0_rgba(36,50,77,0.09),-4px_0_0_rgba(36,50,77,0.05),4px_0_0_rgba(36,50,77,0.05),-6px_0_0_rgba(36,50,77,0.025),6px_0_0_rgba(36,50,77,0.025),0_-6px_14px_-8px_rgba(36,50,77,0.35)]'
const TODAY_COL_BOTTOM = 'relative z-[2] rounded-b-xl shadow-[inset_1.5px_0_0_#8FB0EE,inset_-1.5px_0_0_#8FB0EE,inset_0_-1.5px_0_#8FB0EE,-2px_0_0_rgba(36,50,77,0.09),2px_0_0_rgba(36,50,77,0.09),-4px_0_0_rgba(36,50,77,0.05),4px_0_0_rgba(36,50,77,0.05),-6px_0_0_rgba(36,50,77,0.025),6px_0_0_rgba(36,50,77,0.025),0_10px_16px_-8px_rgba(36,50,77,0.4)]'
function calMemberColor(m: Pick<Member, 'color_key' | 'calendar_color'>) {
  return m.calendar_color ?? CAL_MEMBER_COLORS[(((m.color_key ?? 0) % 8) + 8) % 8]
}
// 고정회의(요일 반복) 제목 — src/app/api/meetings/route.ts의 RECURRING_MEETINGS와 반드시 일치해야 한다.
// 회의록 목록에서 이 제목의 회의들을 하나의 접이식 그룹으로 묶는 데 쓴다.
const WEEKLY_MEETING_TITLE = '인사관리팀 위클리미팅'
// "+ 새 회의"는 누르는 즉시 이 제목으로 회의를 만들고 상세 화면에서 바로 고치게 한다. 아무것도 안 쓰고 다른 회의로
// 옮기면(서버에서도 비어 있음을 확인한 뒤) 자리표시 회의를 지운다.
const UNTITLED_MEETING = '제목 없음'

// 회의창 데이터(결정·액션/팀원 메모)를 회의별로 기억해 둔다 — 같은 회의를 다시 열거나 마우스를 올려(달력·검색·리마인더)
// 미리 받아 둔 회의는 서버를 기다리지 않고 바로 그리고, 뒤에서 최신으로 맞춘다. 업무보고 표 캐시(useWorkReport)와
// 같은 규칙: 마지막으로 서버와 맞춘 지 MEETING_CACHE_TTL_MS가 지난 캐시는 먼저 그리지 않는다.
const meetingItemsCache = new Map<string, MeetingItem[]>()
const meetingProgressCache = new Map<string, MeetingProgress[]>()
type MeetingPart = 'items' | 'progress'
type MeetingPartJson = { ok: true; items?: MeetingItem[]; progress?: MeetingProgress[] }
const meetingCachedAt = new Map<string, number>() // `${part}:${회의 id}`
const isMeetingPartFresh = (part: MeetingPart, id: string) =>
  isMeetingCacheTrusted() && Date.now() - (meetingCachedAt.get(`${part}:${id}`) ?? 0) < MEETING_CACHE_TTL_MS
// 캐시 세대(업무보고 표 캐시와 같은 규칙) — 무효화나 "옮길 때 최신값 남기기"마다 올리고, 그보다 먼저 시작한 조회의
// 응답은 캐시에 쓰지도, 회의창을 열 때 이어받지도 않는다.
const meetingEpoch: Record<MeetingPart, number> = { items: 0, progress: 0 } // 전체 무효화용
const meetingGen = new Map<string, number>()
const meetingToken = (part: MeetingPart, id: string) => `${meetingEpoch[part]}:${meetingGen.get(`${part}:${id}`) ?? 0}`
const bumpMeetingGen = (part: MeetingPart, id: string) => meetingGen.set(`${part}:${id}`, (meetingGen.get(`${part}:${id}`) ?? 0) + 1)
// token: 조회를 시작할 때의 세대. 그 사이 세대가 바뀌었으면 쓰지 않는다(없으면 = 지금 화면의 최신값이라 그대로 쓴다).
function putMeetingPart(part: MeetingPart, id: string, rows: MeetingItem[] | MeetingProgress[], token?: string) {
  if (token !== undefined && token !== meetingToken(part, id)) return
  if (part === 'items') meetingItemsCache.set(id, rows as MeetingItem[])
  else meetingProgressCache.set(id, rows as MeetingProgress[])
  meetingCachedAt.set(`${part}:${id}`, Date.now())
}
// 회의 id를 모르면(삭제 이벤트엔 id만 온다) 그 종류 캐시를 전부 오래된 것으로 친다.
function invalidateMeetingPart(part: MeetingPart, id?: string) {
  if (id) { meetingCachedAt.delete(`${part}:${id}`); bumpMeetingGen(part, id); return }
  for (const key of [...meetingCachedAt.keys()]) if (key.startsWith(`${part}:`)) meetingCachedAt.delete(key)
  meetingEpoch[part]++
}
// 진행 중인 미리받기 — 회의창을 열 때의 첫 조회가 같은 요청을 또 보내지 않고 이어받는다(loadMeetingItems/Progress의 reuse,
// 시작한 뒤 세대가 바뀌었으면 이어받지 않는다).
const meetingInflight = new Map<string, { p: Promise<MeetingPartJson | null>; token: string }>()
function prefetchMeetingPart(part: MeetingPart, id: string): Promise<unknown> {
  const key = `${part}:${id}`
  const token = meetingToken(part, id)
  const running = meetingInflight.get(key)
  if (running && running.token === token) return running.p
  if (isMeetingPartFresh(part, id)) return Promise.resolve()
  const p: Promise<MeetingPartJson | null> = fetch(part === 'items' ? `/api/meeting-items?meeting_id=${id}` : `/api/meeting-progress?meeting_id=${id}`)
    .then(r => (r.ok ? r.json() : null))
    .then((j: MeetingPartJson | null) => {
      const rows = part === 'items' ? j?.items : j?.progress
      if (!j?.ok || !rows) return null
      putMeetingPart(part, id, rows, token)
      return j
    })
    .catch(() => null)
    .finally(() => { if (meetingInflight.get(key)?.p === p) meetingInflight.delete(key) })
  meetingInflight.set(key, { p, token })
  return p
}
function prefetchMeeting(m: { id: string; meeting_date: string }): Promise<void> {
  return Promise.all([prefetchWorkReport(m.id, m.meeting_date), prefetchMeetingPart('items', m.id), prefetchMeetingPart('progress', m.id)]).then(() => {})
}
// 회의로 들어가는 버튼(검색 결과 등)에 붙이는 미리받기 — 마우스·터치(pointer)와 키보드 포커스 모두.
function meetingPrefetchProps(m: { id: string; meeting_date: string }) {
  const go = () => { void prefetchMeeting(m) }
  return { onPointerEnter: go, onFocus: go }
}
// 홈 진입 시 이번 주 회의를 뒤에서 미리 받는 최대 개수(회의 하나당 요청 3개, 한 회의씩 차례로).
const WEEK_PREFETCH_LIMIT = 3

function parseAttendees(s: string) {
  return s.split(',').map(x => x.trim()).filter(Boolean)
}
function joinAttendees(arr: string[]) {
  return arr.join(', ')
}
function fmtMeetingDay(s: string) {
  try {
    const d = parseISO(s)
    if (isToday(d)) return '오늘'
    return format(d, 'M월 d일', { locale: ko })
  } catch { return s }
}
// 위클리미팅 회차 목록처럼 요일까지 명확히 구분해야 하는 자리에서 쓰는 전체 날짜 형식.
// 예: 2026-08-31(월)
const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토']
function fmtMeetingDayFull(s: string) {
  try {
    const d = parseISO(s)
    return `${format(d, 'yyyy-MM-dd')}(${WEEKDAY_KO[d.getDay()]})`
  } catch { return s }
}
function startOfWeek(d: Date) {
  const dow = (d.getDay() + 6) % 7
  const monday = new Date(d)
  monday.setDate(d.getDate() - dow)
  monday.setHours(0, 0, 0, 0)
  return monday
}

function dateStr(d: Date) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
}

// 제목/날짜 등 다른 필드 저장 응답(행 전체)으로 회의를 갱신할 때, 그 응답이 내 최신 안건 저장보다 늦게 도착했으면
// 안건 필드는 더 높은 version 쪽을 유지한다 — 낮은 version으로 되돌아가면 다음 안건 저장이 내 저장과 충돌로 오인된다.
function mergeMeetingRow(prev: Meeting, row: Meeting): Meeting {
  if ((prev.agenda_version ?? 0) <= (row.agenda_version ?? 0)) return row
  return { ...row, agenda: prev.agenda, agenda_version: prev.agenda_version, agenda_updated_at: prev.agenda_updated_at, agenda_updated_by: prev.agenda_updated_by }
}

// 저장 충돌 화면의 "OOO님이 HH:MM에 수정" — 오늘이면 시각만, 아니면 날짜도 붙인다.
function fmtConflictTime(iso: string) {
  try {
    const d = parseISO(iso)
    return format(d, isToday(d) ? 'HH:mm' : 'M.d HH:mm', { locale: ko })
  } catch {
    return null
  }
}

function fmtDay(s: string) {
  try {
    const d = parseISO(s)
    if (isToday(d)) return '오늘'
    if (isYesterday(d)) return '어제'
    return format(d, 'M.d (E)', { locale: ko })
  } catch { return s }
}

// "직전/지난 회의" 계열 기능(이전 회의 보기, 참고 패널)이 찾아볼 후보 풀.
// 예전엔 같은 제목(위클리미팅 등)으로만 좁혔었는데, 고정회의 요일이 바뀌거나(월/수 → 월/목)
// 그날 회의 제목이 정확히 일치하지 않으면(예: 저장 전 "제목 없음") 실제로 있는 회의를
// 못 찾는 문제가 있었다. 그래서 제목과 무관하게 전체 회의 목록에서 날짜로 찾는다.
// 회의 날짜 다음의 첫 월요일/수요일(위클리미팅 주기) — 'YYYY-MM-DD'.
function nextMonOrWed(date: string) {
  const d = new Date(`${date}T00:00:00Z`)
  for (let i = 1; i <= 7; i++) {
    const n = new Date(d.getTime() + i * 86_400_000)
    if (n.getUTCDay() === 1 || n.getUTCDay() === 3) return n.toISOString().slice(0, 10)
  }
  return date
}

// 업무보고 +액션 기한 기본값 = 다음 회의. 같은 제목으로 이미 잡힌 다음 회의가 있으면 그 날짜, 없으면 다음 월/수.
function nextMeetingDate(list: Meeting[], current: Meeting | undefined) {
  if (!current) return ''
  const next = list
    .filter(m => m.title === current.title && m.meeting_date > current.meeting_date)
    .map(m => m.meeting_date)
    .sort()[0]
  return next ?? nextMonOrWed(current.meeting_date)
}

function meetingSeriesPool(list: Meeting[]) {
  return list
}

const SM_UP_QUERY = '(min-width: 640px)' // Tailwind sm
function subscribeSmUp(cb: () => void) {
  const mq = window.matchMedia(SM_UP_QUERY)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}
const getSmUpSnapshot = () => window.matchMedia(SM_UP_QUERY).matches
const getSmUpServerSnapshot = (): boolean | null => null

export default function TeamLogPage() {
  const router = useRouter()
  const [loaded, setLoaded] = useState(false)

  const [section, setSection] = useState<Section>('life')
  // 연상퀴즈는 홈에서 창(모달)으로 바로 한다(2026-11-19). 예전 quiz 탭은 주소 호환용으로만 남김.
  const [quizOpen, setQuizOpen] = useState(false)
  // 연상퀴즈 켜기/끄기(팀장) — 꺼지면 퀴즈 박스·배너·내 차례 버튼·자동 시작·퀴즈 화면을 모두 숨긴다(기록은 보존)
  const { enabled: quizEnabled } = useQuizEnabled()
  const quizTurnRaw = useQuizMyTurn()
  const quizTurn = quizEnabled ? quizTurnRaw : null
  // 팀 강아지: 밥 시간·똥·가출이면 상단에 작은 알약으로 알려 홈으로 부른다
  const { state: petState } = usePet()
  const petCall = petCallout(petState)
  // 한 번 연 탭은 언마운트하지 않고 숨겨서 유지(keep-alive) — 탭을 다시 누를 때마다 하위 컴포넌트가
  // 전부 새로 마운트되며 조회·실시간 채널을 처음부터 다시 여는 비용을 없앤다. 대상은 데이터가 전부
  // 실시간 구독으로 최신 유지되는 탭만(일상·연혁). 목표/아카이빙/팀은 구독이 없어 숨겨두면 다른 팀원의
  // 변경이 안 보이므로 기존처럼 탭 진입 때 새로 불러온다. 연상퀴즈(iframe)는 게임이 백그라운드에서
  // 계속 돌면 안 되므로 제외. (렌더 중 state 조정 패턴 — effect 없이 진입 즉시 반영)
  const [keptAlive, setKeptAlive] = useState<Section[]>([])
  if (KEEP_ALIVE_SECTIONS.includes(section) && !keptAlive.includes(section)) setKeptAlive([...keptAlive, section])
  const [baseballOpen, setBaseballOpen] = useState(false)
  // 선물권 알림의 [지금 보내기]로 열 땐 위젯을 🎁 장비 화면부터
  const [baseballView, setBaseballView] = useState<'list' | 'gear'>('list')
  // 오늘의 운동장 — 야구와 같이 Space를 쓰므로 둘 중 하나만 연다
  const [playgroundOpen, setPlaygroundOpen] = useState(false)
  const isMounted = (s: Section) => section === s || keptAlive.includes(s)
  // 로그인 이름은 MembersProvider가 앱 전체에서 한 번만 가져온 값을 쓴다(여기서 getUser 재호출 X).
  const { authName } = useMembersContext()
  const author = authName ?? ''
  const [loadError, setLoadError] = useState('')
  // 클라이언트 시계/타임존이 서버와 어긋나면(팀원마다 PC 설정이 다를 수 있음) "오늘"이 사람마다
  // 다르게 계산돼서, 같은 날 회의인데도 서로 다른 회의로 갈리거나 참고 패널에만 보이는 문제가
  // 생긴다. 그래서 "오늘"은 항상 서버 날짜(today_date() RPC, Asia/Seoul)를 기준으로 삼는다.
  const [serverToday, setServerToday] = useState<string | null>(null)
  function todayStr() {
    return serverToday ?? dateStr(new Date())
  }

  // ── 업무 ──────────────────────────────────────────────────────────────
  const [groups, setGroups] = useState<Group[]>([])
  // R&R 세부업무는 기본으로 펼쳐 둔다 — 사용자가 접은 항목만 기억(이 브라우저 localStorage)
  const [collapsedItems, setCollapsedItems] = useState<Set<string>>(new Set())
  useEffect(() => {
    try { const raw = localStorage.getItem(RR_COLLAPSED_KEY); if (raw) setCollapsedItems(new Set(JSON.parse(raw) as string[])) } catch { /* 저장소 못 쓰면 전부 펼침 */ }
  }, [])
  // R&R 메모 페이지 — 업무명을 누르면 열린다. rrCounts는 업무별 회차 카드 수(배지).
  const [memoItemId, setMemoItemId] = useState<string | null>(null)
  const [rrCounts, setRrCounts] = useState<Record<string, number>>({})
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null)
  // 업무 허브 안에서 section 'work'가 맡는 서브탭 — R&R(tasks) / 루틴 캘린더(calendar).
  // 요약(팀 달력)·목표·아카이빙은 각자 section(schedule/goals/archiving)을 그대로 쓰고, 메뉴에서만 업무 아래로 묶는다.
  const [workTab, setWorkTab] = useState<'tasks' | 'calendar'>('tasks')
  const [newGroupName, setNewGroupName] = useState('')
  const [newItemTitle, setNewItemTitle] = useState<Record<string, string>>({})
  const [subForm, setSubForm] = useState<Record<string, SubForm>>({})
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  // R&R 팀원 카드 끌기 — 끄는 카드 / 놓을 자리로 표시할 카드
  const [dragGroupId, setDragGroupId] = useState<string | null>(null)
  const [dragOverGroupId, setDragOverGroupId] = useState<string | null>(null)
  // R&R 항목(행) 끌기 — 같은 팀원 카드 안에서만, 고정(📌)끼리·일반끼리만 옮긴다. dropAt.before = 대상 행 위쪽에 놓기
  const [dragItem, setDragItem] = useState<{ id: string; groupId: string; pinned: boolean } | null>(null)
  const [itemDropAt, setItemDropAt] = useState<{ id: string; before: boolean } | null>(null)
  const [editGroupName, setEditGroupName] = useState('')
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [editItemTitle, setEditItemTitle] = useState('')
  const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(null)
  const [editSubForm, setEditSubForm] = useState<SubForm>(EMPTY_SUB_FORM)
  const [filterAuthor, setFilterAuthor] = useState('전체')
  const [filterType, setFilterType] = useState<'전체' | '업무기록' | '보고일정'>('전체')

  // ── 회의록 ────────────────────────────────────────────────────────────
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(null)
  const [meetingSearch, setMeetingSearch] = useState('')
  const [meetingFilter, setMeetingFilter] = useState<MeetingFilter>('전체')
  const [meetingMenuOpen, setMeetingMenuOpen] = useState(false)
  const [weeklyGroupExpanded, setWeeklyGroupExpanded] = useState(false)
  // 같은 날짜에 회의가 2건 이상일 때 열리는 작은 popover의 대상 날짜.
  const [dayPickerDate, setDayPickerDate] = useState<string | null>(null)
  // 팀 달력에서 업무가 3건 이상인 칸을 펼쳐 둔 대상("이름|날짜").
  const [expandedCalCell, setExpandedCalCell] = useState<string | null>(null)
  // 툴바의 "모두 펼치기" — 켜면 모든 칸의 업무를 다 보여준다.
  const [calExpandAll, setCalExpandAll] = useState(false)
  // 팀 달력 드래그앤드롭 — 끌고 있는 일정 id와, 지금 올라가 있는 칸("이름|날짜").
  const [calDragId, setCalDragId] = useState<string | null>(null)
  const [calDragOver, setCalDragOver] = useState<string | null>(null)
  // 팀 달력 이름 옆 색 점을 눌러 여는 색 고르기 대상 팀원 id, 그리고 "직접 고르기"에서 아직 적용 전인 색.
  const [colorPickerMemberId, setColorPickerMemberId] = useState<string | null>(null)
  const [customColorDraft, setCustomColorDraft] = useState('#4A8FD9')
  const mtNow = new Date()
  const [meetingYear, setMeetingYear] = useState(mtNow.getFullYear())
  const [meetingMonth, setMeetingMonth] = useState(mtNow.getMonth() + 1)
  // 결정·액션/메모는 지금 선택한 회의 것만 쓴다 — state엔 회의를 바꾼 직후(조회·캐시 반영 전) 직전 회의 항목이나,
  // 회의를 옮긴 뒤 도착한 저장 응답의 항목이 잠깐 남을 수 있어 회의 id로 걸러 낸다.
  const [meetingItemsAll, setMeetingItems] = useState<MeetingItem[]>([])
  const meetingItems = useMemo(() => meetingItemsAll.filter(i => i.meeting_id === selectedMeetingId), [meetingItemsAll, selectedMeetingId])
  const [meetingProgress, setMeetingProgress] = useState<MeetingProgress[]>([])
  // 회의를 옮길 때 직전 회의의 최신 값을 캐시에 남기려고 들고 있는 값(아래 회의 선택 effect의 정리 단계에서 읽는다).
  const meetingItemsRef = useRef(meetingItems)
  const meetingProgressRef = useRef(meetingProgress)
  useEffect(() => { meetingItemsRef.current = meetingItems; meetingProgressRef.current = meetingProgress })
  // 지금 화면의 결정·액션/팀원 메모가 서버에서 받아 실시간으로 맞추고 있는 회의(캐시만 그려 두고 아직 못 받았으면 null).
  const liveItemsMeetingRef = useRef<string | null>(null)
  const liveProgressMeetingRef = useRef<string | null>(null)
  const itemsLoadSeqRef = useRef(0)
  const progressLoadSeqRef = useRef(0)
  // 결정·액션/근태·계약 메모를 실제로 받아 둔(캐시 포함) 회의 — 이 회의가 아니면 빈 목록이어도 "없음" 대신 불러오는 중으로 그린다.
  const [itemsLoadedFor, setItemsLoadedFor] = useState<string | null>(null)
  // 결정·액션/메모 조회가 실패한 회의 — 받은 데이터가 없으면 무한 "불러오는 중" 대신 오류 안내 + 다시 시도.
  const [itemsErrorFor, setItemsErrorFor] = useState<string | null>(null)
  // 업무보고 표 — 팀원 칩 필터(null = 전체)와 접어 둔 팀원.
  const [reportMemberFilter, setReportMemberFilter] = useState<string | null>(null)
  const [collapsedReportMembers, setCollapsedReportMembers] = useState<Set<string>>(new Set())
  // 방금 "+ 새 회의"로 만든 회의 — 상세 화면 제목 칸에 바로 커서를 둔다.
  const [focusTitleMeetingId, setFocusTitleMeetingId] = useState<string | null>(null)
  // 표가 넓어서 회의 목록을 접고 상세를 넓게 볼 수 있게 한다(데스크톱).
  const [meetingListCollapsed, setMeetingListCollapsed] = useState(false)
  // 업무 > 팀 일정 캘린더에서 회의를 누르면 탭을 옮기지 않고 회의창(팝업)으로 연다 — 닫으면 보던 캘린더 그대로.
  const [meetingPopupOpen, setMeetingPopupOpen] = useState(false)
  // 개인 탭 내 업무달력에서 팀 미팅을 누르면 자유노트 오른쪽에 회의창을 나란히 띄운다(보면서 메모). 회의창(팝업)이 열리면 그쪽이 우선.
  const [meetingSideOpen, setMeetingSideOpen] = useState(false)
  // 고정 안건·오늘 안건 표의 열 너비 — 두 표가 같은 값을 써서 세로줄이 맞고, 이 브라우저에 기억해 둔다.
  const [agendaColWidths, setAgendaColWidths] = useState<ColWidths>(DEFAULT_COL_WIDTHS)
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem('hrm_agenda_col_widths') ?? 'null') as Partial<ColWidths> | null
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저 저장값은 마운트 뒤에만 읽을 수 있다(SSR 불일치 방지)
      if (saved) setAgendaColWidths({ ...DEFAULT_COL_WIDTHS, ...saved })
    } catch {}
  }, [])
  function changeAgendaColWidths(next: ColWidths) {
    setAgendaColWidths(next)
    try { window.localStorage.setItem('hrm_agenda_col_widths', JSON.stringify(next)) } catch {}
  }
  // 업무보고 표 열 너비 — 안건 표와 따로, 마찬가지로 모든 회의에 같은 값을 쓰고 이 브라우저에 기억해 둔다.
  const [reportColWidths, setReportColWidths] = useState<ColWidths>(DEFAULT_COL_WIDTHS)
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem('hrm_report_col_widths') ?? 'null') as Partial<ColWidths> | null
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저 저장값은 마운트 뒤에만 읽을 수 있다(SSR 불일치 방지)
      if (saved) setReportColWidths({ ...DEFAULT_COL_WIDTHS, ...saved })
    } catch {}
  }, [])
  function changeReportColWidths(next: ColWidths) {
    setReportColWidths(next)
    try { window.localStorage.setItem('hrm_report_col_widths', JSON.stringify(next)) } catch {}
  }
  // 회의창 박스 순서 — 팀 공용(team_log_settings). 팀장이 바꾸면 모든 팀원 회의창에 같은 순서로 보인다.
  const [meetingBlockOrder, setMeetingBlockOrder] = useState<MeetingBlock[]>([])
  // 팀장이 만든 박스 목록(팀 공용 'custom_meeting_blocks') — 삭제한 박스도 removed_on을 달고 남아 있어 지난 회의엔 계속 보인다.
  const [customBlocks, setCustomBlocks] = useState<CustomMeetingBlock[]>([])
  const meetingBlocks = normalizeBlockOrder(meetingBlockOrder, customBlocks)
  // 박스 추가 입력칸(어느 박스 아래에 넣을지, 맨 아래면 '__end') / 이름 바꾸는 중인 박스 id
  const [addingBlockAfter, setAddingBlockAfter] = useState<string | null>(null)
  const [renamingBlock, setRenamingBlock] = useState<string | null>(null)
  const [blockDrag, setBlockDrag] = useState<MeetingBlock | null>(null)
  const [blockDropAt, setBlockDropAt] = useState<{ key: MeetingBlock; after: boolean } | null>(null)
  // 박스를 끄는 동안 마우스가 회의창 위/아래 끝 가까이 가면 저절로 스크롤한다(끌기 중엔 휠이 안 먹어서
  // 맨 아래 박스를 위로 못 올리던 문제). 스크롤 대상은 손잡이를 감싼 가장 가까운 스크롤 상자.
  const blockDragScrollRef = useRef<HTMLElement | null>(null)
  const blockDropAtRef = useRef<{ key: MeetingBlock; after: boolean } | null>(null)
  useEffect(() => {
    if (!blockDrag) return
    const el = blockDragScrollRef.current
    if (!el) return
    const isPage = el === document.scrollingElement
    let y = -1
    let raf = 0
    let last = performance.now()
    // 놓을 자리는 회의창 전체에서 정한다(capture 단계) — 박스 사이 빈 틈·표 안·회의창 머리 어디에 있어도
    // '놓기 불가'가 뜨지 않게 하고, 표 안의 다른 끌기 처리(행 순서 등)가 끼어들지 않게 막는다.
    // 마우스 아래 줄 기준 가장 가까운 박스: 그 박스의 위/아래 절반으로 앞/뒤를 정한다.
    const onOver = (e: DragEvent) => {
      y = e.clientY
      e.preventDefault()
      e.stopPropagation()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
      const boxes = [...el.querySelectorAll<HTMLElement>('[data-meeting-block]')]
      if (boxes.length === 0) return
      let hit = boxes[boxes.length - 1]
      for (const b of boxes) { if (e.clientY < b.getBoundingClientRect().bottom) { hit = b; break } }
      const r = hit.getBoundingClientRect()
      const next = { key: hit.dataset.meetingBlock!, after: e.clientY > r.top + r.height / 2 }
      const cur = blockDropAtRef.current
      if (cur?.key !== next.key || cur.after !== next.after) { blockDropAtRef.current = next; setBlockDropAt(next) }
    }
    const onDrop = (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const at = blockDropAtRef.current
      if (at) dropMeetingBlock(at.key, at.after)
    }
    const tick = (now: number) => {
      // 화면 갱신 속도와 무관하게 시간 기준으로 움직인다(지난 프레임 이후 흐른 시간, 최대 0.1초).
      const dt = Math.min(100, Math.max(0, now - last))
      last = now
      const top = isPage ? 0 : el.getBoundingClientRect().top
      const bottom = isPage ? window.innerHeight : el.getBoundingClientRect().bottom
      const zone = 90
      if (y >= 0) {
        // 끝에 가까울수록 빠르게(초당 최대 1,800px), 상자 밖으로 나가도 그 방향으로 계속
        const depth = y < top + zone ? -(top + zone - y) : y > bottom - zone ? y - (bottom - zone) : 0
        if (depth) el.scrollTop += Math.sign(depth) * Math.min(1800, 200 + Math.abs(depth) * 18) * dt / 1000
      }
      raf = requestAnimationFrame(tick)
    }
    document.addEventListener('dragover', onOver, true)
    document.addEventListener('drop', onDrop, true)
    raf = requestAnimationFrame(tick)
    return () => {
      document.removeEventListener('dragover', onOver, true)
      document.removeEventListener('drop', onDrop, true)
      cancelAnimationFrame(raf)
      blockDropAtRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 끄는 동안 박스 순서는 바뀌지 않는다(끌기 시작 시점의 dropMeetingBlock이면 충분)
  }, [blockDrag])
  async function saveTeamSetting(key: string, value: unknown) {
    const res = await fetch('/api/team-settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, value }) }).catch(() => null)
    return !!res?.ok
  }
  async function changeMeetingBlocks(next: MeetingBlock[]) {
    const before = meetingBlockOrder
    setMeetingBlockOrder(next)
    if (!(await saveTeamSetting('meeting_block_order', next))) { setMeetingBlockOrder(before); alert('박스 순서를 저장하지 못했습니다. 다시 시도해 주세요.') }
  }
  // 팀장이 만든 박스 목록 저장 — 실패하면 화면을 되돌린다.
  async function saveCustomBlocks(next: CustomMeetingBlock[]) {
    const before = customBlocks
    setCustomBlocks(next)
    if (await saveTeamSetting('custom_meeting_blocks', next)) return true
    setCustomBlocks(before)
    alert('박스를 저장하지 못했습니다. 다시 시도해 주세요.')
    return false
  }
  // 새 박스 — 지금 보고 있는 회의(meetingDate)부터 보인다. afterKey 박스 바로 아래에 끼운다.
  async function addCustomBlock(v: BlockEditorValue, afterKey: string | null, meetingDate: string) {
    const block: CustomMeetingBlock = { id: newCustomBlockId(), ...v, created_on: meetingDate, removed_on: null }
    const order = insertBlockAfter(meetingBlocks, customBlockKey(block.id), afterKey)
    if (!(await saveCustomBlocks([...customBlocks, block]))) return
    await changeMeetingBlocks(order)
  }
  // 아이콘·이름·캡처·칸 수정. 2칸→1칸으로 줄여도 둘째 칸 카드는 지우지 않는다(카드가 있는 회의엔 둘째 칸이 남아 보임).
  async function updateCustomBlock(id: string, v: BlockEditorValue) {
    const cur = customBlocks.find(b => b.id === id)
    if (!cur) return
    await saveCustomBlocks(customBlocks.map(b => b.id === id ? { ...b, ...v } : b))
  }
  // 삭제 = 이 회의부터 안 보이게(removed_on). 카드는 지우지 않아서, 카드가 있는 회의엔 계속 남는다.
  // 만든 회의에서 바로 지우고 어디에도 카드가 없으면 목록에서 아예 뺀다.
  async function removeCustomBlock(id: string, meetingDate: string, hasItemsHere: boolean) {
    const cur = customBlocks.find(b => b.id === id)
    if (!cur) return
    const msg = hasItemsHere
      ? `"${cur.label}" 박스를 다음 회의부터 없앨까요?
이 회의에 쓴 카드는 지난 기록으로 남습니다.`
      : `"${cur.label}" 박스를 이 회의부터 없앨까요?
카드가 있는 지난 회의에는 그대로 남습니다.`
    if (!confirm(msg)) return
    // 카드가 있는 회의에선 그 회의엔 남기고 다음 날짜부터 숨긴다.
    const removedOn = hasItemsHere ? nextDay(meetingDate) : meetingDate
    if (removedOn <= cur.created_on) await saveCustomBlocks(customBlocks.filter(b => b.id !== id))
    else await saveCustomBlocks(customBlocks.map(b => b.id === id ? { ...b, removed_on: removedOn } : b))
  }
  // 업무보고 팀원 순서 — 팀 공용(member id 목록). 팀장이 이름 칩을 끌어 바꾼다. 목록에 없는 팀원(새로 온 사람)은 뒤에 원래 순서로 붙는다.
  const [reportMemberOrder, setReportMemberOrder] = useState<string[]>([])
  const [memberChipDrag, setMemberChipDrag] = useState<string | null>(null)
  const [memberChipDropAt, setMemberChipDropAt] = useState<{ id: string; after: boolean } | null>(null)
  async function dropMemberChip(currentIds: string[], target: string, after: boolean) {
    const moving = memberChipDrag
    setMemberChipDrag(null)
    setMemberChipDropAt(null)
    if (!moving || moving === target) return
    const rest = currentIds.filter(id => id !== moving)
    const at = rest.indexOf(target) + (after ? 1 : 0)
    const next = [...rest.slice(0, at), moving, ...rest.slice(at)]
    if (next.join() === currentIds.join()) return
    const before = reportMemberOrder
    setReportMemberOrder(next)
    if (!(await saveTeamSetting('report_member_order', next))) { setReportMemberOrder(before); alert('팀원 순서를 저장하지 못했습니다. 다시 시도해 주세요.') }
  }
  function dropMeetingBlock(target: MeetingBlock, after: boolean) {
    const moving = blockDrag
    setBlockDrag(null)
    setBlockDropAt(null)
    if (!moving || moving === target) return
    const rest = meetingBlocks.filter(k => k !== moving)
    const at = rest.indexOf(target) + (after ? 1 : 0)
    const next = [...rest.slice(0, at), moving, ...rest.slice(at)]
    if (next.join() !== meetingBlocks.join()) void changeMeetingBlocks(next)
  }
  // 회의 상세를 보고 있는 중인지(회의록 탭이든 회의창이든) — 표 데이터·칸 잠금·빈 회의 정리가 이 기준으로 움직인다.
  const meetingSideActive = section === 'personal' && meetingSideOpen && !meetingPopupOpen
  const meetingViewActive = section === 'meetings' || meetingPopupOpen || meetingSideActive
  // 회의창을 열 때마다 팀 공용 순서(박스·업무보고 팀원)를 다시 받는다(팀장이 그사이 바꿨을 수 있다).
  useEffect(() => {
    if (!meetingViewActive) return
    let cancelled = false
    const get = async (key: string) => {
      const res = await fetch(`/api/team-settings?key=${key}`).catch(() => null)
      const json = res?.ok ? await res.json().catch(() => null) as { value?: unknown } | null : null
      return cancelled ? null : json?.value ?? null
    }
    void get('meeting_block_order').then(v => { if (Array.isArray(v)) setMeetingBlockOrder(v.filter((k): k is string => typeof k === 'string')) })
    void get('custom_meeting_blocks').then(v => { if (v) setCustomBlocks(parseCustomBlocks(v)) })
    void get('report_member_order').then(v => { if (Array.isArray(v)) setReportMemberOrder(v.filter((id): id is string => typeof id === 'string')) })
    return () => { cancelled = true }
  }, [meetingViewActive])
  const [showPrevMeeting, setShowPrevMeeting] = useState(false)
  const [prevMeetingItemsAll, setPrevMeetingItems] = useState<MeetingItem[]>([])
  // 지난 팀장 코멘트(팀원별 가장 최근 것) — 어느 회의 기준으로 받은 것인지 함께 둬서 다른 회의 것은 그리지 않는다.
  const [prevComments, setPrevComments] = useState<{ forMeeting: string | null; rows: PrevComment[] }>({ forMeeting: null, rows: [] })
  const prevCommentsSeqRef = useRef(0)
  const [newDecisionText, setNewDecisionText] = useState('')
  const [newActionText, setNewActionText] = useState('')
  const [newActionOwners, setNewActionOwners] = useState<string[]>([])
  const [newActionDue, setNewActionDue] = useState('')
  const [memoComposers, setMemoComposers] = useState<Partial<Record<MemoKind, MemoComposer>>>({})
  const patchComposer = (kind: MemoKind, fn: (c: MemoComposer) => MemoComposer) => setMemoComposers(prev => ({ ...prev, [kind]: fn(prev[kind] ?? EMPTY_MEMO_COMPOSER) }))

  // ── 일정 ──────────────────────────────────────────────────────────────
  const [events, setEvents] = useState<ScheduleEvent[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [newMemberName, setNewMemberName] = useState('')
  // 회의 참석자(team_log_members)와 프로필 카드(members)는 서로 다른 테이블이라 id가
  // 안 맞는다 — 이름으로만 매칭해서 아바타/프로필카드를 붙인다.
  // profileMembers: 입사 예정자 포함 전체(이름 찾기·생일·입사일 달력용), activeProfileMembers: 오늘 기준 입사자(연상퀴즈 등 참여 명단)
  const { allMembers: profileMembers, members: activeProfileMembers } = useMembers()
  // 연상퀴즈 자동 진행(1시간 넘게 안 오는 차례 넘기기·평일 10시 자동 시작) — 켜 둔 아무 화면이 챙긴다
  const quizMemberNames = useMemo(() => activeProfileMembers.map(m => m.name), [activeProfileMembers])
  useQuizAutomation(quizMemberNames, quizEnabled && quizMemberNames.length > 0)
  // 이름이 안 맞으면(트림 안 된 공백, 아직 프로필이 안 만들어진 신규 참석자 등) 매칭이 실패해서
  // undefined가 넘어가고, Avatar는 이름도 못 얻어 사진 대신 물음표(?)를 그린다. 매칭 실패해도
  // 최소한 참석자 이름으로 이니셜 아바타는 뜨도록 항상 표시 가능한 값을 돌려준다.
  const profileMemberByName = (name: string) => {
    const found = profileMembers.find(pm => pm.name.trim() === name.trim())
    if (found) return found
    return { id: '', name, nickname: null, role: 'member' as const, color_key: name.charCodeAt(0) % 8, position: null, hired_at: null, birthday: null, gives: null, needs: null, avatar_url: null }
  }
  const { me: currentMember } = useCurrentMember()
  const now = new Date()
  const [calYear, setCalYear] = useState(now.getFullYear())
  const [calMonthNum, setCalMonthNum] = useState(now.getMonth() + 1)
  // 개인업무 탭 — 팀 달력(calYear/calMonthNum)과 따로 움직이는 "내 달력" 전용 월 상태.
  const [myCalYear, setMyCalYear] = useState(now.getFullYear())
  const [myCalMonthNum, setMyCalMonthNum] = useState(now.getMonth() + 1)
  // 토글 기본값 = 이번 주만 — 다시 누르면 달력 전체(월 보기)로 펼친다.
  const [myCalWeekOnly, setMyCalWeekOnly] = useState(true)
  const [myNotes, setMyNotes] = useState<PersonalNote[]>([])
  const [myNotesLoaded, setMyNotesLoaded] = useState(false)
  const [draft, setDraft] = useState<EventDraft | null>(null)
  const [selectedMember, setSelectedMember] = useState<string | null>(null)
  const [showMemberManager, setShowMemberManager] = useState(false)
  const [familyDays, setFamilyDays] = useState<FamilyDay[]>([])
  const [showFamilyDayManager, setShowFamilyDayManager] = useState(false)
  const [showLeaveMenu, setShowLeaveMenu] = useState(false)
  const [familyDayInput, setFamilyDayInput] = useState('')
  const [familyDayError, setFamilyDayError] = useState('')
  // 커뮤니티데이 — 매월 마지막 주 목요일이 기본, 날짜를 옮긴 달만 서버에 남는다('YYYY-MM' → 날짜).
  const [communityMoved, setCommunityMoved] = useState<Record<string, string>>({})
  // 패밀리데이·커뮤니티데이 날짜 옮기기(팀장만) — 끄는 중인 날과 놓을 날짜 칸.
  const [offDayDrag, setOffDayDrag] = useState<{ kind: 'family'; id: string } | { kind: 'community'; month: string } | null>(null)
  const [offDayDropDs, setOffDayDropDs] = useState<string | null>(null)
  const [showCommunityManager, setShowCommunityManager] = useState(false)
  const [holidays, setHolidays] = useState<Holiday[]>([])
  const [showHolidayManager, setShowHolidayManager] = useState(false)
  const [holidayDateInput, setHolidayDateInput] = useState('')
  const [holidayNameInput, setHolidayNameInput] = useState('')
  const [holidayError, setHolidayError] = useState('')

  // ── 업무/회의록 → 일정 연동 (호버 후 S 단축키, 또는 📅 버튼) ──────────
  // 호버 대상은 S 단축키에서만 읽고 화면엔 안 그리므로 state가 아니라 ref로 둔다 — state였을 땐
  // 항목 위로 마우스가 지나갈 때마다 이 3천 줄짜리 페이지 전체가 다시 렌더링됐다.
  const hoveredKeyRef = useRef<string | null>(null)
  const setHoveredKey = (key: string | null) => { hoveredKeyRef.current = key }
  const [flash, setFlash] = useState('')
  // 모달 위에서도 보여야 하는 토스트라 loadError 배너 대신 이걸 씀.
  // tone만 최소로 얹은 것 — 기존 flash 렌더/타이머 로직은 그대로 재사용.
  const [flashTone, setFlashTone] = useState<'success' | 'error'>('success')
  function showFlash(text: string, tone: 'success' | 'error' = 'success') {
    setFlashTone(tone)
    setFlash(text)
  }

  // ── 상단 전역 검색 (회의록 + 일정) ────────────────────────────────────
  const [globalSearch, setGlobalSearch] = useState('')
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false)

  useEffect(() => {
    loadAll()
    prefetchScheduleTags() // 일정 창 태그 목록을 미리 받아 둔다(창을 열 때 기다림 없이)

    // 캘린더/회의록 월 초기값은 컴포넌트 로드 시점엔 클라이언트 시계로 일단 추측해뒀는데
    // (연/월 useState 초기화는 비동기 fetch를 기다릴 수 없어서), 서버 날짜가 도착하면 그 추측이
    // 맞는지 다시 확인해서 어긋나면 바로잡는다. PC 시계/타임존이 서버와 다른 팀원이 있어도
    // "오늘"이 다르게 잡히지 않도록 하기 위함.
    ;(async () => {
      const supabase = createClient()
      const { data } = await rpcTodayDate()
      const today = data as string | null
      if (!today) return
      setServerToday(today)
      const [y, m] = today.split('-').map(Number)
      if (y && m) {
        setCalYear(y); setCalMonthNum(m)
        setMeetingYear(y); setMeetingMonth(m)
      }
    })()

    // 새로고침해도 보던 탭 그대로 — 없거나 잘못된 값이면 기본값(일상) 유지.
    // sessionStorage라 같은 브라우저 탭의 새로고침에만 남고, 새 탭·새 창으로 들어오면 항상 일상에서 시작한다.
    // (예전엔 localStorage라 기기마다 마지막에 본 탭(R&R·요약 등)으로 열렸다)
    try {
      window.localStorage.removeItem(SECTION_STORAGE_KEY) // 예전 저장값 정리
      const saved = window.sessionStorage.getItem(SECTION_STORAGE_KEY)
      if (isSection(saved)) { replaceHistoryRef.current = true; setSection(saved === 'meetings' ? 'schedule' : saved) }
      const savedWorkTab = window.sessionStorage.getItem(WORK_TAB_STORAGE_KEY)
      if (savedWorkTab === 'tasks' || savedWorkTab === 'calendar') setWorkTab(savedWorkTab)
    } catch {
      // 저장소 접근 불가(시크릿 모드 등)는 조용히 무시 — 매번 일상 탭으로 시작하는 정도의 불편함일 뿐.
    }
  }, [])

  // 업무용 팀원 목록(team_log_members)은 프로필 멤버 추가 시 DB가 자동으로 맞춰 준다(supabase/sync_members.sql).
  // 이 화면은 처음에 한 번만 불러오므로, 업무 탭·회의창에 들어갈 때 다시 받아 새 팀원이 새로고침 없이 보이게 한다.
  const workAreaActive = section === 'schedule' || section === 'work' || meetingPopupOpen || meetingSideActive
  useEffect(() => {
    if (!workAreaActive) return
    let active = true
    fetch('/api/members').then(r => r.json()).then(j => { if (active && j.ok) setMembers(j.members) }).catch(() => {})
    return () => { active = false }
  }, [workAreaActive])

  // ── 브라우저 뒤로가기 ── 탭(섹션) 이동을 브라우저 기록에 남겨, 뒤로가기/앞으로가기로 직전 탭을 오가게 한다.
  // 예전엔 기록이 없어 연상퀴즈 등에서 뒤로가기를 누르면 직전 탭이 아니라 앱 밖으로 나가거나 아무 일도 없었다.
  // Next 라우터가 쓰는 history.state 값은 그대로 두고 hrmSection만 덧붙인다(같은 주소라 페이지 이동은 없음).
  const replaceHistoryRef = useRef(false) // 새로고침 복원처럼 기록을 쌓지 않고 바꾸기만 할 때
  const fromPopRef = useRef(false) // 뒤로가기로 바뀐 탭이면 다시 쌓지 않는다
  const historySectionRef = useRef<Section | null>(null)
  useEffect(() => {
    const st = { ...(window.history.state ?? {}), hrmSection: section }
    if (fromPopRef.current) { fromPopRef.current = false }
    else if (historySectionRef.current === null || replaceHistoryRef.current) { replaceHistoryRef.current = false; window.history.replaceState(st, '') }
    else if (historySectionRef.current !== section) window.history.pushState(st, '')
    historySectionRef.current = section
  }, [section])
  useEffect(() => {
    function onPop(e: PopStateEvent) {
      const s = (e.state as { hrmSection?: string } | null)?.hrmSection ?? null
      if (!isSection(s)) return
      fromPopRef.current = true
      setMeetingPopupOpen(false)
      setSection(s)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    try {
      window.sessionStorage.setItem(SECTION_STORAGE_KEY, section)
    } catch {
      // 위와 동일한 이유로 무시.
    }
  }, [section])
  useEffect(() => {
    try { window.sessionStorage.setItem(WORK_TAB_STORAGE_KEY, workTab) } catch {}
  }, [workTab])

  // meetings는 API에서 (날짜 desc, 생성 desc)로 정렬돼 오므로 바로 다음 원소가 직전 회의다.
  // 월 필터(filteredMeetings)가 아니라 전체 목록에서 찾기 때문에 달이 바뀌어도 이어진다.
  const previousMeetingPool = meetingSeriesPool(meetings)
  const selectedIdx = selectedMeetingId ? previousMeetingPool.findIndex(m => m.id === selectedMeetingId) : -1
  const previousMeeting = selectedIdx >= 0 ? previousMeetingPool[selectedIdx + 1] ?? null : null
  const previousMeetingId = previousMeeting?.id ?? null
  // 회의를 빨리 옮기면 다른 회의의 "직전 회의" 응답이 늦게 도착할 수 있다 — 지금 직전 회의 것만 쓴다.
  const prevMeetingItems = prevMeetingItemsAll.filter(i => i.meeting_id === previousMeetingId)

  useEffect(() => {
    // 기억해 둔 데이터가 최근 것이면 먼저 그린다 — 바로 아래 load가 최신으로 맞춘다. 없거나 오래됐으면 비워 둔다
    // (예전엔 그대로 둬서 직전에 보던 다른 회의의 결정·액션이 조회가 끝날 때까지 남아 보였다).
    liveItemsMeetingRef.current = null
    liveProgressMeetingRef.current = null
    if (selectedMeetingId) {
      const ci = isMeetingPartFresh('items', selectedMeetingId) ? meetingItemsCache.get(selectedMeetingId) : undefined
      const cp = isMeetingPartFresh('progress', selectedMeetingId) ? meetingProgressCache.get(selectedMeetingId) : undefined
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 캐시를 즉시 그려 회의창이 바로 열리게 한다
      setMeetingItems(ci ?? [])
      setMeetingProgress(cp ?? [])
      // 캐시도 없으면 조회가 끝날 때까지 "기록이 없습니다" 대신 불러오는 중으로 둔다.
      setItemsLoadedFor(ci ? selectedMeetingId : null)
    }
    loadMeetingItems(selectedMeetingId, true)
    loadMeetingProgress(selectedMeetingId, true)
    if (!selectedMeetingId) return
    const mid = selectedMeetingId
    // 결정사항/액션아이템/팀원별 진행사항은 다른 사람이 같은 회의를 열어두고 있어도 새로고침 없이는
    // 안 보였다. 두 테이블 변경을 모두 구독해 그 자리에서 다시 불러온다.
    const supabase = createClient()
    const channel = supabase
      .channel(`meeting-items-changes-${selectedMeetingId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_log_meeting_items', filter: `meeting_id=eq.${selectedMeetingId}` }, () => loadMeetingItems(selectedMeetingId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_log_meeting_progress', filter: `meeting_id=eq.${selectedMeetingId}` }, () => loadMeetingProgress(selectedMeetingId))
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
      // 다른 회의로 옮기는 순간까지는 실시간으로 맞춰 둔 값이다 — 내가 방금 고친 내용까지 캐시에 남겨, 다시 열 때
      // 수정 전 값이 보이지 않게 한다. 서버에서 한 번도 못 받았으면(캐시만 그린 상태) 남기지 않는다.
      if (liveItemsMeetingRef.current === mid) { putMeetingPart('items', mid, meetingItemsRef.current); bumpMeetingGen('items', mid) }
      if (liveProgressMeetingRef.current === mid) { putMeetingPart('progress', mid, meetingProgressRef.current); bumpMeetingGen('progress', mid) }
    }
  }, [selectedMeetingId])

  useEffect(() => {
    loadPrevMeetingItems(showPrevMeeting ? previousMeetingId : null)
  }, [showPrevMeeting, previousMeetingId])

  // 지난 팀장 코멘트 — 회의를 열 때마다 이 회의보다 앞선 회의들에서 팀원별 가장 최근 코멘트를 받는다.
  useEffect(() => {
    const mid = selectedMeetingId
    const seq = ++prevCommentsSeqRef.current
    if (!mid) return
    fetch(`/api/meeting-progress?latest_comments_before=${mid}`)
      .then(r => r.json())
      .then(j => {
        if (seq !== prevCommentsSeqRef.current || mid !== selectedMeetingIdRef.current || !j?.ok) return
        setPrevComments({ forMeeting: mid, rows: j.comments as PrevComment[] })
      })
      .catch(() => {})
  }, [selectedMeetingId])

  // 회의창 캐시 무효화 — 열려 있지 않은 회의는 회의별 실시간 구독이 없어 남이 고친 내용이 캐시에 안 들어온다.
  // 회의 데이터가 바뀌었다는 신호만 받아 그 회의 캐시를 오래된 것으로 표시해, 다음에 열 때 수정 전 내용을 먼저
  // 그리지 않고 평소처럼 조회하게 한다(지금 보고 있는 회의는 화면 state가 따로 실시간으로 맞춰지므로 영향 없음).
  useEffect(() => {
    const supabase = createClient()
    let active = true
    const meetingIdOf = (p: { new: Record<string, unknown>; old: Record<string, unknown> }) =>
      ((p.new?.meeting_id ?? p.old?.meeting_id) as string | undefined) || undefined
    const channel = supabase
      .channel(`meeting-cache-invalidate-${Math.random().toString(36).slice(2)}`) /* 구독마다 새 이름(같은 이름이면 지우는 중인 예전 채널을 돌려받아 실시간이 끊김) */
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_log_meeting_items' }, p => invalidateMeetingPart('items', meetingIdOf(p)))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_log_meeting_progress' }, p => invalidateMeetingPart('progress', meetingIdOf(p)))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_log_report_updates' }, p => invalidateReportCache(meetingIdOf(p)))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_log_report_items' }, () => invalidateReportCache())
      // 연결돼 있는 동안만 캐시를 믿는다. 끊기거나 다시 붙을 때마다(그사이 놓친 신호가 있을 수 있다) 캐시를 전부 무효로 한다.
      .subscribe(status => {
        if (!active) return // 정리된 채널의 늦은 CLOSED 알림이 새 채널 상태를 덮지 않게
        setMeetingCacheTrusted(status === 'SUBSCRIBED')
        invalidateMeetingPart('items')
        invalidateMeetingPart('progress')
        invalidateReportCache()
      })
    return () => {
      active = false
      setMeetingCacheTrusted(false)
      supabase.removeChannel(channel)
    }
  }, [])

  // 홈 진입 시 이번 주 회의를 뒤에서 미리 받아 둔다 — 회의창을 처음 열어도 캐시로 바로 그리게. 첫 화면 조회와
  // 겹치지 않게 브라우저가 한가할 때 시작하고, 오늘 → 다가올 회의 → 지난 회의 순으로 최대 WEEK_PREFETCH_LIMIT개를
  // 한 회의씩 차례로 받는다. 탭에 다시 돌아오면 그사이 오래된 것만 다시 받는다(최근 것은 prefetchMeeting이 건너뜀).
  // 회의 목록은 아래 meetingsRef(안건 baseline용 미러)를 같이 쓴다.
  const hasMeetings = meetings.length > 0
  useEffect(() => {
    if (!serverToday || !hasMeetings) return
    const today = serverToday
    let cancelled = false
    let handle: number | null = null
    const run = async () => {
      const monday = startOfWeek(parseISO(today))
      const sunday = new Date(monday)
      sunday.setDate(monday.getDate() + 6)
      const from = dateStr(monday), to = dateStr(sunday)
      const rank = (d: string) => (d < today ? 1 : 0)
      const targets = meetingsRef.current
        .filter(m => m.meeting_date >= from && m.meeting_date <= to && m.title !== UNTITLED_MEETING)
        .sort((a, b) => rank(a.meeting_date) - rank(b.meeting_date)
          || (rank(a.meeting_date) ? b.meeting_date.localeCompare(a.meeting_date) : a.meeting_date.localeCompare(b.meeting_date)))
        .slice(0, WEEK_PREFETCH_LIMIT)
      for (const m of targets) {
        if (cancelled || document.visibilityState !== 'visible') return
        await prefetchMeeting(m)
      }
    }
    const schedule = () => {
      if (handle !== null) return
      const go = () => { handle = null; void run() }
      handle = typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(go, { timeout: 3000 }) : window.setTimeout(go, 1500)
    }
    const onVisible = () => { if (document.visibilityState === 'visible') schedule() }
    schedule()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      if (handle !== null) {
        if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(handle)
        else window.clearTimeout(handle)
      }
    }
  }, [serverToday, hasMeetings])


  // 안건 표·업무보고 표 — 회의록 탭에서 보고 있는 회의 기준(다른 탭에선 불러오지도, 실시간 구독하지도 않는다).
  // 행 표시가 회의 날짜 기준이라 저장된 날짜가 바뀌면 다시 불러온다.
  const reportMeetingId = meetingViewActive ? selectedMeetingId : null
  const workReport = useWorkReport(reportMeetingId, meetings.find(m => m.id === reportMeetingId)?.meeting_date ?? null, {
    onError: message => showFlash(message, 'error'),
    onUnauthorized: () => router.push('/login'),
    // 안건 담당자를 바꿔 미완료 액션·일정 담당자도 서버에서 옮겨졌다 — 이 화면의 액션/일정을 다시 맞춘다.
    onActionsMoved: count => {
      showFlash(`이 안건의 미완료 액션 ${count}건과 일정 담당자도 함께 바꿨습니다`)
      void loadMeetingItems(selectedMeetingIdRef.current)
      void reloadEvents()
    },
  })
  const selectedMeetingIdRef = useRef(selectedMeetingId)
  useEffect(() => { selectedMeetingIdRef.current = selectedMeetingId }, [selectedMeetingId])
  // 칸 잠금 콜백(onReleased/onLost)은 렌더 때가 아니라 나중에 불리므로 최신 훅 값을 ref로 읽는다.
  const workReportRef = useRef(workReport)
  useEffect(() => { workReportRef.current = workReport })
  // 업무보고/안건 행 → 이번 회의 결정사항/액션아이템. 액션 담당자는 표가 정해 준다(업무보고는 그 행의 팀원,
  // 안건은 입력줄에서 고른 사람). 일정 자동 연동은 addMeetingItem이 처리.
  function addLinkedMeetingItem(item: ReportItem, kind: 'decision' | 'action', content: string, dueDate: string, owner: string) {
    return addMeetingItem(kind, content, kind === 'action' ? owner : '', dueDate, null, item.id)
  }

  // 결정사항/액션 목록에서 업무보고 행에서 온 항목 옆에 그 업무명을 붙인다.
  const reportTitleById = (id: string | null | undefined) => (id ? workReport.items.find(i => i.id === id)?.title : undefined) || null
  const reportSourceById = (id: string | null | undefined) => (workReport.items.find(i => i.id === id)?.kind === 'agenda' ? '안건 표에서 등록' : '업무보고에서 등록')
  const linkedMeetingItems: LinkedMeetingItem[] = meetingItems
    .flatMap(i => (i.kind === 'decision' || i.kind === 'action') && i.report_item_id
      ? [{ id: i.id, kind: i.kind, content: i.content, owner: i.owner, due_date: i.due_date, done: i.done, report_item_id: i.report_item_id }]
      : [])

  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(''), 2200)
    return () => clearTimeout(t)
  }, [flash])

  useEffect(() => {
    if (activeProfileMembers.length === 0) return
    try { localStorage.setItem('hrm_dg_members', JSON.stringify(activeProfileMembers.map(m => m.name))) } catch {}
  }, [activeProfileMembers])

  // 연상퀴즈(iframe, /drawing-game.html)는 같은 출처라 대시보드의 Supabase 연결(로그인 세션 포함)을
  // window.__hrmQuiz로 그대로 빌려 쓴다 — 그 파일에 주소·키·토큰을 따로 두지 않는다.
  // 예전 방식(토큰을 localStorage로 넘김)의 흔적은 지운다.
  useEffect(() => {
    try { localStorage.removeItem('hrm_dg_session'); localStorage.removeItem('hrm_dg_me') } catch {}
    if (!currentMember) return
    const w = window as unknown as { __hrmQuiz?: { supabase: ReturnType<typeof createClient>; me: string } }
    w.__hrmQuiz = { supabase: createClient(), me: currentMember.name }
    return () => { delete w.__hrmQuiz }
  }, [currentMember])

  // 퀴즈 실시간 채널은 대시보드 연결에 붙는다 — 퀴즈 화면을 벗어나면 남은 채널을 정리한다(iframe 쪽 정리의 안전망).
  useEffect(() => {
    if (section === 'quiz' || quizOpen) return
    const supabase = createClient()
    for (const ch of supabase.getChannels()) {
      if (ch.topic.includes('quiz-game-sync-')) void supabase.removeChannel(ch)
    }
  }, [section, quizOpen])

  async function loadAll() {
    try {
      const [treeRes, meetingsRes, scheduleRes, membersRes, familyDaysRes, holidaysRes, communityRes] = await Promise.all([
        fetch('/api/tree'), fetch('/api/meetings'),
        fetch('/api/schedule'), fetch('/api/members'), fetch('/api/family-days'), fetch('/api/holidays'),
        fetch('/api/community-days').catch(() => null),
      ])
      if (treeRes.status === 401) { router.push('/login'); return }
      const [treeJson, meetingsJson, scheduleJson, membersJson, familyDaysJson, holidaysJson] = await Promise.all([
        treeRes.json(), meetingsRes.json(), scheduleRes.json(), membersRes.json(), familyDaysRes.json(), holidaysRes.json(),
      ])
      if (!treeJson.ok) { setLoadError(treeJson.error ?? '불러오기 실패'); setLoaded(true); return }
      setGroups(treeJson.groups)
      if (meetingsJson.ok) {
        setMeetings(meetingsJson.meetings)
      }
      if (scheduleJson.ok) setEvents(scheduleJson.events)
      if (membersJson.ok) setMembers(membersJson.members)
      if (familyDaysJson.ok) setFamilyDays(familyDaysJson.days)
      if (holidaysJson.ok) setHolidays(holidaysJson.holidays)
      // 커뮤니티데이 옮긴 날짜 — 못 받아도 기본(마지막 주 목요일)으로 보이면 되니 화면 전체를 막지 않는다.
      const communityJson = communityRes ? await communityRes.json().catch(() => null) : null
      if (communityJson?.ok) setCommunityMoved(communityJson.moved)
      setLoaded(true)
    } catch {
      setLoadError('네트워크 오류')
      setLoaded(true)
    }
  }

  function unauthorizedGuard(res: Response) {
    if (res.status === 401) { router.push('/login'); return true }
    return false
  }

  async function handleLogout() {
    const supabase = createClient()
    purgeDrafts(null) // 팀 진단 임시 저장은 이 브라우저에만 있어 로그아웃 때 지운다(다음 사람에게 보이지 않게)
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  async function handleChangePassword() {
    const next = prompt('새 비밀번호를 입력하세요 (6자 이상)')
    if (!next) return
    if (next.length < 6) { alert('6자 이상으로 입력해주세요.'); return }
    const supabase = createClient()
    const { error } = await supabase.auth.updateUser({ password: next })
    alert(error ? '변경 실패: ' + error.message : '비밀번호가 변경되었습니다.')
  }

  // ── 업무: 그룹 ────────────────────────────────────────────────────────
  async function handleAddGroup(e: React.FormEvent) {
    e.preventDefault()
    if (!newGroupName.trim()) return
    const color = GROUP_COLORS[groups.length % GROUP_COLORS.length]
    const res = await fetch('/api/groups', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: newGroupName.trim(), color }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) { setGroups(prev => [...prev, json.group]); setNewGroupName('') }
  }

  function startEditGroup(g: Group) { setEditingGroupId(g.id); setEditGroupName(g.name) }

  async function saveEditGroup(id: string) {
    const name = editGroupName.trim()
    setEditingGroupId(null)
    if (!name) return
    const res = await fetch('/api/groups', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, name }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) setGroups(prev => prev.map(g => g.id === id ? { ...g, name: json.group.name } : g))
  }

  async function deleteGroup(g: Group) {
    if (!confirm(`"${g.name}" 그룹을 삭제할까요? 안의 항목/기록도 모두 삭제됩니다.`)) return
    const res = await fetch('/api/groups', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: g.id }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) {
      setGroups(prev => prev.filter(x => x.id !== g.id))
      if (activeGroupId === g.id) setActiveGroupId(null)
    }
  }

  // 팀원(그룹) 카드 순서 바꾸기 — 머리줄 ⠿를 끌어 다른 카드 위에 놓으면 그 자리로 옮긴다. 화면 먼저 바꾸고 실패하면 되돌린다.
  async function moveGroup(dragId: string, targetId: string) {
    if (dragId === targetId) return
    const prevGroups = groups
    const from = prevGroups.findIndex(g => g.id === dragId)
    const to = prevGroups.findIndex(g => g.id === targetId)
    if (from < 0 || to < 0) return
    const next = [...prevGroups]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    setGroups(next.map((g, i) => ({ ...g, sort_order: i })))
    const res = await fetch('/api/groups', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order: next.map(g => g.id) }),
    }).catch(() => null)
    if (res && unauthorizedGuard(res)) return
    const json = res ? await res.json().catch(() => null) : null
    if (!json?.ok) { setGroups(prevGroups); alert('순서를 저장하지 못했습니다.') }
  }

  // R&R 항목(행) 순서 바꾸기 — 화면에 보이는 순서(고정 먼저)대로 그 카드의 sort_order를 다시 매긴다. 화면 먼저 바꾸고 실패하면 되돌린다.
  async function moveItem(groupId: string, dragId: string, targetId: string, before: boolean) {
    if (dragId === targetId) return
    const prevGroups = groups
    const g = prevGroups.find(x => x.id === groupId)
    if (!g) return
    const shown = [...g.items].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
    const moved = shown.find(i => i.id === dragId)
    if (!moved) return
    const rest = shown.filter(i => i.id !== dragId)
    const ti = rest.findIndex(i => i.id === targetId)
    if (ti < 0) return
    rest.splice(before ? ti : ti + 1, 0, moved)
    if (rest.every((it, i) => it.id === shown[i].id)) return
    const nextItems = rest.map((it, i) => ({ ...it, sort_order: i }))
    setGroups(prev => prev.map(x => x.id === groupId ? { ...x, items: nextItems } : x))
    const res = await fetch('/api/items', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group_id: groupId, order: nextItems.map(i => i.id) }),
    }).catch(() => null)
    if (res && unauthorizedGuard(res)) return
    const json = res ? await res.json().catch(() => null) : null
    if (!json?.ok) { setGroups(prevGroups); alert('순서를 저장하지 못했습니다.') }
  }

  // ── 업무: 항목 ────────────────────────────────────────────────────────
  async function handleAddItem(groupId: string, e: React.FormEvent) {
    e.preventDefault()
    const title = (newItemTitle[groupId] ?? '').trim()
    if (!title) return
    const res = await fetch('/api/items', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group_id: groupId, title }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) {
      setGroups(prev => prev.map(g => g.id === groupId ? { ...g, items: [...g.items, json.item] } : g))
      setNewItemTitle(prev => ({ ...prev, [groupId]: '' }))
    }
  }

  async function cycleStatus(item: Item) {
    const prevStatus = item.status
    const next = STATUS_NEXT[prevStatus]
    // 낙관적 업데이트: 서버 응답 기다리지 않고 먼저 화면을 바꾸고, 실패하면 되돌린다.
    setGroups(prev => prev.map(g => ({ ...g, items: g.items.map(i => i.id === item.id ? { ...i, status: next } : i) })))
    const res = await fetch('/api/items', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, status: next }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (!json.ok) {
      setGroups(prev => prev.map(g => ({ ...g, items: g.items.map(i => i.id === item.id ? { ...i, status: prevStatus } : i) })))
    }
  }

  function startEditItem(item: Item, e: React.MouseEvent) { e.stopPropagation(); setEditingItemId(item.id); setEditItemTitle(item.title) }

  async function saveEditItem(id: string) {
    const title = editItemTitle.trim()
    setEditingItemId(null)
    if (!title) return
    const res = await fetch('/api/items', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, title }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) setGroups(prev => prev.map(g => ({ ...g, items: g.items.map(i => i.id === id ? { ...i, title: json.item.title } : i) })))
  }

  async function deleteItem(item: Item, e: React.MouseEvent) {
    e.stopPropagation()
    if (!confirm(`"${item.title}" 항목을 삭제할까요? 안의 기록도 모두 삭제됩니다.`)) return
    const res = await fetch('/api/items', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) setGroups(prev => prev.map(g => ({ ...g, items: g.items.filter(i => i.id !== item.id) })))
  }

  // R&R 탭을 열 때 업무별 회차 카드 수를 받는다(업무명 옆 배지).
  const rrTabOpen = section === 'work' && workTab === 'tasks'
  useEffect(() => {
    if (!rrTabOpen) return
    let active = true
    fetch('/api/rr-entries?counts=1').then(r => r.json()).then(j => { if (active && j?.ok) setRrCounts(j.counts) }).catch(() => {})
    return () => { active = false }
  }, [rrTabOpen])

  // 프로젝트 고정 — 담당자·팀장만(서버가 다시 확인). 낙관적으로 바꾸고 실패하면 되돌린다.
  async function togglePinItem(item: Item) {
    const next = !item.pinned
    setGroups(prev => prev.map(g => ({ ...g, items: g.items.map(i => i.id === item.id ? { ...i, pinned: next } : i) })))
    const res = await fetch('/api/items', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, pinned: next }),
    }).catch(() => null)
    if (res && unauthorizedGuard(res)) return
    const json = res ? await res.json().catch(() => null) : null
    if (!json?.ok) {
      setGroups(prev => prev.map(g => ({ ...g, items: g.items.map(i => i.id === item.id ? { ...i, pinned: !next } : i) })))
      showFlash(json?.error ?? '고정하지 못했습니다.', 'error')
    }
  }

  function toggleExpand(itemId: string) {
    setCollapsedItems(prev => {
      const next = new Set(prev)
      if (next.has(itemId)) next.delete(itemId); else next.add(itemId)
      try { localStorage.setItem(RR_COLLAPSED_KEY, JSON.stringify([...next])) } catch { /* 무시 */ }
      return next
    })
  }

  // ── 업무: 서브태스크(기록) ────────────────────────────────────────────
  async function handleAddSubtask(item: Item, e: React.FormEvent) {
    e.preventDefault()
    const form = subForm[item.id] ?? EMPTY_SUB_FORM
    if (!author.trim() || !form.title.trim()) return
    const res = await fetch('/api/subtasks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      // 빠른 입력: 구분/날짜는 항상 업무기록/오늘로 기본값 처리. 필요하면 나중에 "수정"으로 바꾸면 됨.
      body: JSON.stringify({ item_id: item.id, author: author.trim(), entry_type: '업무기록', entry_date: todayStr(), title: form.title.trim(), content: form.content }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) {
      setGroups(prev => prev.map(g => ({ ...g, items: g.items.map(i => i.id === item.id ? { ...i, subtasks: [...i.subtasks, json.subtask] } : i) })))
      setSubForm(prev => ({ ...prev, [item.id]: EMPTY_SUB_FORM }))
    }
  }

  function startEditSubtask(s: Subtask) {
    setEditingSubtaskId(s.id)
    setEditSubForm({ type: s.entry_type, date: s.entry_date, title: s.title, content: s.content })
  }

  async function saveEditSubtask(id: string) {
    if (!editSubForm.title.trim()) { setEditingSubtaskId(null); return }
    const res = await fetch('/api/subtasks', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, author, entry_type: editSubForm.type, entry_date: editSubForm.date, title: editSubForm.title.trim(), content: editSubForm.content }),
    })
    setEditingSubtaskId(null)
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) {
      setGroups(prev => prev.map(g => ({ ...g, items: g.items.map(i => ({ ...i, subtasks: i.subtasks.map(s => s.id === id ? json.subtask : s) })) })))
    }
  }

  async function deleteSubtask(s: Subtask) {
    if (!confirm('이 기록을 삭제할까요?')) return
    const res = await fetch('/api/subtasks', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: s.id }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) setGroups(prev => prev.map(g => ({ ...g, items: g.items.map(i => ({ ...i, subtasks: i.subtasks.filter(x => x.id !== s.id) })) })))
  }

  // ── 회의록 ────────────────────────────────────────────────────────────
  function prevMeetingMonth() { setMeetingMonth(m => { if (m === 1) { setMeetingYear(y => y - 1); return 12 } return m - 1 }) }
  function nextMeetingMonth() { setMeetingMonth(m => { if (m === 12) { setMeetingYear(y => y + 1); return 1 } return m + 1 }) }
  function gotoMeetingToday() { const [y, m] = todayStr().split('-').map(Number); setMeetingYear(y); setMeetingMonth(m) }

  function selectMeetingFilter(f: MeetingFilter) {
    setMeetingFilter(f)
    if (f === '이번달') {
      const [y, m] = todayStr().split('-').map(Number)
      setMeetingYear(y)
      setMeetingMonth(m)
    }
  }

  // ── 결정사항/액션아이템/메모(캡처화면) 입력 중인 내용("composer")을 회의 전환이
  // 조용히 날려버리지 않도록 지키는 가드. 안건 메모·표 칸은 blur 시 자동저장되는 별도 필드라 여기 대상이 아니다.
  function hasDirtyComposer() {
    return Boolean(
      Object.values(memoComposers).some(c => c && (c.text.trim() || c.image)) ||
      newDecisionText.trim() ||
      newActionText.trim() || newActionOwners.length > 0 || newActionDue
    )
  }
  function resetComposerState() {
    setNewDecisionText('')
    setNewActionText('')
    setNewActionOwners([])
    setNewActionDue('')
    Object.values(memoComposers).forEach(c => { if (c?.image) URL.revokeObjectURL(c.image.previewUrl) })
    setMemoComposers({})
  }
  // trigger: 'switch-meeting' | 'backdrop' | 'x' | 'esc' | 'cancel-button' 등 — 호출부에서 어떤 동작이
  // 이 가드를 거쳤는지 알아볼 수 있도록 남겨둔 라벨(현재는 로직에 관여하지 않음).
  function guardComposerAnd(trigger: string, action: () => void) {
    if (hasDirtyComposer()) {
      const proceed = confirm('저장되지 않은 내용이 있습니다. 내용을 버리고 이동할까요?')
      if (!proceed) return
      resetComposerState()
    }
    action()
  }

  // "+ 새 회의"(회의록 탭·일정 탭 캘린더 공통) — 바로 회의를 만들어 회의록 탭 상세 화면으로 연다. 제목은 자리표시(UNTITLED_MEETING)로
  // 만들고 상세 화면 제목 칸에 커서를 둔다. 아무것도 안 쓰고 다른 회의로 옮기면 아래 effect가 자리표시 회의를 지운다.
  // popup: 업무 > 팀 일정 캘린더에서 만들 땐 탭을 옮기지 않고 회의창으로 연다.
  function createMeeting(date: string = todayStr(), popup = false) {
    guardComposerAnd('switch-meeting', () => { void doCreateMeeting(date, popup) })
  }
  // 만드는 중에 또 누르면(두 번 클릭) 무시 — 예전에 같은 회의가 0.5초 간격으로 두 개 생긴 적이 있다.
  const creatingMeetingRef = useRef(false)
  async function doCreateMeeting(date: string, popup: boolean) {
    if (creatingMeetingRef.current) return
    creatingMeetingRef.current = true
    const res = await fetch('/api/meetings', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: UNTITLED_MEETING, meeting_date: date, meeting_time: '', attendees: '', agenda: '' }),
    }).finally(() => { creatingMeetingRef.current = false })
    if (unauthorizedGuard(res)) return
    const json = await res.json().catch(() => null)
    if (!json?.ok) { showFlash(json?.error ?? '회의를 만들지 못했습니다.', 'error'); return }
    const m = json.meeting as Meeting
    setMeetings(prev => [m, ...prev].sort((a, b) => b.meeting_date.localeCompare(a.meeting_date)))
    if (popup) { setSelectedMeetingId(m.id); setMeetingPopupOpen(true) }
    else showMeeting(m)
    setFocusTitleMeetingId(m.id)
  }

  function openMeetingPopup(m: Meeting) {
    guardComposerAnd('switch-meeting', () => {
      setMeetingMenuOpen(false)
      setSelectedMeetingId(m.id)
      setMeetingPopupOpen(true)
    })
  }
  // 칸에 입력 중인 채로 닫으면(언마운트) blur 저장이 안 불린다 — 먼저 포커스를 빼 평소처럼 저장을 시작시킨 뒤 닫는다.
  function closeMeetingPopup() {
    guardComposerAnd('close-popup', () => {
      const el = document.activeElement as HTMLElement | null
      if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) el.blur()
      setTimeout(() => setMeetingPopupOpen(false), 0)
    })
  }

  // 개인 탭 옆 회의창 — 팝업과 같은 회의 상세를 노트 오른쪽에 띄운다. 닫을 때 입력 중인 칸은 팝업과 같은 방식으로 먼저 저장시킨다.
  function openMeetingSide(m: Meeting) {
    guardComposerAnd('switch-meeting', () => {
      setSelectedMeetingId(m.id)
      setMeetingSideOpen(true)
    })
  }
  function closeMeetingSide() {
    guardComposerAnd('close-popup', () => {
      const el = document.activeElement as HTMLElement | null
      if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) el.blur()
      setTimeout(() => setMeetingSideOpen(false), 0)
    })
  }

  // 회의록 탭을 메뉴에서 숨긴 뒤로는 리마인더·검색·새 회의 모두 회의창(팝업)으로 연다.
  function showMeeting(m: Meeting) {
    setMeetingMenuOpen(false)
    setSelectedMeetingId(m.id)
    setMeetingPopupOpen(true)
  }
  // 리마인더처럼 회의 id만 아는 진입점의 미리받기 — 달력·검색과 같은 prefetchMeeting을 쓴다.
  function prefetchMeetingById(id: string) {
    const m = meetings.find(x => x.id === id)
    if (m) void prefetchMeeting(m)
  }

  // ── 업무 허브 ── 요약(팀 달력, 회의 포함) · R&R · 루틴 · 연간계획(연간 업무+목표, section 'goals') · 회고 · 아카이빙. 업무 메뉴를 누르면 요약부터.
  type HubTab = 'summary' | 'tasks' | 'routine' | 'goals' | 'retro' | 'archiving'
  // 팀 탭 세부 화면(팀원·프로필 / 우리 팀 이해 / 팀 발전계획) — 세부탭 바는 상단 공용 바에 있다
  const [teamView, setTeamView] = useState<TeamView>('members')
  const hubTab: HubTab | null = section === 'work'
    ? (workTab === 'calendar' ? 'routine' : 'tasks')
    : section === 'schedule' ? 'summary' : section === 'goals' || section === 'retro' || section === 'archiving' ? section : null
  function goHub(tab: HubTab) {
    if (tab === 'summary') { setSection('schedule'); return }
    if (tab === 'goals' || tab === 'retro' || tab === 'archiving') { setSection(tab); return }
    setSection('work')
    setWorkTab(tab === 'routine' ? 'calendar' : 'tasks')
  }

  // 미확정 회의를 지우기 직전, 화면 state가 놓쳤을 수 있는(다른 사람 입력·realtime 지연) 내용을 서버에서
  // 한 번 더 확인한다. 하나라도 조회에 실패하면 "비어있다"고 단정하지 않는다(= 지우지 않는다).
  async function isMeetingEmptyOnServer(meetingId: string): Promise<boolean> {
    try {
      const [mRes, iRes, pRes, rRes] = await Promise.all([
        fetch(`/api/meetings?id=${meetingId}`),
        fetch(`/api/meeting-items?meeting_id=${meetingId}`),
        fetch(`/api/meeting-progress?meeting_id=${meetingId}`),
        fetch(`/api/report-items?meeting_id=${meetingId}`),
      ])
      if (!mRes.ok || !iRes.ok || !pRes.ok || !rRes.ok) return false
      const [m, i, p, r] = await Promise.all([mRes.json(), iRes.json(), pRes.json(), rRes.json()])
      if (!m.ok || !i.ok || !p.ok || !r.ok) return false
      const agendaEmpty = !(m.meeting?.agenda ?? '').trim()
      const itemsEmpty = (i.items as MeetingItem[]).length === 0
      const progressEmpty = !(p.progress as MeetingProgress[]).some(row => row.content.trim())
      // 업무보고: 이 회의 칸에 쓴 내용, 또는 이 회의 날짜에 새로 만든 업무 행
      const reportEmpty = !(r.updates as { update_text: string; feedback: string }[]).some(u => u.update_text.trim() || u.feedback.trim())
        && !(r.items as { start_date: string }[]).some(it => it.start_date === r.date)
      return agendaEmpty && itemsEmpty && progressEmpty && reportEmpty
    } catch {
      return false
    }
  }

  // "+ 새 회의"로 만든 자리표시 회의(제목을 안 바꿈)를 아무것도 쓰지 않고 떠나면 지운다 — 안 지우면 빈 "제목 없음"
  // 회의가 목록에 계속 쌓인다. 화면 state가 아니라 서버에서 비어 있음을 확인한 뒤에만 지운다(다른 사람이 썼을 수 있음).
  // 다른 회의를 고르거나 회의록 탭을 떠날 때 확인한다.
  const viewingMeetingId = meetingViewActive ? selectedMeetingId : null
  const prevSelectedMeetingRef = useRef<string | null>(null)
  useEffect(() => {
    const prevId = prevSelectedMeetingRef.current
    prevSelectedMeetingRef.current = viewingMeetingId
    if (!prevId || prevId === viewingMeetingId) return
    const prev = meetingsRef.current.find(m => m.id === prevId)
    if (!prev || prev.title !== UNTITLED_MEETING) return
    void (async () => {
      if (!(await isMeetingEmptyOnServer(prevId))) return
      const res = await fetch('/api/meetings', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: prevId }),
      })
      if (unauthorizedGuard(res)) return
      setMeetings(list => list.filter(m => m.id !== prevId))
      setSelectedMeetingId(cur => (cur === prevId ? null : cur))
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 보고 있는 회의가 바뀔 때만 확인
  }, [viewingMeetingId])

  // 회의록 상세에서 각 항목을 그 자리에서 고칠 때 쓴다 (blur 시 저장). API가 부분 업데이트를
  // 지원하므로 바뀐 필드만 보낸다 — 다른 필드는 그 사이 딴 사람이 고쳤어도 건드리지 않는다.
  // 안건은 동시편집 충돌 감지가 필요해서 이 함수 대신 saveAgendaField를 쓴다.
  async function updateMeetingField(m: Meeting, patch: Partial<Pick<Meeting, 'title' | 'meeting_date' | 'meeting_time' | 'attendees'>>) {
    if ('title' in patch && !patch.title?.trim()) return
    if ('meeting_date' in patch && !patch.meeting_date) return
    const res = await fetch('/api/meetings', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: m.id, ...patch }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) {
      setMeetings(prev => prev.map(x => x.id === m.id ? mergeMeetingRow(x, json.meeting) : x).sort((a, b) => b.meeting_date.localeCompare(a.meeting_date)))
    } else {
      setLoadError(json.error ?? '회의록 저장에 실패했습니다.')
    }
  }

  // ── 회의록 동시편집: 저장 충돌(optimistic concurrency control) ─────────────
  // 안건 메모는 서버(DB 함수)가 "내가 편집을 시작할 때 본 version"과 현재 version을 원자적으로
  // 비교해, 그 사이 다른 사람이 저장했으면 409로 거절한다. 그때 아래 상태로 안내창을 띄운다 — 자동 덮어쓰기 없음.
  type SaveConflict = {
    meetingId: string
    baseValue: string // 내가 편집을 시작했을 때 값
    localValue: string // 내가 작성한 값
    serverValue: string // 현재 서버 최신값
    serverVersion: number
    updatedAt: string | null
    updatedBy: string | null
  }
  const [saveConflict, setSaveConflict] = useState<SaveConflict | null>(null)
  type AgendaBase = { text: string; version: number }
  type AgendaServerState = Pick<Meeting, 'agenda' | 'agenda_version' | 'agenda_updated_at' | 'agenda_updated_by'>

  // ── 회의상세 미저장 이탈 경고 ─────────────────────────────────────────
  // 제목/날짜/시간/참석자/안건 메모는 모두 blur 시점에만 저장되므로, blur 없이
  // (앱 전환, 탭 강제 종료 등) 창을 닫으면 입력 내용이 저장되지 않고 사라질 수 있다.
  // 필드별로 "편집 중(dirty)" 여부만 셋으로 추적해서, 하나라도 남아있으면 beforeunload로 경고한다.
  const dirtyMeetingFieldsRef = useRef<Set<string>>(new Set())
  const markMeetingFieldDirty = (key: string) => { dirtyMeetingFieldsRef.current.add(key) }
  const markMeetingFieldClean = (key: string) => { dirtyMeetingFieldsRef.current.delete(key) }

  // CollabAgendaField 내부 텍스트를 부모 값(initialText)으로 다시 seed할 때 올린다 — resetToken에 섞어 넘긴다.
  const [agendaResetNonce, setAgendaResetNonce] = useState(0)
  const bumpAgendaReset = () => setAgendaResetNonce(n => n + 1)
  // 안건 저장이 DB에 반영될 때마다 n을 올린다 → CollabAgendaField가 다른 사람에게 'saved' 신호를 보낸다.
  const [agendaSavedSignal, setAgendaSavedSignal] = useState<{ meetingId: string; n: number } | null>(null)
  // 비동기 흐름(서버 응답 이후)에서 회의 상세의 baseline(meetings[].agenda/agenda_version)을 최신으로 읽기 위한 미러.
  const meetingsRef = useRef<Meeting[]>([])
  useEffect(() => { meetingsRef.current = meetings }, [meetings])

  // 같은 탭에서 내가 방금 올린 version 이력(이전 → 새 version), 저장 대기열이 도는 동안만 유지한다.
  // 대기열의 다음 저장이 아직 옛 version을 기준으로 잡혀 있을 때, 그 사이 바뀐 게 "내 직전 저장"뿐이면
  // 이어서 쓴다(다른 사람의 저장은 절대 건너뛰지 않으므로 그 경우엔 그대로 409가 난다).
  const ownVersionHopsRef = useRef<Record<string, Record<number, number>>>({})
  function resolveOwnVersion(key: string, version: number) {
    const hops = ownVersionHopsRef.current[key]
    let v = version
    while (hops && hops[v] !== undefined) v = hops[v]
    return v
  }
  function recordOwnVersion(key: string, from: number, to: number) {
    ownVersionHopsRef.current[key] = { ...(ownVersionHopsRef.current[key] ?? {}), [from]: to }
  }

  // 같은 탭의 안건 저장은 한 줄로 세워 순서대로 처리한다 — 겹친 요청의 응답이 역전돼 오래된 결과가
  // 최신 state를 되돌리거나, 직전 내 저장 때문에 다음 저장이 충돌로 오인되는 걸 막는다.
  const agendaSaveChainRef = useRef<Promise<void>>(Promise.resolve())
  const agendaSaveSeqRef = useRef<Record<string, number>>({})
  const agendaSavingCountRef = useRef(0)
  const isLatestAgendaSave = (meetingId: string, seq: number) => agendaSaveSeqRef.current[meetingId] === seq

  function enqueueAgendaSave(meetingId: string, job: (seq: number) => Promise<void>) {
    const seq = (agendaSaveSeqRef.current[meetingId] ?? 0) + 1
    agendaSaveSeqRef.current[meetingId] = seq
    agendaSavingCountRef.current += 1
    const run = agendaSaveChainRef.current
      .then(() => job(seq))
      .catch(() => { setLoadError('안건 저장에 실패했습니다.') })
      .finally(() => {
        agendaSavingCountRef.current -= 1
        if (agendaSavingCountRef.current === 0) ownVersionHopsRef.current = {}
      })
    agendaSaveChainRef.current = run
    return run
  }

  // 회의 상세는 meetings 상태의 agenda/agenda_version이 그대로 "마지막으로 알고 있던 서버 값" 역할을 한다.
  function agendaBaseline(meetingId: string): AgendaBase {
    const m = meetingsRef.current.find(x => x.id === meetingId)
    return { text: m?.agenda ?? '', version: m?.agenda_version ?? 1 }
  }

  // 서버가 확인해 준 안건 상태를 반영한다. 더 낮은 version으로는 절대 되돌리지 않는다(늦게 도착한 응답 방어).
  function applyAgendaServerState(meetingId: string, s: AgendaServerState) {
    setMeetings(prev => prev.map(x => x.id === meetingId && s.agenda_version >= (x.agenda_version ?? 0) ? { ...x, ...s } : x))
  }

  async function putAgenda(meetingId: string, text: string, expectedVersion: number, baseValue: string) {
    const res = await fetch('/api/meetings', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: meetingId, agenda: text, expected_agenda_version: expectedVersion }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json().catch(() => null)
    if (res.status === 409 && json?.conflict) {
      const cur = json.current as AgendaServerState
      const c: SaveConflict = {
        meetingId, baseValue, localValue: text,
        serverValue: cur.agenda, serverVersion: cur.agenda_version, updatedAt: cur.agenda_updated_at, updatedBy: cur.agenda_updated_by,
      }
      applyConflictServer(c)
      setSaveConflict(c)
      return
    }
    if (!json?.ok) {
      setLoadError(json?.error ?? '안건 저장에 실패했습니다.')
      return
    }
    const saved = json.agenda as AgendaServerState
    recordOwnVersion(`agenda:${meetingId}`, expectedVersion, saved.agenda_version)
    setAgendaSavedSignal(s => ({ meetingId, n: (s?.n ?? 0) + 1 }))
    applyAgendaServerState(meetingId, saved)
  }

  // base = 내가 편집을 시작할 때 본 서버 안건/version. 충돌 판단은 서버가 원자적으로 한다(클라이언트 사전 조회 없음).
  // 저장이 끝나면 resolve된다 — 칸 잠금은 이 뒤에 푼다(풀린 걸 본 다른 사람이 최신값을 읽도록).
  function saveAgendaField(meetingId: string, myText: string, base: AgendaBase): Promise<void> {
    if (myText === base.text) return Promise.resolve() // 바뀐 게 없으면 저장하지 않는다
    return enqueueAgendaSave(meetingId, async seq => {
      // 이 사이 같은 안건의 더 최신 blur 저장이 들어왔으면 그쪽이 최신 전체 텍스트를 갖고 있으므로 보내지 않는다.
      if (!isLatestAgendaSave(meetingId, seq)) return
      await putAgenda(meetingId, myText, resolveOwnVersion(`agenda:${meetingId}`, base.version), base.text)
    })
  }

  // 편집 세션 시작 시, 그리고 다른 사람이 안건 저장을 마쳤다는 신호('saved')를 받았을 때 서버 최신 안건을 읽는다.
  // broadcast 내용이 아니라 DB 값을 기준으로 baseline을 갱신하며, 이 필드에 미저장 입력이 있으면 건드리지 않는다
  // (그 경우 저장 시 서버가 version 불일치로 409를 돌려 충돌 화면으로 처리된다).
  async function syncAgendaFromServer({ meetingId, getText }: AgendaFieldSnapshot) {
    if (agendaSavingCountRef.current > 0) return // 내 저장이 진행 중이면 그 결과가 baseline을 맞춘다
    const res = await fetch(`/api/meetings?id=${meetingId}`)
    if (unauthorizedGuard(res)) return
    const json = await res.json().catch(() => null)
    if (!json?.ok || !json.meeting) return
    if (agendaSavingCountRef.current > 0) return
    const server = json.meeting as Meeting
    const known = agendaBaseline(meetingId)
    if (server.agenda_version <= known.version) return
    const localText = getText()
    if (localText === null || localText !== known.text) return
    applyAgendaServerState(meetingId, server)
    bumpAgendaReset()
  }

  // 저장 충돌(칸 잠금이 있어 정상적으론 안 생김 — 순간 접속 끊김 등 예외 상황) 처리: 고르게 하지 않고 서버 최신값으로
  // 바로 바꾼 뒤, 내가 쓴 내용은 안내창에 남겨 필요하면 복사해 다시 붙여넣게 한다(saveConflict = 그 안내창 상태).
  function applyConflictServer(c: SaveConflict) {
    const st: AgendaServerState = { agenda: c.serverValue, agenda_version: c.serverVersion, agenda_updated_at: c.updatedAt, agenda_updated_by: c.updatedBy }
    applyAgendaServerState(c.meetingId, st)
    markMeetingFieldClean('agenda')
    bumpAgendaReset()
  }

  async function deleteMeeting(m: Meeting) {
    if (!confirm(`"${m.title}" 회의록을 삭제할까요?`)) return
    const res = await fetch('/api/meetings', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: m.id }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) {
      const remaining = meetings.filter(x => x.id !== m.id)
      setMeetings(remaining)
      setMeetingMenuOpen(false)
      if (selectedMeetingId === m.id) setSelectedMeetingId(remaining[0]?.id ?? null)
    }
  }

  // 노션 아카이빙용 — 안건 표/메모/업무보고/결정사항/액션아이템을 한 번에 마크다운으로 복사한다.
  // 표(안건·업무보고)는 지금 보고 있는 회의 기준으로 불러온 workReport에서 읽는다.
  async function copyMeetingMarkdown(m: Meeting) {
    const decisions = meetingItems.filter(i => i.kind === 'decision')
    const actions = meetingItems.filter(i => i.kind === 'action')
    const memos = meetingItems.filter(i => i.kind === 'memo' || i.kind === 'contract_leave')
    const tableReady = workReport.meetingId === m.id && workReport.loaded
    const rowLines = (item: ReportItem) => {
      const update = workReport.serverText(item.id, 'update').trim()
      const feedback = workReport.serverText(item.id, 'feedback').trim()
      const out = [`- ${item.pinned ? '[고정] ' : ''}${item.title}${workReport.isDoneHere(item) ? ' (완료)' : ''}`]
      if (update) out.push(...update.split('\n').map(l => `  ${l}`))
      if (feedback) out.push(`  ↳ 피드백: ${feedback.replace(/\n/g, ' ')}`)
      return out
    }
    const lines: string[] = []
    lines.push(`# ${m.title}`)
    lines.push(`${fmtMeetingDayFull(m.meeting_date)}${m.meeting_time ? ` · ${m.meeting_time}` : ''}${m.attendees ? ` · 참석자: ${m.attendees}` : ''}`)
    lines.push('')
    lines.push('## 안건')
    const agendaRows = tableReady ? workReport.items.filter(i => i.kind === 'agenda') : []
    if (agendaRows.length === 0) lines.push('_없음_')
    else [...agendaRows.filter(i => i.pinned), ...agendaRows.filter(i => !i.pinned)].forEach(i => {
      const owner = ownerIdsOf(i).map(id => members.find(mem => mem.id === id)?.name).filter(Boolean).join(', ')
      const [first, ...rest] = rowLines(i)
      lines.push(owner ? `${first} — ${owner}` : first, ...rest)
    })
    lines.push('')
    if (m.agenda.trim() || memos.length > 0) {
      lines.push('## 메모')
      if (m.agenda.trim()) lines.push(m.agenda.trim())
      memos.forEach(i => { if (i.content) lines.push(`- ${i.content}`) })
      lines.push('')
    }
    // 팀장이 만든 박스 — 이 회의에 카드가 있는 박스만(캡처만 있는 카드는 "(캡처)"로)
    customBlocks.forEach(b => {
      const colCards = [0, 1].map(c => meetingItems.filter(i => i.kind === 'custom' && i.block_id === columnBlockId(b.id, c)))
      if (colCards.every(cards => cards.length === 0)) return
      lines.push(`## ${b.icon} ${b.label}`)
      colCards.forEach((cards, c) => {
        if (cards.length === 0) return
        if (colCards[1].length > 0 || b.columns.length === 2) lines.push(`### ${b.columns[c]?.label || (c === 0 ? '왼쪽 칸' : '오른쪽 칸')}`)
        cards.forEach(i => lines.push(`- ${i.content || '(캡처)'}`))
      })
      lines.push('')
    })
    lines.push('## 업무보고')
    members.forEach(mem => {
      const rows = tableReady ? workReport.items.filter(i => i.kind === 'report' && i.member_id === mem.id) : []
      const note = progressRowOf(m.id, mem.id)?.content.trim() ?? ''
      const comment = progressRowOf(m.id, mem.id, 'comment')?.content.trim() ?? ''
      if (rows.length === 0 && !note && !comment) return
      lines.push(`### ${mem.name}`)
      if (note) lines.push(note, '')
      if (comment) lines.push(`> 팀장 코멘트: ${comment.replace(/\n/g, '\n> ')}`, '')
      rows.forEach(i => lines.push(...rowLines(i)))
      lines.push('')
    })
    lines.push('## 결정사항')
    if (decisions.length === 0) lines.push('_없음_')
    else decisions.forEach(d => lines.push(`- ${d.content}`))
    lines.push('')
    lines.push('## 액션아이템')
    if (actions.length === 0) {
      lines.push('_없음_')
    } else {
      actions.forEach(a => {
        const owners = parseAttendees(a.owner)
        const meta = [owners.length > 0 ? `담당자: ${owners.join(', ')}` : null, a.due_date ? `기한: ${a.due_date}` : null].filter(Boolean).join(' · ')
        lines.push(`- [${a.done ? 'x' : ' '}] ${a.content}${meta ? ` (${meta})` : ''}`)
      })
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      showFlash('회의 내용이 마크다운으로 복사되었습니다')
    } catch {
      setLoadError('클립보드 복사에 실패했습니다.')
    }
    setMeetingMenuOpen(false)
  }

  // ── 회의록: 결정사항/액션아이템 ─────────────────────────────────────────
  // reuse: 회의창을 열 때의 첫 조회 — 같은 회의를 미리 받는 중이면 그 응답을 이어받고, 실패했으면 평소처럼 조회한다.
  // (실시간 변경 뒤 다시 부를 땐 reuse 없이 — 변경 전에 시작된 미리받기 응답을 쓰면 안 된다.)
  async function loadMeetingItems(meetingId: string | null, reuse = false) {
    if (!meetingId) { setMeetingItems([]); return }
    // 조회가 겹치면(실시간 변경이 연달아 오는 등) 가장 나중에 시작한 것만 화면에 넣는다 — 먼저 시작한 옛 응답이 늦게 와도 덮지 않게.
    const seq = ++itemsLoadSeqRef.current
    const token = meetingToken('items', meetingId)
    const running = reuse ? meetingInflight.get(`items:${meetingId}`) : undefined
    let json = running && running.token === token ? await running.p : null
    if (!json) {
      const res = await fetch(`/api/meeting-items?meeting_id=${meetingId}`).catch(() => null)
      if (res && unauthorizedGuard(res)) return
      json = res ? await res.json().catch(() => null) : null
    }
    // 그사이 다른 회의로 옮겼거나 더 나중 조회가 있으면 화면엔 넣지 않는다 — 늦게 온 응답이 지금 회의의 결정·액션을 덮지 않게.
    const current = meetingId === selectedMeetingIdRef.current && seq === itemsLoadSeqRef.current
    if (!json?.ok || !json.items) {
      if (current) setItemsErrorFor(meetingId)
      return
    }
    putMeetingPart('items', meetingId, json.items, token)
    if (!current) return
    setMeetingItems(json.items)
    setItemsLoadedFor(meetingId)
    setItemsErrorFor(null)
    liveItemsMeetingRef.current = meetingId
  }

  // ── 회의록: 팀원별 진행사항(예전 방식, 읽기 전용) ─────────────────────────
  // 업무보고 표로 바뀌기 전 회의에 써 둔 자유 텍스트. 그 회의를 열면 접어서 보여주기만 한다.
  async function loadMeetingProgress(meetingId: string | null, reuse = false) {
    if (!meetingId) { setMeetingProgress([]); return }
    const seq = ++progressLoadSeqRef.current
    const token = meetingToken('progress', meetingId)
    const running = reuse ? meetingInflight.get(`progress:${meetingId}`) : undefined
    let json = running && running.token === token ? await running.p : null
    if (!json) {
      const res = await fetch(`/api/meeting-progress?meeting_id=${meetingId}`).catch(() => null)
      if (res && unauthorizedGuard(res)) return
      json = res ? await res.json().catch(() => null) : null
    }
    if (!json?.ok || !json.progress) return
    putMeetingPart('progress', meetingId, json.progress, token)
    if (meetingId !== selectedMeetingIdRef.current || seq !== progressLoadSeqRef.current) return
    setMeetingProgress(json.progress)
    liveProgressMeetingRef.current = meetingId
  }

  // 직전 회의 참고용 — 읽기 전용이라 별도 state에 담는다.
  async function loadPrevMeetingItems(meetingId: string | null) {
    if (!meetingId) { setPrevMeetingItems([]); return }
    const res = await fetch(`/api/meeting-items?meeting_id=${meetingId}`)
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) setPrevMeetingItems(json.items)
  }

  // 성공 여부를 반환한다 — 호출부(결정사항/액션아이템/메모 입력창)가 이 결과를 보고 나서만
  // composer를 비운다. 예전엔 결과와 무관하게 호출 직후 바로 입력창을 비워서, 저장이 실패해도
  // 성공한 것처럼 보이고 입력했던 내용이 사라졌다.
  async function addMeetingItem(kindIn: 'decision' | 'action' | MemoKind, content: string, owner = '', dueDate = '', image: MemoImageDraft | null = null, reportItemId: string | null = null): Promise<boolean> {
    if (!content.trim() && !image) return false
    // 내가 만든 박스 카드('custom:<박스 id>') → kind 'custom' + block_id
    const blockId = kindIn.startsWith('custom:') ? kindIn.slice('custom:'.length) : null
    const kind = blockId ? 'custom' : kindIn
    const meetingId = selectedMeetingId
    if (!meetingId) { showFlash('회의를 먼저 선택해주세요.', 'error'); return false }
    const res = await fetch('/api/meeting-items', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        meeting_id: meetingId, kind, content: content.trim(), owner, due_date: dueDate || null,
        image_url: image?.url ?? null, image_width: image?.width ?? null, image_height: image?.height ?? null,
        report_item_id: reportItemId, block_id: blockId,
      }),
    })
    if (unauthorizedGuard(res)) return false
    const json = await res.json()
    if (!json.ok) {
      showFlash(json.error ?? '저장에 실패했습니다.', 'error')
      return false
    }
    setMeetingItems(prev => [...prev, json.item])
    // 액션아이템은 곧 누군가의 할 일이므로, 따로 📅를 눌러야 하는 수동 연동 없이 바로 일정에 뜨게 한다.
    if (kind === 'action') addActionItemToSchedule(json.item)
    return true
  }

  // "+추가"가 실제 저장 트랜잭션의 시작점이다 — paste 시점엔 아무것도 서버에 보내지 않고
  // (handleMemoPaste 참고) 여기서 비로소 회의 레코드 확보 → 이미지 업로드 → item insert 순서로 진행한다.
  // 이미 한 번 업로드에 성공했는데 그 다음 insert만 실패해 재시도하는 경우, uploadedUrl 캐시 덕분에
  // 같은 파일을 다시 업로드하지 않는다(재시도할 때마다 Storage에 orphan이 쌓이는 걸 막기 위함).
  async function submitMeetingMemo(kind: MemoKind) {
    const c = memoComposers[kind] ?? EMPTY_MEMO_COMPOSER
    if ((!c.text.trim() && !c.image) || c.submitting) return
    patchComposer(kind, x => ({ ...x, submitting: true }))
    try {
      if (!selectedMeetingId) { showFlash('회의를 먼저 선택해주세요.', 'error'); return }

      let imagePayload: MemoImageDraft | null = null
      if (c.image) {
        if (c.image.uploadedUrl) {
          imagePayload = { url: c.image.uploadedUrl, width: c.image.width, height: c.image.height }
        } else {
          const form = new FormData()
          form.append('file', c.image.file)
          const res = await fetch('/api/meeting-memo-image', { method: 'POST', body: form })
          if (unauthorizedGuard(res)) return
          const json = await res.json()
          if (!json.ok) { showFlash(json.error ?? '이미지 업로드에 실패했습니다.', 'error'); return }
          imagePayload = { url: json.url, width: c.image.width, height: c.image.height }
          patchComposer(kind, x => ({ ...x, image: x.image && { ...x.image, uploadedUrl: json.url } }))
        }
      }

      const ok = await addMeetingItem(kind, c.text, '', '', imagePayload)
      if (ok) {
        if (c.image) URL.revokeObjectURL(c.image.previewUrl)
        patchComposer(kind, x => ({ ...x, text: '', image: null }))
      }
      // 실패하면(ok===false) addMeetingItem이 이미 에러 토스트를 띄웠다 — 입력은 그대로 남겨 재시도할 수 있게 한다.
    } finally {
      patchComposer(kind, x => ({ ...x, submitting: false }))
    }
  }

  // 입력줄에 캡처화면을 Ctrl+V로 붙여넣으면 로컬 미리보기만 만든다 — 실제 Storage 업로드는 "+추가"를 눌러야 시작된다
  // (안 누르고 떠나면 Storage에 회의와 연결 안 된 파일만 남는 걸 막으려고).
  function handleMemoPaste(kind: MemoKind, e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const item = Array.from(e.clipboardData?.items ?? []).find(it => it.type.startsWith('image/'))
    if (!item) return
    e.preventDefault()
    const file = item.getAsFile()
    if (!file) return

    patchComposer(kind, x => ({ ...x, uploading: true }))
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const displayWidth = Math.min(360, img.naturalWidth || 360)
      const displayHeight = img.naturalWidth ? Math.round(displayWidth * (img.naturalHeight / img.naturalWidth)) : displayWidth
      patchComposer(kind, x => {
        if (x.image) URL.revokeObjectURL(x.image.previewUrl) // 붙여넣기를 여러 번 하면 직전 미리보기 URL은 정리
        return { ...x, uploading: false, image: { file, previewUrl: objectUrl, width: displayWidth, height: displayHeight } }
      })
    }
    img.onerror = () => {
      patchComposer(kind, x => ({ ...x, uploading: false }))
      URL.revokeObjectURL(objectUrl)
      showFlash('이미지를 읽을 수 없습니다.', 'error')
    }
    img.src = objectUrl
  }

  function removeMemoImage(kind: MemoKind) {
    patchComposer(kind, x => {
      if (x.image) URL.revokeObjectURL(x.image.previewUrl)
      return { ...x, image: null }
    })
  }

  async function resizeMeetingMemoImage(item: MeetingItem, width: number, height: number) {
    setMeetingItems(prev => prev.map(i => i.id === item.id ? { ...i, image_width: width, image_height: height } : i))
    const res = await fetch('/api/meeting-items', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, image_width: width, image_height: height }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (!json.ok) {
      // 크기만 바뀌는 거라 영향은 작지만, 그래도 실제 서버 상태로 다시 맞춘다.
      loadMeetingItems(item.meeting_id)
    }
  }

  async function toggleMeetingItemDone(item: MeetingItem) {
    setMeetingItems(prev => prev.map(i => i.id === item.id ? { ...i, done: !item.done } : i))
    const res = await fetch('/api/meeting-items', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, done: !item.done }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (!json.ok) {
      // realtime 재조회와 겹칠 수 있어 직전 snapshot으로 되돌리는 대신, 서버의 현재 상태를 다시 받아온다.
      showFlash(json.error ?? '완료 처리에 실패했습니다.', 'error')
      loadMeetingItems(item.meeting_id)
    }
  }

  async function deleteMeetingItem(item: MeetingItem) {
    setMeetingItems(prev => prev.filter(i => i.id !== item.id))
    const res = await fetch('/api/meeting-items', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (!json.ok) {
      showFlash(json.error ?? '삭제에 실패했습니다.', 'error')
      loadMeetingItems(item.meeting_id)
      return
    }
    // 액션을 지우면 서버가 그 액션이 만든 일정도 같이 지운다 — 캘린더 화면에서도 바로 뺀다.
    const removed: string[] = json.removed_event_ids ?? []
    if (removed.length > 0) {
      setEvents(prev => prev.filter(ev => !removed.includes(ev.id)))
      showFlash(`액션아이템과 연결된 일정 ${removed.length}건도 함께 삭제했습니다`)
    }
  }

  function addActionItemToSchedule(item: MeetingItem) {
    const owners = parseAttendees(item.owner)
    if (owners.length === 0) { addToSchedule(item.content, item.due_date ?? todayStr(), 'meeting', item.meeting_id, author.trim()); return }
    // 담당자가 여럿이면 각자의 일정에 각각 뜨도록 담당자 수만큼 나눠 추가한다.
    owners.forEach(name => addToSchedule(item.content, item.due_date ?? todayStr(), 'meeting', item.meeting_id, name))
  }

  // ── 일정 ──────────────────────────────────────────────────────────────
  async function addToSchedule(title: string, date: string, sourceType: 'item' | 'subtask' | 'meeting', sourceId: string, assignee?: string) {
    const res = await fetch('/api/schedule', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, event_date: date, assignee: assignee ?? author.trim(), source_type: sourceType, source_id: sourceId }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json().catch(() => null)
    if (json?.ok) {
      setEvents(prev => [...prev, json.event])
      showFlash(`"${title}" 일정에 추가됨`)
    } else {
      // 예전엔 실패해도 아무 표시가 없어 액션은 생겼는데 캘린더엔 없는 줄 몰랐다.
      showFlash(`"${title}" 일정 등록에 실패했습니다 — 일정 탭에서 직접 추가해주세요`, 'error')
    }
  }

  // 다른 곳(서버)에서 일정이 바뀐 뒤 캘린더를 다시 맞출 때.
  async function reloadEvents() {
    const res = await fetch('/api/schedule')
    if (unauthorizedGuard(res)) return
    const json = await res.json().catch(() => null)
    if (json?.ok) setEvents(json.events)
  }

  // 달력에서 일정을 다른 칸으로 끌어 놓으면 날짜(다른 팀원 행이면 담당자도)를 바꾼다. 화면은 먼저 옮기고 실패하면 되돌린다.
  async function moveEvent(id: string, date: string, assignee: string) {
    const ev = events.find(x => x.id === id)
    if (!ev || (ev.event_date === date && ev.assignee === assignee)) return
    setEvents(prev => prev.map(x => x.id === id ? { ...x, event_date: date, assignee } : x))
    const res = await fetch('/api/schedule', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, title: ev.title, event_date: date, assignee, tag: ev.tag, note: ev.note, status: ev.status }),
    }).catch(() => null)
    if (res && unauthorizedGuard(res)) return
    const json = res ? await res.json().catch(() => null) : null
    if (json?.ok) setEvents(prev => prev.map(x => x.id === id ? json.event : x))
    else { setEvents(prev => prev.map(x => x.id === id ? ev : x)); alert('일정을 옮기지 못했습니다. 다시 시도해 주세요.') }
  }

  // color = '#RRGGBB'(직접 고른 색) 또는 null(기본색으로 되돌리기)
  async function setMemberColor(m: Member, color: string | null) {
    setColorPickerMemberId(null)
    const next = color ? color.toUpperCase() : null
    if ((m.calendar_color ?? null) === next) return
    setMembers(prev => prev.map(x => x.id === m.id ? { ...x, calendar_color: next } : x))
    const res = await fetch('/api/members', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: m.id, calendar_color: next }),
    }).catch(() => null)
    if (res && unauthorizedGuard(res)) return
    const json = res ? await res.json().catch(() => null) : null
    if (!json?.ok) setMembers(prev => prev.map(x => x.id === m.id ? m : x))
  }

  async function saveDraft() {
    if (!draft || !draft.title.trim() || !draft.date || !draft.assignee) return
    const payload = { title: draft.title.trim(), event_date: draft.date, assignee: draft.assignee, tag: draft.tag.trim() || null, note: draft.note, status: draft.status }
    if (draft.id) {
      const res = await fetch('/api/schedule', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: draft.id, ...payload }),
      })
      if (unauthorizedGuard(res)) return
      const json = await res.json()
      if (json.ok) setEvents(prev => prev.map(ev => ev.id === draft.id ? json.event : ev))
    } else {
      const res = await fetch('/api/schedule', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      })
      if (unauthorizedGuard(res)) return
      const json = await res.json()
      if (json.ok) setEvents(prev => [...prev, json.event])
    }
    setDraft(null)
  }

  async function deleteDraftEvent(id: string) {
    if (!confirm('이 일정을 삭제할까요?')) return
    const res = await fetch('/api/schedule', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) { setEvents(prev => prev.filter(x => x.id !== id)); setDraft(null) }
  }

  async function addMember(e: React.FormEvent) {
    e.preventDefault()
    if (!newMemberName.trim()) return
    const res = await fetch('/api/members', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: newMemberName.trim() }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) { setMembers(prev => [...prev, json.member]); setNewMemberName('') }
  }

  async function removeMember(m: Member) {
    if (!confirm(`"${m.name}" 팀원을 목록에서 제거할까요? (기존 일정은 남아있습니다)`)) return
    const res = await fetch('/api/members', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: m.id }),
    })
    if (unauthorizedGuard(res)) return
    const json = await res.json()
    if (json.ok) setMembers(prev => prev.filter(x => x.id !== m.id))
  }

  async function addFamilyDay(e: React.FormEvent) {
    e.preventDefault()
    if (!familyDayInput) return
    setFamilyDayError('')
    const res = await fetch('/api/family-days', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: familyDayInput }),
    })
    const json = await res.json()
    if (json.ok) {
      setFamilyDays(prev => {
        const filtered = prev.filter(f => f.date !== json.day.date)
        return [...filtered, json.day].sort((a, b) => a.date.localeCompare(b.date))
      })
      setFamilyDayInput('')
    } else {
      setFamilyDayError(json.error ?? '저장 실패')
    }
  }

  async function removeFamilyDay(id: string) {
    const res = await fetch('/api/family-days', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
    })
    const json = await res.json()
    if (json.ok) setFamilyDays(prev => prev.filter(f => f.id !== id))
  }

  // 패밀리데이·커뮤니티데이를 다른 날로 옮긴다(팀장만, 달력에서 끌어 놓기). 바로 반영하고 실패하면 되돌린다.
  async function moveOffDay(target: string) {
    const drag = offDayDrag
    setOffDayDrag(null)
    setOffDayDropDs(null)
    if (!drag) return
    if (drag.kind === 'family') {
      const prev = familyDays
      const cur = prev.find(f => f.id === drag.id)
      if (!cur || cur.date === target) return
      setFamilyDays(p => p.map(f => f.id === drag.id ? { ...f, date: target } : f).sort((a, b) => a.date.localeCompare(b.date)))
      const res = await fetch('/api/family-days', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: drag.id, date: target }) })
      if (unauthorizedGuard(res)) return
      const json = await res.json().catch(() => null)
      if (!json?.ok) { setFamilyDays(prev); showFlash(json?.error ?? '패밀리데이를 옮기지 못했습니다.', 'error') }
      else showFlash(`패밀리데이를 ${fmtDay(target)}로 옮겼습니다`)
      return
    }
    const [y, m] = drag.month.split('-').map(Number)
    if (communityDayOf(y, m, communityMoved) === target) return
    const prev = communityMoved
    setCommunityMoved(p => ({ ...p, [drag.month]: target }))
    const res = await fetch('/api/community-days', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ month: drag.month, date: target }) })
    if (unauthorizedGuard(res)) return
    const json = await res.json().catch(() => null)
    if (!json?.ok) { setCommunityMoved(prev); showFlash(json?.error ?? '커뮤니티데이를 옮기지 못했습니다.', 'error') }
    else showFlash(`커뮤니티데이를 ${fmtDay(target)}로 옮겼습니다`)
  }

  // 옮긴 커뮤니티데이를 그달 마지막 주 목요일로 되돌린다(팀장만).
  async function resetCommunityDay(month: string) {
    const prev = communityMoved
    setCommunityMoved(p => { const n = { ...p }; delete n[month]; return n })
    const res = await fetch('/api/community-days', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ month }) })
    if (unauthorizedGuard(res)) return
    const json = await res.json().catch(() => null)
    if (!json?.ok) { setCommunityMoved(prev); showFlash(json?.error ?? '되돌리지 못했습니다.', 'error') }
  }

  async function addHoliday(e: React.FormEvent) {
    e.preventDefault()
    if (!holidayDateInput || !holidayNameInput.trim()) return
    setHolidayError('')
    const res = await fetch('/api/holidays', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: holidayDateInput, name: holidayNameInput.trim() }),
    })
    const json = await res.json()
    if (json.ok) {
      setHolidays(prev => {
        const filtered = prev.filter(h => h.date !== json.holiday.date)
        return [...filtered, json.holiday].sort((a, b) => a.date.localeCompare(b.date))
      })
      setHolidayDateInput('')
      setHolidayNameInput('')
      showFlash(`"${json.holiday.name}" 공휴일이 저장되었습니다`)
    } else {
      setHolidayError(json.error ?? '저장 실패')
    }
  }

  async function removeHoliday(id: string) {
    const res = await fetch('/api/holidays', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
    })
    const json = await res.json()
    if (json.ok) {
      setHolidays(prev => prev.filter(h => h.id !== id))
      showFlash('공휴일이 삭제되었습니다')
    }
  }

  function handleNotificationNavigate(meta: NotificationMeta) {
    if (meta.section && isSection(meta.section)) {
      if (meta.section === 'work') goHub('tasks')
      else setSection(meta.section)
    }
    if (meta.date) {
      const [y, m] = meta.date.split('-').map(Number)
      if (y && m) { setCalYear(y); setCalMonthNum(m) }
    }
  }

  function prevMonth() { setCalMonthNum(m => { if (m === 1) { setCalYear(y => y - 1); return 12 } return m - 1 }) }
  function nextMonth() { setCalMonthNum(m => { if (m === 12) { setCalYear(y => y + 1); return 1 } return m + 1 }) }
  // 업무 > 요약 달력 — 탭을 열거나 달을 옮기면, 그 달 표에 이번 주가 있으면 이번 주가 맨 위에 오게 내려 둔다(5주차여도 스크롤 없이 바로 보이게).
  // 월말에 다음 달로 넘기면 다음 달 표 첫 줄이 이번 주라 그 주가 맨 위, 아래로 다음 달 주들이 이어진다.
  // 이번 주가 없는 달은 맨 위(첫 주)부터 — 예전엔 이전 달의 스크롤 위치가 남아 다음 달 맨 아래가 보였다.
  const calScrollRef = useRef<HTMLDivElement>(null)
  const calSpacerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const spacer = calSpacerRef.current
    if (spacer) spacer.style.height = '0px'
    if (section !== 'schedule' || !loaded) return
    const box = calScrollRef.current
    if (!box || !spacer) return
    const mark = box.querySelector<HTMLElement>('[data-this-week]')
    if (!mark) { box.scrollTop = 0; return }
    // 요일 머리줄(sticky, 40px) 바로 아래에 이번 주가 오게.
    const target = Math.max(0, mark.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 48)
    spacer.style.height = `${Math.max(0, target + box.clientHeight - box.scrollHeight)}px`
    box.scrollTop = target
  }, [section, calYear, calMonthNum, loaded, members.length])
  function gotoToday() { const [y, m] = todayStr().split('-').map(Number); setCalYear(y); setCalMonthNum(m) }
  function myPrevMonth() { setMyCalMonthNum(m => { if (m === 1) { setMyCalYear(y => y - 1); return 12 } return m - 1 }) }
  function myNextMonth() { setMyCalMonthNum(m => { if (m === 12) { setMyCalYear(y => y + 1); return 1 } return m + 1 }) }
  function myGotoToday() { const [y, m] = todayStr().split('-').map(Number); setMyCalYear(y); setMyCalMonthNum(m) }
  // 이번 주만 보기로 켤 때는 달력이 반드시 오늘이 있는 달을 보고 있어야 한다(다른 달을 보던 중이었을 수 있어서).
  function toggleMyCalWeekOnly() { setMyCalWeekOnly(v => { const next = !v; if (next) myGotoToday(); return next }) }

  // 개인업무 탭 — 자유노트 카드들은 탭에 처음 들어올 때 한 번만 불러온다(본인 것만, API가 로그인 이름으로 알아서 찾는다).
  useEffect(() => {
    if (section !== 'personal' || myNotesLoaded) return
    let cancelled = false
    fetch('/api/personal-note').then(r => r.json()).then(json => {
      if (cancelled) return
      if (json?.ok) { setMyNotes(json.notes); setMyNotesLoaded(true) }
    })
    return () => { cancelled = true }
  }, [section, myNotesLoaded])

  async function addMyNote(): Promise<PersonalNote | null> {
    const res = await fetch('/api/personal-note', { method: 'POST' })
    const json = await res.json().catch(() => null)
    if (!json?.ok) return null
    setMyNotes(prev => [...prev, json.note])
    return json.note
  }

  async function saveMyNoteContent(id: string, title: string, content: string) {
    const res = await fetch('/api/personal-note', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, title, content }),
    })
    const json = await res.json().catch(() => null)
    if (!json?.ok) throw new Error(json?.error || '저장하지 못했습니다.')
    setMyNotes(prev => prev.map(n => n.id === id ? json.note : n))
  }

  async function uploadMyNoteImage(file: File): Promise<string> {
    const form = new FormData()
    form.append('file', file)
    const res = await fetch('/api/personal-note-image', { method: 'POST', body: form })
    const json = await res.json().catch(() => null)
    if (!json?.ok) throw new Error(json?.error || '이미지를 올리지 못했습니다.')
    return json.url
  }

  async function deleteMyNote(id: string) {
    setMyNotes(prev => prev.filter(n => n.id !== id))
    await fetch('/api/personal-note', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
  }

  function reorderMyNotes(orderedIds: string[]) {
    setMyNotes(prev => orderedIds.map(id => prev.find(n => n.id === id)).filter((n): n is PersonalNote => !!n))
    void fetch('/api/personal-note', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order: orderedIds }),
    })
  }

  // ── 파생 데이터 ───────────────────────────────────────────────────────
  const allSubtasks = useMemo(
    () => groups.flatMap(g => g.items.flatMap(i => i.subtasks.map(s => ({ ...s, groupName: g.name, itemTitle: i.title })))),
    [groups]
  )
  const authors = useMemo(() => ['전체', ...Array.from(new Set(allSubtasks.map(s => s.author)))], [allSubtasks])
  const upcomingReports = useMemo(() => {
    const today = todayStr()
    return allSubtasks
      .filter(s => s.entry_type === '보고일정' && s.entry_date >= today)
      .sort((a, b) => a.entry_date.localeCompare(b.entry_date))
      .slice(0, 5)
  }, [allSubtasks, serverToday])
  const visibleGroups = activeGroupId ? groups.filter(g => g.id === activeGroupId) : groups

  // 회의록/일정 전체를 대상으로 하는 상단 검색 — 별도 API 없이 이미 불러온 목록에서 찾는다.
  const globalSearchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase()
    if (!q) return { meetings: [] as Meeting[], events: [] as ScheduleEvent[] }
    return {
      meetings: meetings
        .filter(m => m.title.toLowerCase().includes(q) || m.agenda.toLowerCase().includes(q) || m.attendees.toLowerCase().includes(q))
        .slice(0, 8),
      events: events
        .filter(e => e.title.toLowerCase().includes(q) || e.note.toLowerCase().includes(q) || e.assignee.toLowerCase().includes(q) || (e.tag ?? '').toLowerCase().includes(q))
        .slice(0, 8),
    }
  }, [globalSearch, meetings, events])

  function goToSearchedMeeting(m: Meeting) {
    guardComposerAnd('switch-meeting', () => {
      showMeeting(m)
      setGlobalSearch('')
      setGlobalSearchOpen(false)
    })
  }

  function goToSearchedEvent(ev: ScheduleEvent) {
    setSection('schedule')
    const [y, mo] = ev.event_date.split('-').map(Number)
    if (y && mo) { setCalYear(y); setCalMonthNum(mo) }
    setDraft({ id: ev.id, title: ev.title, date: ev.event_date, assignee: ev.assignee, tag: ev.tag ?? '', note: ev.note, status: ev.status })
    setGlobalSearch('')
    setGlobalSearchOpen(false)
  }

  const monthWeeks = useMemo(() => {
    const first = new Date(calYear, calMonthNum - 1, 1)
    const last = new Date(calYear, calMonthNum, 0)
    const dow = (first.getDay() + 6) % 7 // 월=0
    const weekStart = new Date(first)
    weekStart.setDate(first.getDate() - dow)
    const weeks: Date[][] = []
    for (let w = 0; w < 6; w++) {
      const monday = new Date(weekStart)
      monday.setDate(weekStart.getDate() + w * 7)
      if (monday > last) break
      const week: Date[] = []
      for (let i = 0; i < 5; i++) {
        const d = new Date(monday)
        d.setDate(monday.getDate() + i)
        week.push(d)
      }
      weeks.push(week)
    }
    return weeks
  }, [calYear, calMonthNum])

  // 개인업무 탭 — 위 monthWeeks와 같은 계산을 내 달력 전용 연/월 상태로.
  const myMonthWeeks = useMemo(() => {
    const first = new Date(myCalYear, myCalMonthNum - 1, 1)
    const last = new Date(myCalYear, myCalMonthNum, 0)
    const dow = (first.getDay() + 6) % 7
    const weekStart = new Date(first)
    weekStart.setDate(first.getDate() - dow)
    const weeks: Date[][] = []
    for (let w = 0; w < 6; w++) {
      const monday = new Date(weekStart)
      monday.setDate(weekStart.getDate() + w * 7)
      if (monday > last) break
      const week: Date[] = []
      for (let i = 0; i < 5; i++) {
        const d = new Date(monday)
        d.setDate(monday.getDate() + i)
        week.push(d)
      }
      weeks.push(week)
    }
    return weeks
  }, [myCalYear, myCalMonthNum])
  // 나에게 걸린 일정만 — assignee는 이름 문자열로 저장돼 있어 currentMember.name과 직접 비교한다.
  const myEvents = useMemo(
    () => currentMember ? events.filter(ev => ev.assignee === currentMember.name) : [],
    [events, currentMember],
  )

  const filteredEvents = useMemo(
    () => events,
    [events]
  )

  const familyDaySet = useMemo(() => new Set(familyDays.map(f => f.date)), [familyDays])
  // 보고 있는 달 앞뒤까지의 커뮤니티데이(날짜 → 그 커뮤니티데이가 속한 달 'YYYY-MM').
  const communityDayMap = useMemo(() => communityDaysAround(calYear, calMonthNum, communityMoved), [calYear, calMonthNum, communityMoved])
  const holidayMap = useMemo(() => new Map(holidays.map(h => [h.date, h.name])), [holidays])
  // 생일은 연도 무관 매년 반복이라 'MM-DD'만 비교한다.
  const birthdayMdByName = useMemo(() => {
    const map = new Map<string, string>()
    profileMembers.forEach(pm => { if (pm.birthday) map.set(pm.name, pm.birthday.slice(5)) })
    return map
  }, [profileMembers])
  // 입사기념일은 N주년 계산이 필요해서 원본 날짜(YYYY-MM-DD)를 그대로 들고 있는다.
  const hiredAtByName = useMemo(() => {
    const map = new Map<string, string>()
    profileMembers.forEach(pm => { if (pm.hired_at) map.set(pm.name, pm.hired_at) })
    return map
  }, [profileMembers])

  // 생일/입사기념일 칩 목록. 캘린더가 월~금만 보여줘서 주말에 걸리면 원래는 셀 자체가
  // 없어 안 보이므로, 그 주 금요일 칸에서 토/일도 함께 확인해 당겨서 보여준다(daySuffix로 표시).
  function dayEventChips(d: Date, daySuffix?: string) {
    const md = dateStr(d).slice(5)
    const chips: { key: string; text: string; color: string }[] = []
    visibleMembers.forEach(m => {
      if (birthdayMdByName.get(m.name) === md) {
        chips.push({ key: `b-${m.id}-${daySuffix ?? ''}`, text: `🎂 ${m.name}${daySuffix ?? ''}`, color: 'bg-pink-400' })
      }
      const hired = hiredAtByName.get(m.name)
      if (hired && hired.slice(5) === md) {
        const years = d.getFullYear() - Number(hired.slice(0, 4))
        if (years > 0) chips.push({ key: `a-${m.id}-${daySuffix ?? ''}`, text: `🎉 ${m.name} ${years}주년${daySuffix ?? ''}`, color: 'bg-sky-400' })
      }
    })
    return chips
  }

  const unassignedEvents = useMemo(
    () => filteredEvents.filter(ev => !members.some(m => m.name === ev.assignee)),
    [filteredEvents, members]
  )

  const visibleMembers = selectedMember ? members.filter(m => m.name === selectedMember) : members

  const filteredMeetings = useMemo(() => {
    const q = meetingSearch.trim().toLowerCase()
    const today = parseISO(todayStr())
    const weekStart = dateStr(startOfWeek(today))
    const weekEnd = dateStr(new Date(startOfWeek(today).getTime() + 6 * 86400000))
    const browsedMonthPrefix = `${meetingYear}-${String(meetingMonth).padStart(2, '0')}`
    return meetings.filter(m => {
      if (q && !(m.title.toLowerCase().includes(q) || m.agenda.toLowerCase().includes(q) || m.attendees.toLowerCase().includes(q))) return false
      // '이번주'는 지금 보고 있는 월과 무관하게 실제 이번주만 본다 (월 네비게이션 무시)
      if (meetingFilter === '이번주') return m.meeting_date >= weekStart && m.meeting_date <= weekEnd
      // 그 외에는 항상 현재 탐색 중인 월을 기준으로 좁힌다
      if (!m.meeting_date.startsWith(browsedMonthPrefix)) return false
      if (meetingFilter === '내회의' && !m.attendees.includes(author)) return false
      return true
    })
  }, [meetings, meetingSearch, meetingFilter, meetingYear, meetingMonth, author, serverToday])

  // 위클리미팅(고정회의)은 목록에서 회차별로 늘어놓지 않고 하나의 접이식 그룹으로 묶는다.
  // meetings가 meeting_date desc로 오므로, 그룹은 가장 최근 회차의 자리에 놓이고 그 안의
  // 회차들도 이미 최신순 그대로다. 일반 회의는 지금처럼 개별 항목으로 남는다.
  const meetingListRows = useMemo(() => {
    const rows: MeetingListRow[] = []
    let weeklyGroup: Meeting[] | null = null
    for (const m of filteredMeetings) {
      if (m.title === WEEKLY_MEETING_TITLE) {
        if (!weeklyGroup) {
          weeklyGroup = []
          rows.push({ kind: 'group', title: WEEKLY_MEETING_TITLE, meetings: weeklyGroup })
        }
        weeklyGroup.push(m)
      } else {
        rows.push({ kind: 'single', meeting: m })
      }
    }
    return rows
  }, [filteredMeetings])

  const selectedMeeting = meetings.find(m => m.id === selectedMeetingId) ?? null

  function matchesFilter(s: Subtask) {
    return (filterAuthor === '전체' || s.author === filterAuthor) && (filterType === '전체' || s.entry_type === filterType)
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const hoveredKey = hoveredKeyRef.current
      if (e.key.toLowerCase() !== 's' || !hoveredKey) return
      const active = document.activeElement as HTMLElement | null
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return
      e.preventDefault()
      const [type, id] = hoveredKey.split(':')
      // R&R 항목·기록은 할 일이 아니라 역할이라 일정 추가 대상에서 뺐다.
      if (type === 'meeting') {
        const m = meetings.find(m => m.id === id)
        if (m) addToSchedule(m.title, m.meeting_date, 'meeting', m.id)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [groups, meetings, allSubtasks, serverToday, author])

  // ── 회의록 칸 잠금(안건 메모, 안건·업무보고 표 칸) ──────────────────────────
  // 누가 칸을 클릭하면 다른 사람에겐 그 칸이 읽기 전용(+실시간 미리보기)이 되고, 저장이 끝나야 풀린다(lib/useFieldLocks).
  // 잠금 대상 회의 = 회의록 탭이나 회의창에서 보고 있는 회의.
  const lockMeetingId = meetingViewActive ? selectedMeetingId : null
  // 안건 잠금이 풀리면 CollabAgendaField가 syncNonce를 보고 서버 최신값을 읽는다 — 그 재조회가 끝날 때 resolve.
  const [agendaSyncNonce, setAgendaSyncNonce] = useState(0)
  const agendaSyncWaitersRef = useRef<(() => void)[]>([])
  const flushAgendaSyncWaiters = () => {
    const waiters = agendaSyncWaitersRef.current
    agendaSyncWaitersRef.current = []
    waiters.forEach(w => w())
  }
  const fieldLocks = useFieldLocks(lockMeetingId, author || '팀원', {
    onReleased: field => {
      if (field === 'agenda') return new Promise<void>(resolve => { agendaSyncWaitersRef.current.push(resolve); setAgendaSyncNonce(n => n + 1) })
      if (field.startsWith('report:')) return workReportRef.current.reload()
      // 자유 메모(오늘 안건·팀원별) — progress:{memberId}
      if (field.startsWith('progress:')) return loadMeetingProgress(lockMeetingId)
    },
    onLost: (field, holderName) => {
      if (field === 'agenda') {
        markMeetingFieldClean('agenda')
        bumpAgendaReset()
      } else if (field.startsWith('report:')) {
        // report:{itemId}:{update|feedback}
        const [, itemId, f] = field.split(':')
        if (f === 'update' || f === 'feedback') workReportRef.current.discard(itemId, f)
      }
      showFlash(`${holderName}님이 먼저 수정을 시작해 방금 입력은 반영되지 않았습니다.`, 'error')
    },
    // 30초 동안 입력이 없으면 칸에서 커서를 빼 평소처럼 저장 → 해제되게 한다.
    onIdle: field => {
      const el = document.activeElement as HTMLElement | null
      if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) el.blur()
      else fieldLocks.release(field)
    },
  })
  const lockFor = (meetingId: string | null, field: string): FieldLock | null =>
    meetingId && meetingId === lockMeetingId ? fieldLocks.lockOf(field) : null
  const acquireFor = (meetingId: string | null, field: string) =>
    meetingId && meetingId === lockMeetingId ? fieldLocks.acquire(field) : true
  const releaseFor = (meetingId: string | null, field: string) => {
    if (meetingId && meetingId === lockMeetingId) fieldLocks.release(field)
  }
  const previewFor = (meetingId: string | null, field: string, text: string) => {
    if (meetingId && meetingId === lockMeetingId) fieldLocks.sendPreview(field, text)
  }
  // 업무보고/안건 표의 업데이트·피드백 칸 잠금 — 표가 열린 회의(= 보고 있는 회의) 기준.
  const reportLocks: ReportLocks = {
    lockOf: field => lockFor(workReport.meetingId, field),
    acquire: field => acquireFor(workReport.meetingId, field),
    release: field => releaseFor(workReport.meetingId, field),
    preview: (field, text) => previewFor(workReport.meetingId, field, text),
    previews: fieldLocks,
  }
  // 오늘 안건·팀원별 자유 메모 칸 잠금 — 보고 있는 회의 기준.
  const noteLocks: NoteLocks = {
    lockOf: field => lockFor(selectedMeetingId, field),
    acquire: field => acquireFor(selectedMeetingId, field),
    release: field => releaseFor(selectedMeetingId, field),
    preview: (field, text) => previewFor(selectedMeetingId, field, text),
    previews: fieldLocks,
  }
  // ESC — 가장 위에 떠 있는 레이어 하나만 닫는다.
  useEffect(() => {
    function onEsc(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      if (workReport.conflict) { e.preventDefault(); e.stopPropagation(); workReport.dismissConflict(); return }
      if (saveConflict) { e.preventDefault(); e.stopPropagation(); setSaveConflict(null); return }
      if (showLeaveMenu) { e.preventDefault(); e.stopPropagation(); setShowLeaveMenu(false); return }
      if (draft) { e.preventDefault(); e.stopPropagation(); setDraft(null); return }
      if (meetingPopupOpen) { e.preventDefault(); e.stopPropagation(); closeMeetingPopup(); return }
      // 야구 창은 운동장(⚾ 야구장) 위에 뜨므로 먼저 닫는다
      if (baseballOpen) { e.preventDefault(); setBaseballOpen(false); return }
      if (playgroundOpen) { e.preventDefault(); setPlaygroundOpen(false); return }
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [saveConflict, draft, workReport, meetingPopupOpen, baseballOpen, playgroundOpen, showLeaveMenu])

  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (dirtyMeetingFieldsRef.current.size === 0) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  // ── 회의 상세: 안건 표 / 업무보고 표 묶음 ─────────────────────────────────
  // 표 데이터는 지금 보고 있는 회의 기준으로 불러온 workReport에서 나온다(다른 회의 데이터면 아직 로딩 중).
  const reportReady = workReport.meetingId === selectedMeetingId && workReport.loaded
  // 회의창 목록의 "아직 없음" 자리 — 받기 전엔 불러오는 중, 조회가 실패했으면 오류 안내와 다시 시도, 받은 뒤에만 빈 목록 문구.
  const retryLine = (onRetry: () => void) => (
    <>불러오지 못했습니다 · <button type="button" onClick={onRetry} className="underline underline-offset-2 hover:text-[#7A8491]">다시 시도</button></>
  )
  const itemsEmptyText = (mtId: string, emptyText: string) =>
    itemsLoadedFor === mtId ? emptyText
      : itemsErrorFor === mtId ? retryLine(() => { setItemsErrorFor(null); void loadMeetingItems(mtId) })
        : '불러오는 중…'
  const reportLoadingText = workReport.loadFailed ? retryLine(() => { void workReport.reload() }) : '불러오는 중…'
  const agendaRows = reportReady ? workReport.items.filter(i => i.kind === 'agenda') : []
  const pinnedAgendaRows = agendaRows.filter(i => i.pinned)
  // 팀장(프로필 역할 lead)은 업무보고 개인란을 두지 않는다 — 회의를 진행하는 쪽이라. 팀장 담당 안건은 오늘 안건 표에 계속 남는다.
  const reportMembers = members
    .filter(m => profileMemberByName(m.name).role !== 'lead')
    .map((m, i) => ({ m, rank: reportMemberOrder.indexOf(m.id), i }))
    .sort((a, b) => (a.rank < 0 ? Infinity : a.rank) - (b.rank < 0 ? Infinity : b.rank) || a.i - b.i)
    .map(x => x.m)
  const reportMemberIds = new Set(reportMembers.map(m => m.id))
  // 오늘 안건 — 담당자를 정한 회의까지만 보이고, 그다음 회의부터는 담당자 업무보고 묶음 맨 위로만 넘어간다.
  const meetingDay = workReport.date ?? ''
  const todayAgendaRows = agendaRows.filter(i => !i.pinned && inTodayAgenda(i, meetingDay, id => reportMemberIds.has(id)))
  const todayOpenCount = todayAgendaRows.filter(i => !workReport.isDoneHere(i)).length
  // 오늘 안건 입력·담당 안건 완료는 팀장만.
  const isLead = currentMember?.role === 'lead'
  // 고정 안건과 오늘 안건은 박스를 따로 둔다(각자 ReportTable 하나).
  const pinnedSections: ReportSection[] = [
    {
      key: 'pinned', items: pinnedAgendaRows, pinnedTone: true,
      addPlaceholder: '+ 고정 안건 추가 (Enter)',
      onAdd: title => workReport.addItem(null, title, 'agenda', true),
    },
  ]
  // 오늘 안건 자유 메모 — 저장소는 팀장의 "팀원별 진행사항" 칸(team_log_meeting_progress, 회의×팀원)을 그대로 쓴다.
  // 팀장은 업무보고 개인란이 없어 그 칸이 비어 있었고, 회의를 진행하는 사람의 메모라 오늘 안건 메모로 맞다(DB 변경 없음).
  const agendaNoteMember = members.find(m => profileMemberByName(m.name).role === 'lead')
  const todayAgendaSections: ReportSection[] = [
    {
      key: 'agenda', items: todayAgendaRows,
      addPlaceholder: '+ 안건 추가 (Enter) — 완료 체크하면 다음 회의부터 사라집니다',
      onAdd: isLead ? title => workReport.addItem(null, title, 'agenda') : undefined,
      onReorder: isLead ? ordered => { void workReport.reorderItems(ordered) } : undefined,
      header: selectedMeeting && agendaNoteMember ? (
        <div className="py-0.5">
          <MemberNote
            key={`${selectedMeeting.id}:agenda-note`}
            meetingId={selectedMeeting.id}
            memberId={agendaNoteMember.id}
            memberName={agendaNoteMember.name}
            label="오늘 안건 메모"
            tone="bg-[#FFFBEB] border-[#F3DB94]"
            placeholder="오늘 안건 자유 메모 — 표에 넣기 애매한 공유사항·논의 흐름 (칸에서 벗어나면 자동 저장)"
            row={progressRowOf(selectedMeeting.id, agendaNoteMember.id)}
            onSaved={saveProgressRow}
            onError={message => showFlash(message, 'error')}
            onUnauthorized={() => router.push('/login')}
            locks={noteLocks}
            readOnly={!isLead}
          />
        </div>
      ) : undefined,
      // stickyHeader가 있으면 업무보고 표와 같은 구조(자유 메모 → 제목행 → 데이터행, 묶음 상자)로 그려진다.
      stickyHeader: (
        <div className="flex items-center gap-2 bg-[#FFFBEB] border border-[#F3DB94] rounded-lg pl-2.5 pr-3 py-1 shadow-[0_1px_2px_rgba(146,100,6,0.12)]">
          <span className="text-[13px] font-semibold text-[#1F2933]">🗂️ 오늘 안건</span>
          <span className="text-[11px] font-medium text-[#92400E] bg-white border border-[#F3DB94] rounded-full px-2 py-px">진행 중 {todayOpenCount}</span>
        </div>
      ),
    },
  ]
  // 업무보고 표 — 팀원마다 한 묶음. 그 팀원이 담당인 (고정이 아닌) 안건도 담당자를 정한 회의부터 같은 행으로 맨 위에 함께 보인다(어느 표에 써도 양쪽에 반영).
  const reportRowsOf = (memberId: string) => reportReady
    ? [...workReport.items.filter(i => i.kind === 'agenda' && !i.pinned && inOwnerSection(i, memberId, meetingDay)), ...workReport.items.filter(i => i.kind === 'report' && i.member_id === memberId)]
    : []
  const openCountOf = (memberId: string) => reportRowsOf(memberId).filter(i => !workReport.isDoneHere(i)).length
  function toggleReportMember(memberId: string) {
    setCollapsedReportMembers(prev => {
      const next = new Set(prev)
      if (next.has(memberId)) next.delete(memberId); else next.add(memberId)
      return next
    })
  }
  const reportSections: ReportSection[] = (reportMemberFilter ? reportMembers.filter(m => m.id === reportMemberFilter) : reportMembers).map(mem => {
    const collapsed = collapsedReportMembers.has(mem.id)
    return {
      key: mem.id,
      collapsed,
      items: reportRowsOf(mem.id),
      // 아래로 내려 표 머리줄이 고정되면 그 밑에 같이 고정되는 이름 줄 — 지금 누구 묶음을 보고 있는지.
      stickyHeader: (
        <div className="flex items-center gap-2 bg-[#F3F7FE] border border-[#D6E2F8] rounded-lg pl-1.5 pr-3 py-1 shadow-[0_1px_2px_rgba(76,127,224,0.12)]">
          <ClickableAvatar member={profileMemberByName(mem.name)} size={22} />
          <span className="text-[13px] font-semibold text-[#1F2933]">{mem.name}</span>
          <span className="text-[11px] font-medium text-[#2F5FC4] bg-white border border-[#D6E2F8] rounded-full px-2 py-px">진행 중 {openCountOf(mem.id)}</span>
        </div>
      ),
      addPlaceholder: `+ ${mem.name} 업무 추가 (Enter)`,
      onAdd: title => workReport.addItem(mem.id, title),
      header: (
        <div className="space-y-1.5 py-0.5">
          <div className="flex items-center gap-2">
            <ClickableAvatar member={profileMemberByName(mem.name)} size={26} />
            <span className="text-[14px] font-bold text-[#1F2933]">{mem.name}</span>
            <span className="text-[11px] text-[#9AA3AE]">진행 중 {openCountOf(mem.id)}</span>
            <button type="button" onClick={() => toggleReportMember(mem.id)} className="ml-auto text-[11.5px] text-[#9AA3AE] hover:text-[#4C7FE0] px-1.5 py-0.5 rounded hover:bg-black/[0.04]">
              {collapsed ? '펼치기 ▸' : '접기 ▾'}
            </button>
          </div>
          {/* 팀원별 자유 메모 — 예전 "팀원별 진행사항" 칸을 그대로 이어 쓴다(지난 회의 진행사항도 여기 보인다).
              오른쪽은 팀장 코멘트(같은 테이블 kind=comment) — 팀장만 쓰고, 팀원에겐 내용이 있을 때만 보인다. */}
          {selectedMeeting && (() => {
            const commentRow = progressRowOf(selectedMeeting.id, mem.id, 'comment')
            const prevComment = prevComments.forMeeting === selectedMeeting.id ? prevComments.rows.find(c => c.member_id === mem.id) : undefined
            const showComment = isLead || !!commentRow?.content.trim() || !!prevComment
            return (
              <div className={showComment ? 'grid grid-cols-1 md:grid-cols-2 gap-2' : ''}>
                <MemberNote
                  key={`${selectedMeeting.id}:${mem.id}`}
                  fill={showComment}
                  meetingId={selectedMeeting.id}
                  memberId={mem.id}
                  memberName={mem.name}
                  row={progressRowOf(selectedMeeting.id, mem.id)}
                  onSaved={saveProgressRow}
                  onError={message => showFlash(message, 'error')}
                  onUnauthorized={() => router.push('/login')}
                  locks={noteLocks}
                />
                {showComment && (
                  <div className="flex flex-col gap-1">
                  {prevComment && (
                    <div className="text-[12.5px] leading-relaxed text-[#5B6570] bg-[#F7FAF8] border border-dashed border-[#BFE3CF] rounded-md px-2.5 py-1.5 whitespace-pre-wrap">
                      <span className="text-[11px] font-medium text-[#2F855A] mr-1.5">지난 코멘트 ({Number(prevComment.meeting_date.slice(5, 7))}/{Number(prevComment.meeting_date.slice(8, 10))})</span>
                      {prevComment.content}
                    </div>
                  )}
                  {(isLead || !!commentRow?.content.trim()) && <MemberNote
                    key={`${selectedMeeting.id}:${mem.id}:comment`}
                    kind="comment"
                    fill
                    meetingId={selectedMeeting.id}
                    memberId={mem.id}
                    memberName={mem.name}
                    label={`${mem.name}님 팀장 코멘트`}
                    tone="bg-[#F0FAF5] border-[#BFE3CF]"
                    placeholder={`💬 ${mem.name}님에게 팀장 코멘트 (칸에서 벗어나면 자동 저장)`}
                    row={commentRow}
                    onSaved={saveProgressRow}
                    onError={message => showFlash(message, 'error')}
                    onUnauthorized={() => router.push('/login')}
                    locks={noteLocks}
                    readOnly={!isLead}
                  />}
                  </div>
                )}
              </div>
            )
          })()}
        </div>
      ),
    }
  })
  // 회의×팀원의 메모(note) 또는 팀장 코멘트(comment) 한 칸.
  function progressRowOf(meetingId: string, memberId: string, kind: ProgressRow['kind'] = 'note') {
    return meetingProgress.find(p => p.meeting_id === meetingId && p.member_id === memberId && p.kind === kind)
  }
  // 팀원 자유 메모 저장 응답 반영 — 더 낮은 version으로는 되돌리지 않는다(늦게 온 응답·realtime 재조회 방어).
  function saveProgressRow(row: ProgressRow) {
    setMeetingProgress(prev => {
      const cur = prev.find(p => p.meeting_id === row.meeting_id && p.member_id === row.member_id && p.kind === row.kind)
      if (cur && cur.version > row.version) return prev
      return [...prev.filter(p => p !== cur), row]
    })
  }
  const reportTableProps = {
    wr: workReport,
    locks: reportLocks,
    members,
    linked: linkedMeetingItems,
    onAddLinked: addLinkedMeetingItem,
    onToggleLinked: (l: LinkedMeetingItem) => { const it = meetingItems.find(i => i.id === l.id); if (it) void toggleMeetingItemDone(it) },
    onCompletePriorAction: (a: Parameters<typeof workReport.completeOpenAction>[0]) => { void workReport.completeOpenAction(a) },
    defaultDue: nextMeetingDate(meetings, selectedMeeting ?? undefined),
    lockAgenda: !isLead,
  }

  // 회의 상세 — 회의록 탭 오른쪽 칸과, 업무 > 팀 일정 캘린더에서 여는 회의창(팝업)이 같은 화면을 쓴다.
  // 데이터(결정/액션·표·잠금)는 모두 selectedMeetingId 기준이라 어느 쪽에서 열어도 같은 회의를 본다.
  const renderMeetingDetail = (mt: Meeting, inPopup: boolean) => {
    // 회의창 본문 박스 — meetingBlocks 순서대로 그린다(왼쪽 ⠿로 끌어서 순서 변경).
    // 글·캡처 카드 칸 — 인력관리의 근태·계약/휴직 칸과 내가 만든 박스가 같은 모양을 쓴다.
    // capture=false면 글만(Ctrl+V 캡처 붙여넣기 무시) + 칸 높이를 낮춘다.
    const memoPanel = (kind: MemoKind, label: ReactNode, inputName: string, items: MeetingItem[], capture = true) => {
      const composer = memoComposers[kind] ?? EMPTY_MEMO_COMPOSER
      return (
                  <div key={kind} className={`border border-[#EEF0F2] rounded-lg bg-[#FAFBFB] flex flex-col ${capture ? 'h-[420px]' : 'h-[300px]'}`}>
                    <div className="flex items-center justify-between px-3 py-2 border-b border-[#EEF0F2] flex-shrink-0">
                      <span className="text-[12.5px] font-semibold text-[#1F2933]">{label}</span>
                      <span className="text-[11px] text-[#9AA3AE]">{itemsLoadedFor === mt.id || items.length > 0 ? `${items.length}건` : ''}</span>
                    </div>
                    <div className="flex-1 min-h-0 overflow-y-auto p-2.5">
                      {items.length === 0 ? (
                        <p className="text-[12px] text-[#B0B8C1] text-center py-6">{itemsEmptyText(mt.id, '기록이 없습니다.')}</p>
                      ) : (
                        <MeetingMemoSection
                          title="" helperText="" placeholder=""
                          items={items}
                          newText="" onNewTextChange={() => {}} onPaste={() => {}} uploading={false} newImage={null}
                          onImageResizeEnd={() => {}} onRemoveImage={() => {}} onSubmit={() => {}}
                          onDeleteItem={deleteMeetingItem}
                          onResizeItemImage={resizeMeetingMemoImage}
                          readOnly
                        />
                      )}
                    </div>
                    {/* 칸 아래 고정 입력줄 — 글이나 캡처(Ctrl+V)를 넣고 + 추가 → 카드로 쌓인다(여러 장 가능) */}
                    <div className="flex-shrink-0 max-h-[55%] overflow-y-auto border-t border-[#EEF0F2] p-2 bg-white rounded-b-lg">
                      <MeetingMemoSection
                        title="" helperText=""
                        placeholder={capture ? `+ ${inputName} 메모 (캡처화면은 Ctrl+V)` : `+ ${inputName} 메모`}
                        items={[]}
                        newText={composer.text}
                        onNewTextChange={v => patchComposer(kind, x => ({ ...x, text: v }))}
                        onPaste={e => { if (capture) handleMemoPaste(kind, e) }}
                        uploading={composer.uploading}
                        newImage={composer.image}
                        onImageResizeEnd={(w, h) => patchComposer(kind, x => ({ ...x, image: x.image && { ...x.image, width: w, height: h } }))}
                        onRemoveImage={() => removeMemoImage(kind)}
                        onSubmit={() => { void submitMeetingMemo(kind) }}
                        submitting={composer.submitting}
                        onDeleteItem={deleteMeetingItem}
                        onResizeItemImage={resizeMeetingMemoImage}
                      />
                    </div>
                  </div>
      )
    }
    // 팀장이 만든 박스 — 만든 회의부터 보이고 삭제한 회의부터 숨는다(카드가 있는 회의엔 계속 보임, lib/customMeetingBlocks).
    const customBlockItems = (id: string) => meetingItems.filter(i => i.kind === 'custom' && i.block_id === id)
    const customBlockNode = (key: string): ReactNode => {
      const id = customBlockIdOf(key)
      const def = id ? customBlocks.find(b => b.id === id) : undefined
      if (!def) return null
      // 칸별 카드(1칸 또는 1행 2열). 2칸→1칸으로 줄였어도 이 회의에 둘째 칸 카드가 있으면 둘째 칸을 남겨 보여준다.
      const col2Items = customBlockItems(columnBlockId(def.id, 1))
      const colCount = def.columns.length === 2 || col2Items.length > 0 ? 2 : 1
      const cols = Array.from({ length: colCount }, (_, i) => ({
        kind: `custom:${columnBlockId(def.id, i)}` as MemoKind,
        label: def.columns[i]?.label || (colCount === 2 ? (i === 0 ? '왼쪽 칸' : '오른쪽 칸') : '이 회의 기록'),
        items: i === 0 ? customBlockItems(def.id) : col2Items,
      }))
      const hasItems = cols.some(c => c.items.length > 0)
      if (!isCustomBlockVisible(def, mt.meeting_date, hasItems)) return null
      const editing = renamingBlock === def.id
      return (
        <section className="mb-8">
          <div className="flex items-center gap-2 flex-wrap mb-2 min-h-[28px]">
            {editing ? (
              <div className="border border-dashed border-[#4C7FE0]/50 rounded-lg px-3 py-2.5 bg-[#F5F8FE]">
                <BlockNameInput
                  initial={def}
                  submitLabel="저장"
                  onSubmit={v => { setRenamingBlock(null); void updateCustomBlock(def.id, v) }}
                  onCancel={() => setRenamingBlock(null)}
                />
              </div>
            ) : (
              <h2 className="text-[15px] font-semibold text-[#1F2933]">{def.icon} {def.label}</h2>
            )}
            {isLead && !editing && (
              <span className="flex items-center gap-0.5 opacity-0 group-hover/blk:opacity-100 focus-within:opacity-100">
                <button type="button" onClick={() => setRenamingBlock(def.id)} title="박스 아이콘·이름·캡처·칸 바꾸기" className="text-[12px] text-[#9AA3AE] hover:text-[#4C7FE0] rounded px-1.5 py-0.5 hover:bg-black/[0.04]">✎ 수정</button>
                <button type="button" onClick={() => { void removeCustomBlock(def.id, mt.meeting_date, hasItems) }} title="박스 삭제" className="text-[12px] text-[#9AA3AE] hover:text-[#D9534F] rounded px-1.5 py-0.5 hover:bg-black/[0.04]">✕ 삭제</button>
              </span>
            )}
          </div>
          <div className={colCount === 2 ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : ''}>
            {cols.map(c => memoPanel(c.kind, c.label, colCount === 2 ? c.label : def.label, c.items, def.capture))}
          </div>
        </section>
      )
    }
    // 박스 추가 입력칸 — afterKey 박스 아래(맨 아래면 null)에 새 박스를 끼운다.
    const addBlockInput = (afterKey: string | null) => (
      <div className="mb-8 flex items-start gap-3 flex-wrap border border-dashed border-[#4C7FE0]/50 rounded-lg px-3 py-2.5 bg-[#F5F8FE]">
        <span className="text-[12.5px] text-[#4C7FE0] font-medium leading-8">새 박스</span>
        <BlockNameInput
          submitLabel="추가"
          onSubmit={v => { setAddingBlockAfter(null); void addCustomBlock(v, afterKey, mt.meeting_date) }}
          onCancel={() => setAddingBlockAfter(null)}
        />
        <span className="text-[11px] text-[#9AA3AE] leading-8">아이콘을 눌러 고르기 · 이 회의부터 계속 보입니다</span>
      </div>
    )
    const blocks: Record<string, ReactNode> = {
      // ① 고정 안건 — 고정 해제할 때까지 매 회의에 이어서 나온다
      pinned: (
        <section className="mb-8">
          <div className="flex items-baseline justify-between gap-3 mb-2 flex-wrap">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h2 className="text-[15px] font-semibold text-[#1F2933]">📌 고정 안건</h2>
            </div>
            {reportReady && <span className="text-[11.5px] text-[#9AA3AE]">{pinnedAgendaRows.length}개</span>}
          </div>
          {reportReady ? (
            <ReportTable agenda pinnedMode sections={pinnedSections} {...reportTableProps} colWidths={agendaColWidths} onColWidthsChange={changeAgendaColWidths} />
          ) : (
            <p className="text-[12.5px] text-[#B0B8C1] py-8 text-center border border-[#E5E8EB] rounded-lg">{reportLoadingText}</p>
          )}
        </section>
      ),
      // ② 오늘 안건 — 완료하면 다음 회의부터 사라지고, 안 끝나면 이어진다
      today: (
        <section className="mb-8">
          <div className="flex items-baseline justify-between gap-3 mb-2 flex-wrap">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h2 className="text-[15px] font-semibold text-[#1F2933]">🗂️ 오늘 안건</h2>
            </div>
            {reportReady && <span className="text-[11.5px] text-[#9AA3AE]">{!isLead && '팀장만 입력 · '}진행 중 {todayOpenCount}</span>}
          </div>
          {reportReady ? (
            <ReportTable agenda sections={todayAgendaSections} {...reportTableProps} colWidths={agendaColWidths} onColWidthsChange={changeAgendaColWidths} />
          ) : (
            <p className="text-[12.5px] text-[#B0B8C1] py-8 text-center border border-[#E5E8EB] rounded-lg">{reportLoadingText}</p>
          )}

        </section>
      ),
      // 👥 인력관리 — 근태·입퇴사·휴직 등 자유 기록(맨 위 칸). 예전 근태/계약휴직 캡처 메모는 아래 2열로 보기만.
      staff: (
        <section className="mb-8">
          <div className="flex items-baseline gap-2.5 flex-wrap mb-2">
            <h2 className="text-[15px] font-semibold text-[#1F2933]">👥 인력관리</h2>
          </div>
          <div className="border border-[#E5E8EB] rounded-lg p-4 space-y-3">
            <CollabAgendaField
              meetingId={mt.id}
              initialText={mt.agenda}
              resetToken={`${mt.id}:${agendaResetNonce}`}
              savedSignal={agendaSavedSignal}
              onSyncRequest={snap => { void syncAgendaFromServer(snap).finally(flushAgendaSyncWaiters) }}
              lock={lockFor(mt.id, 'agenda')}
              onAcquire={() => acquireFor(mt.id, 'agenda')}
              onTyping={text => previewFor(mt.id, 'agenda', text)}
              syncNonce={agendaSyncNonce}
              previews={fieldLocks}
              onChange={() => markMeetingFieldDirty('agenda')}
              onBlur={text => {
                markMeetingFieldClean('agenda')
                const mid = mt.id
                void saveAgendaField(mid, text, { text: mt.agenda, version: mt.agenda_version }).finally(() => releaseFor(mid, 'agenda'))
              }}
              rows={4}
              placeholder="인력관리 메모 — 칸에서 벗어나면 자동 저장됩니다."
              className="w-full min-h-[96px] text-[14.5px] text-[#3A4249] leading-relaxed border border-[#E5E8EB] rounded-md px-3 py-2.5 focus:outline-none focus:border-[#4C7FE0] resize-y"
            />
            {/* 근태 · 계약/휴직 — 크기 고정 두 칸, 넘치면 칸 안에서 스크롤(캡처는 돋보기로 크게 본다) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {([['memo', '🕘 근태'], ['contract_leave', '📄 계약/휴직']] as const).map(([kind, label]) =>
                memoPanel(kind, label, label.slice(2).trim(), meetingItems.filter(i => i.kind === kind)))}
            </div>
          </div>
        </section>
      ),
      // ③ 업무보고 — 팀원마다 자유 메모 + 업무 행
      report: (
        <section className="mb-8">
          <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h2 className="text-[15px] font-semibold text-[#1F2933]">📋 업무보고</h2>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {[{ id: null as string | null, name: '전체' }, ...reportMembers.map(m => ({ id: m.id as string | null, name: m.name }))].map(chip => {
                const on = reportMemberFilter === chip.id
                // 팀원 칩은 팀장이 끌어서 업무보고 순서를 바꾼다(팀 전체에 같은 순서로 보임).
                const movable = isLead && !!chip.id
                const chipId = chip.id ?? ''
                const dropLine = movable && memberChipDrag && memberChipDrag !== chipId && memberChipDropAt?.id === chipId ? memberChipDropAt.after : null
                return (
                  <button
                    key={chip.id ?? 'all'}
                    type="button"
                    onClick={() => setReportMemberFilter(chip.id)}
                    draggable={movable}
                    title={movable ? '끌어서 업무보고 팀원 순서 바꾸기' : undefined}
                    onDragStart={movable ? e => {
                      e.dataTransfer.effectAllowed = 'move'
                      e.dataTransfer.setData('text/plain', chipId)
                      setMemberChipDrag(chipId)
                    } : undefined}
                    onDragEnd={movable ? () => { setMemberChipDrag(null); setMemberChipDropAt(null) } : undefined}
                    onDragOver={movable ? e => {
                      if (!memberChipDrag) return
                      e.preventDefault()
                      e.dataTransfer.dropEffect = 'move'
                      const r = e.currentTarget.getBoundingClientRect()
                      const after = e.clientX > r.left + r.width / 2
                      if (memberChipDropAt?.id !== chipId || memberChipDropAt.after !== after) setMemberChipDropAt({ id: chipId, after })
                    } : undefined}
                    onDrop={movable ? e => {
                      if (!memberChipDrag) return
                      e.preventDefault()
                      const r = e.currentTarget.getBoundingClientRect()
                      void dropMemberChip(reportMembers.map(m => m.id), chipId, e.clientX > r.left + r.width / 2)
                    } : undefined}
                    className={`relative text-[12px] rounded-full px-2.5 py-1 ${movable ? 'cursor-grab active:cursor-grabbing' : ''} ${memberChipDrag === chipId && movable ? 'opacity-40' : ''} ${on ? 'bg-[#4C7FE0] text-white' : 'bg-white text-[#7A8491] border border-[#E5E8EB] hover:border-[#4C7FE0]/50'}`}
                  >
                    {dropLine !== null && <span className={`absolute top-0.5 bottom-0.5 w-0.5 bg-[#4C7FE0] rounded-full pointer-events-none ${dropLine ? '-right-1' : '-left-1'}`} />}
                    {chip.name}{chip.id && reportReady ? <span className="ml-1 opacity-70">{openCountOf(chip.id)}</span> : null}
                  </button>
                )
              })}
            </div>
          </div>
          {reportReady ? (
            <ReportTable agenda={false} sections={reportSections} {...reportTableProps} colWidths={reportColWidths} onColWidthsChange={changeReportColWidths} />
          ) : (
            <p className="text-[12.5px] text-[#B0B8C1] py-8 text-center border border-[#E5E8EB] rounded-lg">{reportLoadingText}</p>
          )}
          <p className="mt-2 text-[11px] text-[#9AA3AE]">방향키·Tab으로 칸 이동 · 담당자는 Space로 열고 Enter로 선택 · 완료는 Space · 칸에서 벗어나면 자동 저장 · +액션은 기한 날짜로 담당자 일정에 자동 등록</p>
        </section>
      ),
      // ③ 결정사항 / ④ 액션아이템
      decisions: (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
          <div className="border border-[#E5E8EB] rounded-lg p-4">
            <h2 className="text-[15px] font-semibold text-[#1F2933] mb-2">결정사항</h2>
            {meetingItems.filter(i => i.kind === 'decision').length === 0 && (
              <p className="text-[12.5px] text-[#B0B8C1] mb-2">{itemsEmptyText(mt.id, '아직 결정사항이 없습니다.')}</p>
            )}
            <ul className="space-y-1.5 mb-2">
              {meetingItems.filter(i => i.kind === 'decision').map(item => (
                <li key={item.id} className="flex items-start gap-2 text-[13.5px] text-[#3A4249] group">
                  <span className="text-[#4C7FE0] flex-shrink-0">•</span>
                  <span className="flex-1">{item.content}</span>
                  {reportTitleById(item.report_item_id) && <span title={reportSourceById(item.report_item_id)} className="text-[11px] text-[#4C7FE0] bg-[#4C7FE0]/[0.08] rounded-full px-1.5 py-0.5 flex-shrink-0 max-w-[160px] truncate">↗ {reportTitleById(item.report_item_id)}</span>}
                  <button onClick={() => deleteMeetingItem(item)} className="text-[11px] text-[#C4CBD2] hover:text-red-500 opacity-0 group-hover:opacity-100 flex-shrink-0">✕</button>
                </li>
              ))}
            </ul>
            <form
              onSubmit={async e => { e.preventDefault(); if (await addMeetingItem('decision', newDecisionText)) setNewDecisionText('') }}
              className="flex gap-1.5"
            >
              <input
                value={newDecisionText} onChange={e => setNewDecisionText(e.target.value)}
                placeholder="+ 결정사항 추가 (Enter)" className="flex-1 text-[13px] border border-[#E5E8EB] rounded-md px-2.5 py-1.5 focus:outline-none focus:border-[#4C7FE0]"
              />
            </form>
          </div>

          <div className="border border-[#E5E8EB] rounded-lg p-4">
            <h2 className="text-[15px] font-semibold text-[#1F2933] mb-2">액션아이템</h2>
            {meetingItems.filter(i => i.kind === 'action').length === 0 && (
              <p className="text-[12.5px] text-[#B0B8C1] mb-2">{itemsEmptyText(mt.id, '아직 액션아이템이 없습니다.')}</p>
            )}
            <ul className="space-y-1.5 mb-2">
              {meetingItems.filter(i => i.kind === 'action').map(item => (
                <li key={item.id} className="flex items-center gap-2 text-[13.5px] group">
                  <input type="checkbox" checked={item.done} onChange={() => toggleMeetingItemDone(item)} className="flex-shrink-0" />
                  <span className={`flex-1 min-w-0 ${item.done ? 'line-through text-[#B0B8C1]' : 'text-[#3A4249]'}`}>{item.content}</span>
                  {parseAttendees(item.owner).map(name => (
                    <span key={name} className="text-[11px] text-[#7A8491] bg-[#F3F4F6] rounded-full px-1.5 py-0.5 flex-shrink-0">{name}</span>
                  ))}
                  {reportTitleById(item.report_item_id) && <span title={reportSourceById(item.report_item_id)} className="text-[11px] text-[#4C7FE0] bg-[#4C7FE0]/[0.08] rounded-full px-1.5 py-0.5 flex-shrink-0 max-w-[120px] truncate">↗ {reportTitleById(item.report_item_id)}</span>}
                  {item.due_date && <span className="text-[11px] text-[#7A8491] flex-shrink-0">{fmtDay(item.due_date)}</span>}
                  <button onClick={() => deleteMeetingItem(item)} title="삭제 — 연결된 일정도 함께 삭제됩니다" className="text-[11px] text-[#C4CBD2] hover:text-red-500 opacity-0 group-hover:opacity-100 flex-shrink-0">✕</button>
                </li>
              ))}
            </ul>
            <div className="flex gap-1.5 flex-wrap items-center">
              <input
                value={newActionText} onChange={e => setNewActionText(e.target.value)}
                placeholder="+ 액션아이템" className="flex-1 min-w-[140px] text-[13px] border border-[#E5E8EB] rounded-md px-2.5 py-1.5 focus:outline-none focus:border-[#4C7FE0]"
              />
              {newActionOwners.map(name => (
                <span key={name} className="inline-flex items-center gap-1 text-[12px] text-[#4C7FE0] bg-[#4C7FE0]/10 rounded-full pl-2 pr-1 py-1 flex-shrink-0">
                  {name}
                  <button type="button" onClick={() => setNewActionOwners(prev => prev.filter(n => n !== name))} className="hover:text-red-500">✕</button>
                </span>
              ))}
              {members.filter(m => !newActionOwners.includes(m.name)).length > 0 && (
                <select
                  value=""
                  onChange={e => { const v = e.target.value; if (v) setNewActionOwners(prev => [...prev, v]) }}
                  className="text-[13px] border border-[#E5E8EB] rounded-md px-2 py-1.5 bg-white"
                >
                  <option value="">+ 담당자</option>
                  {members.filter(m => !newActionOwners.includes(m.name)).map(m => <option key={m.id} value={m.name}>{m.name}</option>)}
                </select>
              )}
              <input type="date" value={newActionDue} onChange={e => setNewActionDue(e.target.value)} title="기한 — 담당자 일정 캘린더에 이 날짜로 올라갑니다" className="text-[13px] border border-[#E5E8EB] rounded-md px-2 py-1.5" />
              <button
                onClick={async () => { if (await addMeetingItem('action', newActionText, joinAttendees(newActionOwners), newActionDue)) { setNewActionText(''); setNewActionOwners([]); setNewActionDue('') } }}
                className="text-[13px] font-medium text-white bg-[#4C7FE0] hover:bg-[#3A6CC8] rounded-md px-3 py-1.5"
              >
                추가
              </button>
            </div>
          </div>
        </section>
      ),
    }
    return (
        <div className="px-5 sm:px-8 py-6 sm:py-8">
          {!inPopup && <button onClick={() => guardComposerAnd('switch-meeting', () => setSelectedMeetingId(null))} className="sm:hidden text-[12.5px] text-[#7A8491] mb-3">‹ 목록</button>}
          <div className="flex items-start justify-between gap-3 mb-1">
            {!inPopup && <button
              type="button"
              onClick={() => setMeetingListCollapsed(v => !v)}
              title={meetingListCollapsed ? '회의 목록 펼치기' : '회의 목록 접고 넓게 보기'}
              className="hidden sm:flex flex-shrink-0 mt-2 w-7 h-7 items-center justify-center text-[13px] text-[#9AA3AE] hover:text-[#1F2933] rounded-md hover:bg-black/[0.04]"
            >{meetingListCollapsed ? '»' : '«'}</button>}
            <input
              key={`mt-title-${mt.id}-${mt.title}`}
              defaultValue={mt.title === UNTITLED_MEETING && focusTitleMeetingId === mt.id ? '' : mt.title}
              autoFocus={focusTitleMeetingId === mt.id}
              placeholder="회의 제목을 입력해 주세요"
              onChange={() => markMeetingFieldDirty('title')}
              onBlur={e => {
                markMeetingFieldClean('title')
                setFocusTitleMeetingId(null)
                const v = e.target.value.trim()
                if (v && v !== mt.title) updateMeetingField(mt, { title: v })
              }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) (e.target as HTMLInputElement).blur() }}
              className="flex-1 min-w-0 text-[26px] font-semibold text-[#1F2933] border border-transparent hover:border-[#E5E8EB] focus:border-[#4C7FE0] rounded-md px-2 py-1 -mx-1 focus:outline-none placeholder:text-[#C9CFD5]"
            />
            <div className="flex items-center gap-1 flex-shrink-0 relative">
              {previousMeeting && (
                <button
                  onClick={() => setShowPrevMeeting(p => !p)}
                  title={`직전 회의: ${previousMeeting.title}`}
                  className={`text-[12.5px] px-2.5 py-1 rounded-md transition-colors ${showPrevMeeting ? 'bg-[#4C7FE0]/10 text-[#4C7FE0] font-medium' : 'text-[#7A8491] hover:text-[#1F2933] hover:bg-black/[0.04]'}`}
                >
                  {showPrevMeeting ? '이전 회의 닫기' : '이전 회의 보기'}
                </button>
              )}
              <button onClick={() => setMeetingMenuOpen(p => !p)} className="text-[14px] text-[#7A8491] hover:text-[#1F2933] px-2 py-1 rounded-md hover:bg-black/[0.04]">···</button>
              {meetingMenuOpen && (
                <div className="absolute right-0 top-9 bg-white border border-[#EEF0F2] rounded-lg shadow-sm py-1 w-44 z-30">
                  <button onClick={() => copyMeetingMarkdown(mt)} className="w-full text-left text-[12.5px] text-[#3A4249] hover:bg-[#F7F8F8] px-3 py-1.5">마크다운으로 복사</button>
                  <button onClick={() => deleteMeeting(mt)} className="w-full text-left text-[12.5px] text-red-500 hover:bg-[#F7F8F8] px-3 py-1.5">삭제</button>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap mb-6">
            <input
              key={`mt-date-${mt.id}-${mt.meeting_date}`}
              type="date" defaultValue={mt.meeting_date}
              onChange={() => markMeetingFieldDirty('meeting_date')}
              onBlur={e => {
                markMeetingFieldClean('meeting_date')
                const v = e.target.value
                if (v && v !== mt.meeting_date) updateMeetingField(mt, { meeting_date: v })
              }}
              className="text-[12.5px] text-[#7A8491] border border-[#E5E8EB] rounded-md px-2 py-1 bg-white focus:outline-none focus:border-[#4C7FE0]"
            />
            <input
              key={`mt-time-${mt.id}-${mt.meeting_time}`}
              type="time" defaultValue={mt.meeting_time}
              onChange={() => markMeetingFieldDirty('meeting_time')}
              onBlur={e => {
                markMeetingFieldClean('meeting_time')
                const v = e.target.value
                if (v !== mt.meeting_time) updateMeetingField(mt, { meeting_time: v })
              }}
              className="text-[12.5px] text-[#7A8491] border border-[#E5E8EB] rounded-md px-2 py-1 bg-white focus:outline-none focus:border-[#4C7FE0]"
            />
            <input
              key={`mt-att-${mt.id}-${mt.attendees}`}
              defaultValue={mt.attendees}
              onChange={() => markMeetingFieldDirty('attendees')}
              onBlur={e => {
                markMeetingFieldClean('attendees')
                const v = e.target.value.trim()
                if (v !== mt.attendees) updateMeetingField(mt, { attendees: v })
              }}
              placeholder="참석자 (쉼표로 구분)"
              className="flex-1 min-w-[180px] text-[12.5px] text-[#7A8491] border border-[#E5E8EB] rounded-md px-2 py-1 focus:outline-none focus:border-[#4C7FE0]"
            />
          </div>

          {showPrevMeeting && previousMeeting && (
            <div className="mb-6 bg-[#FAFBFB] border border-[#EEF0F2] rounded-xl p-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <p className="text-[12.5px] font-semibold text-[#1F2933]">
                  직전 회의 · {previousMeeting.title}
                  <span className="ml-2 font-normal text-[#7A8491]">{fmtMeetingDay(previousMeeting.meeting_date)}</span>
                </p>
                <button
                  onClick={() => guardComposerAnd('switch-meeting', () => { setSelectedMeetingId(previousMeeting.id); setShowPrevMeeting(false) })}
                  className="text-[11.5px] text-[#7A8491] hover:text-[#4C7FE0] flex-shrink-0"
                >
                  이 회의로 이동 →
                </button>
              </div>
              <p className="text-[11.5px] text-[#9AA3AE] mb-2">안건·업무보고의 지난 내용은 표의 &quot;지난 논의/지난 업데이트&quot; 열에서 바로 볼 수 있어요.</p>

              {prevMeetingItems.filter(i => i.kind === 'action' && !i.done).length > 0 && (
                <div className="mb-3">
                  <p className="text-[11.5px] font-semibold text-[#4B1528] mb-1">미완료 액션아이템</p>
                  <ul className="space-y-1">
                    {prevMeetingItems.filter(i => i.kind === 'action' && !i.done).map(item => (
                      <li key={item.id} className="flex items-center gap-2 text-[12.5px] text-[#3A4249]">
                        <span className="text-[#B0B8C1]">☐</span>
                        <span className="flex-1">{item.content}</span>
                        {parseAttendees(item.owner).map(name => (
                          <span key={name} className="text-[11px] text-[#7A8491] bg-[#F3F4F6] rounded-full px-1.5 py-0.5">{name}</span>
                        ))}
                        {item.due_date && <span className="text-[11px] text-[#7A8491]">{fmtDay(item.due_date)}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {prevMeetingItems.filter(i => i.kind === 'decision').length > 0 && (
                <div className="mb-3">
                  <p className="text-[11.5px] font-semibold text-[#1F2933] mb-1">결정사항</p>
                  <ul className="space-y-1">
                    {prevMeetingItems.filter(i => i.kind === 'decision').map(item => (
                      <li key={item.id} className="flex items-start gap-2 text-[12.5px] text-[#3A4249]">
                        <span className="text-[#4C7FE0]">•</span>
                        <span className="flex-1">{item.content}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {previousMeeting.agenda.trim() && (
                <details>
                  <summary className="text-[11.5px] text-[#7A8491] cursor-pointer hover:text-[#4C7FE0]">메모 펼치기</summary>
                  <p className="mt-2 text-[12.5px] text-[#3A4249] leading-relaxed whitespace-pre-wrap break-words max-h-[280px] overflow-y-auto">
                    {previousMeeting.agenda}
                  </p>
                </details>
              )}
            </div>
          )}

          {meetingBlocks.map(key => {
            const node = key in blocks ? blocks[key] : customBlockNode(key)
            if (!node) return null
            const dropLine = blockDrag && blockDrag !== key && blockDropAt?.key === key ? blockDropAt.after : null
            return (
              <Fragment key={key}>
              <div
                data-meeting-block={key}
                className={`relative flow-root group/blk ${blockDrag === key ? 'opacity-40' : ''}`}
              >
                {/* 박스 왼쪽 여백의 끌기 손잡이 — 팀장에게만, 박스 위에 마우스를 올리면 보인다 */}
                {isLead && <span
                  draggable
                  onDragStart={e => {
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', key)
                    const head = e.currentTarget.parentElement?.querySelector('h2')
                    if (head) e.dataTransfer.setDragImage(head, 16, 12)
                    // 손잡이를 감싼 스크롤 상자(회의창 팝업 본문 등) — 없으면 페이지 자체
                    let sc: HTMLElement | null = e.currentTarget.parentElement
                    while (sc && !(/(auto|scroll)/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement
                    blockDragScrollRef.current = sc ?? (document.scrollingElement as HTMLElement | null)
                    setBlockDrag(key)
                  }}
                  onDragEnd={() => { setBlockDrag(null); setBlockDropAt(null) }}
                  title="끌어서 박스 순서 바꾸기"
                  className="absolute -left-5 sm:-left-6 top-0.5 w-5 h-6 flex items-center justify-center text-[14px] leading-none select-none cursor-grab active:cursor-grabbing text-[#C4CBD2] hover:text-[#4C7FE0] opacity-0 group-hover/blk:opacity-100 rounded hover:bg-black/[0.04]"
                >⠿</span>}
                {/* 손잡이 아래 + — 이 박스 바로 아래에 새 박스 추가(팀장만) */}
                {isLead && <button
                  type="button"
                  onClick={() => setAddingBlockAfter(key)}
                  title="이 박스 아래에 새 박스 추가"
                  className="absolute -left-5 sm:-left-6 top-7 w-5 h-5 flex items-center justify-center text-[14px] leading-none text-[#C4CBD2] hover:text-[#4C7FE0] opacity-0 group-hover/blk:opacity-100 focus:opacity-100 rounded hover:bg-black/[0.04]"
                >+</button>}
                {dropLine !== null && <div className={`absolute left-0 right-0 h-0.5 bg-[#4C7FE0] rounded-full pointer-events-none ${dropLine ? 'bottom-4' : '-top-4'}`} />}
                {node}
              </div>
              {addingBlockAfter === key && addBlockInput(key)}
              </Fragment>
            )
          })}
          {isLead && (addingBlockAfter === '__end' ? addBlockInput(null) : (
            <button type="button" onClick={() => setAddingBlockAfter('__end')} className="mb-8 w-full text-[12.5px] text-[#9AA3AE] hover:text-[#4C7FE0] border border-dashed border-[#E5E8EB] hover:border-[#4C7FE0]/50 rounded-lg py-2.5">
              + 박스 추가 <span className="text-[11px]">(박스 왼쪽 + 로 원하는 위치에 넣을 수도 있어요)</span>
            </button>
          ))}
          {/* 맨 아래 여백 — 업무보고 마지막 팀원 묶음까지 화면 위로 올려 고정 이름 줄이 그 팀원으로 바뀌게 한다 */}
          <div aria-hidden className="h-[60vh]" />

        </div>
    )
  }

  // 팀 나무 계절 도감을 완성한 겨울처럼 메뉴줄 하늘이 어두우면 메뉴줄 글자만 흰색으로(검색 결과 등 흰 팝업은 그대로).
  // hook이라 아래 "불러오는 중" 조기 return보다 위에 둔다.
  const seasonDark = useSeasonHeaderDark()
  // 메뉴줄(데스크톱)과 모바일 줄에 알림·바로가기·프로필이 둘 다 그려져(하나는 CSS로 숨김) 조회·실시간 채널이 두 벌씩 돌았다.
  // 지금 화면 폭에 맞는 쪽 하나만 그린다. 서버 렌더·첫 수화 땐 null이라 둘 다 안 그리고 바로 다음 렌더에 붙는다(2026-11-23).
  const isSmUp = useSyncExternalStore(subscribeSmUp, getSmUpSnapshot, getSmUpServerSnapshot)

  // 예전엔 loadAll(업무·회의·일정 7개 API)이 끝날 때까지 화면 전체를 "불러오는 중..."으로 막았다.
  // 홈(일상) 박스들은 그 데이터를 쓰지 않으니 메뉴줄과 홈은 바로 그리고,
  // 그 데이터가 필요한 화면(업무·일정·회의록·개인 등)만 loaded 전까지 아래에서 "불러오는 중..."을 보인다.

  const SECTION_LABEL: Record<Section, string> = { life: '일상', work: '업무', meetings: '회의록', schedule: '일정', goals: '연간계획', retro: '회고', archiving: '아카이빙', team: '팀', history: '연혁', quiz: '연상퀴즈', personal: '개인' }
  // 메뉴마다 아주 은은한 색 포인트 하나씩 — 진한 원색 대신 태그/뱃지에도 이미 쓰는 수준의 muted 톤.
  const SECTION_ACCENT: Record<Section, string> = { life: '#4C7FE0', work: '#D97706', meetings: '#7C3AED', schedule: '#059669', goals: '#DB2777', retro: '#DB2777', archiving: '#6B7280', team: '#0891B2', history: '#B45309', quiz: '#7C3AED', personal: '#0EA5E9' }
  const SECTION_ICON: Record<Section, string> = { life: '🏠', work: '🗂️', meetings: '📝', schedule: '📅', goals: '🗓️', retro: '🪞', archiving: '📁', team: '👥', history: '📖', quiz: '🎨', personal: '👤' }
  // 상단 메뉴 — 팀 일정·목표·회고·아카이빙은 업무 허브의 서브탭으로 들어갔다.
  // 회의록 탭은 회의창(팝업)이 대신해서 메뉴에서 숨겼다(section 'meetings' 코드는 남겨 둠 — 다시 켜려면 여기에 추가).
  // 연혁·연상퀴즈도 메뉴에서 숨기고 일상(홈) 탭의 박스로 들어간다 — 그 화면에 있는 동안엔 일상을 켜 둔다.
  const SECTIONS: Section[] = ['life', 'work', 'team', 'personal']
  const isNavActive = (s: Section) => section === s || (s === 'work' && hubTab !== null) || (s === 'life' && (section === 'history' || section === 'quiz'))
  const onNav = (s: Section) => { if (s === 'work') goHub('summary'); else setSection(s) }
  // 상단 강아지 알약 → 홈으로 가서 강아지 박스로 스크롤
  const goToPet = () => {
    setSection('life')
    setTimeout(() => document.getElementById('pet-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80)
  }
  const HUB_TABS: { tab: HubTab; label: string }[] = [
    { tab: 'summary', label: '요약' }, { tab: 'tasks', label: 'R&R' }, { tab: 'routine', label: '루틴' }, { tab: 'goals', label: '연간계획' }, { tab: 'retro', label: '회고' }, { tab: 'archiving', label: '아카이빙' },
  ]
  // 상단 세부탭 바 — 업무(허브)와 팀이 같은 바를 쓴다. 지금 고른 세부탭만 파란 알약으로 강조.
  const subTabs: { key: string; label: string; active: boolean; onSelect: () => void }[] | null = hubTab
    ? HUB_TABS.map(({ tab, label }) => ({ key: tab, label, active: hubTab === tab, onSelect: () => goHub(tab) }))
    : section === 'team'
      ? TEAM_VIEWS.map(({ key, label }) => ({ key, label, active: teamView === key, onSelect: () => setTeamView(key) }))
      : null

  return (
    <div className="h-screen overflow-hidden bg-[#F7F8F8] flex flex-col">
      <ActionItemReminderModal onPrefetchMeeting={prefetchMeetingById} onNavigate={target => guardComposerAnd('switch-meeting', () => {
        const m = target.section === 'meetings' ? meetings.find(x => x.id === target.meetingId) : undefined
        if (m) showMeeting(m)
        else if (target.section === 'work') goHub('tasks')
        else if (target.section === 'meetings') goHub('summary') // 목록에 없는 회의면 팀 달력으로
        else setSection(target.section)
      })} />
      <ActionItemReminderWidget onPrefetchMeeting={prefetchMeetingById} onEventsRemoved={ids => setEvents(prev => prev.filter(ev => !ids.includes(ev.id)))} onGoToMeeting={id => guardComposerAnd('switch-meeting', () => {
        const m = meetings.find(x => x.id === id)
        if (m) showMeeting(m)
        else goHub('summary')
      })} />
      {quizOpen && quizEnabled && <QuizModal onClose={() => setQuizOpen(false)} />}
      {/* ── 상단 메뉴바 ── */}
      <header className={`hidden sm:flex items-center ${subTabs ? 'h-14' : 'h-16 border-b border-stone-100'} px-6 flex-shrink-0 bg-white relative isolate`}>
        {/* 팀 나무 계절 도감 보상 — 메뉴줄 가로 전체 뒤 층에만 그린다(배치·크기 불변). */}
        <SeasonHeaderBand />
        <div className="w-full max-w-[80%] mx-auto grid grid-cols-[1fr_auto_1fr] items-center">
          <p className={`font-semibold text-sm justify-self-start whitespace-nowrap flex-shrink-0 flex items-center gap-2 ${seasonDark ? 'text-white' : 'text-gray-900'}`}>인사관리팀<SeasonCompleteChip /></p>
          <nav className="flex items-center gap-1.5 justify-self-center">
            {SECTIONS.map(s => {
              const accent = SECTION_ACCENT[s]
              const active = isNavActive(s)
              return (
                <button
                  key={s}
                  onClick={() => onNav(s)}
                  className={`flex items-center gap-1.5 px-4 py-2.5 rounded-full text-[14.5px] whitespace-nowrap flex-shrink-0 transition-colors ${
                    active ? `font-medium${seasonDark ? ' ring-1 ring-white/25' : ''}` : seasonDark ? 'text-white/80 hover:bg-white/10' : 'text-gray-500 hover:bg-gray-50'
                  }`}
                  style={active ? (seasonDark ? { backgroundColor: 'rgba(255,255,255,0.15)', color: '#fff' } : { backgroundColor: `${accent}1A`, color: accent }) : undefined}
                >
                  <span aria-hidden className="text-[13px]" style={{ color: seasonDark ? '#fff' : accent, opacity: active ? 1 : seasonDark ? 0.7 : 0.55 }}>
                    {SECTION_ICON[s]}
                  </span>
                  {SECTION_LABEL[s]}
                </button>
              )
            })}
          </nav>
          <div className="flex items-center gap-3 justify-self-end">
            {petCall && (
              <button onClick={goToPet} className="text-[12.5px] font-semibold px-3 py-1.5 rounded-full bg-[#F0A24A] text-white whitespace-nowrap" title="팀 강아지">
                {petCall}
              </button>
            )}
            {quizTurn && (
              <button onClick={() => setQuizOpen(true)} className="text-[12.5px] font-semibold px-3 py-1.5 rounded-full bg-[#4C7FE0] text-white animate-pulse whitespace-nowrap" title="연상퀴즈 내 차례">
                🎨 {quizTurn === 'draw' ? '그릴 차례' : '맞힐 차례'}
              </button>
            )}
            <div className="relative">
              <input
                value={globalSearch}
                onChange={e => { setGlobalSearch(e.target.value); setGlobalSearchOpen(true) }}
                onFocus={() => setGlobalSearchOpen(true)}
                onBlur={() => setTimeout(() => setGlobalSearchOpen(false), 150)}
                placeholder="🔍 회의록·일정 검색"
                className="text-[12px] border border-gray-200 rounded-full px-3 py-1.5 w-36 focus:w-60 transition-all bg-white focus:outline-none focus:border-[#4C7FE0]"
              />
              {globalSearchOpen && globalSearch.trim() && (
                <div className="absolute right-0 top-9 w-80 max-h-[70vh] overflow-y-auto bg-white border border-[#EEF0F2] rounded-lg shadow-lg z-30 py-2">
                  {globalSearchResults.meetings.length === 0 && globalSearchResults.events.length === 0 && (
                    <p className="text-[12px] text-gray-400 px-3 py-2">검색 결과가 없습니다.</p>
                  )}
                  {globalSearchResults.meetings.length > 0 && (
                    <div className="px-2 py-1">
                      <p className="text-[10.5px] font-semibold text-gray-400 px-1.5 mb-1">회의록</p>
                      {globalSearchResults.meetings.map(m => (
                        <button
                          key={m.id}
                          {...meetingPrefetchProps(m)}
                          onMouseDown={() => goToSearchedMeeting(m)}
                          className="w-full text-left text-[12.5px] text-gray-700 hover:bg-gray-50 rounded-md px-1.5 py-1.5 truncate"
                        >
                          {m.title} <span className="text-gray-400">· {fmtMeetingDay(m.meeting_date)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {globalSearchResults.events.length > 0 && (
                    <div className="px-2 py-1">
                      <p className="text-[10.5px] font-semibold text-gray-400 px-1.5 mb-1">일정</p>
                      {globalSearchResults.events.map(ev => (
                        <button
                          key={ev.id}
                          onMouseDown={() => goToSearchedEvent(ev)}
                          className="w-full text-left text-[12.5px] text-gray-700 hover:bg-gray-50 rounded-md px-1.5 py-1.5 truncate"
                        >
                          {ev.title} <span className="text-gray-400">· {fmtDay(ev.event_date)} · {ev.assignee}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => { setPlaygroundOpen(v => !v); setBaseballOpen(false) }}
              title="오늘의 운동장"
              aria-label="오늘의 운동장"
              className={`w-7 h-7 flex items-center justify-center rounded-full text-[14px] transition-colors ${playgroundOpen ? 'bg-[#E8EFFC] ring-1 ring-[#4C7FE0]' : 'hover:bg-gray-100'}`}
            >
              <GamepadIcon size={17} className="text-[#4C7FE0]" />
            </button>
            {isSmUp === true && (<>
              <QuickLinks />
              <NotificationBell onNavigate={handleNotificationNavigate} />
              <ProfileButton fallbackName={author} className={`text-[11.5px] max-w-[140px] ${seasonDark ? 'text-white/85' : 'text-gray-500'}`} />
            </>)}
          </div>
        </div>
      </header>

      {/* ── 세부탭(업무 허브·팀) ── 메뉴 바와 경계선 없이 붙여 한 덩어리로(헤더는 subTabs가 있으면 아래 선을 뺀다).
           메뉴는 알약, 세부탭은 밑줄 탭 — 모양을 달리해 위아래 관계가 보이게. 고른 세부탭만 파란 밑줄·글자 */}
      {subTabs && (
        <div className="hidden sm:flex h-[34px] px-6 flex-shrink-0 items-stretch justify-center bg-white border-b border-stone-100">
          <div role="tablist" className="flex items-stretch gap-6 overflow-x-auto">
            {subTabs.map(t => (
              <button
                key={t.key}
                role="tab"
                aria-selected={t.active}
                onClick={t.onSelect}
                className={`flex-shrink-0 px-0.5 border-b-2 text-[13px] transition-colors duration-150 ${t.active
                  ? 'border-[#4C7FE0] text-[#4C7FE0] font-semibold'
                  : 'border-transparent text-[#7A8491] hover:text-[#1F2933]'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <main className="flex-1 min-w-0 min-h-0 overflow-hidden flex flex-col">
        <div className="flex-shrink-0 px-4 pt-4">
          {/* 모바일 상단 섹션 탭 */}
          <div className="sm:hidden mb-2 flex gap-1.5 overflow-x-auto pb-1">
            {petCall && (
              <button onClick={goToPet} className="flex-shrink-0 text-xs px-3 py-1.5 rounded-full bg-[#F0A24A] text-white font-semibold" title="팀 강아지">{petCall}</button>
            )}
            {quizTurn && (
              <button onClick={() => setQuizOpen(true)} className="flex-shrink-0 text-xs px-3 py-1.5 rounded-full bg-[#4C7FE0] text-white font-semibold animate-pulse" title="연상퀴즈 내 차례">
                🎨 {quizTurn === 'draw' ? '그릴 차례' : '맞힐 차례'}
              </button>
            )}
            {SECTIONS.map(s => (
              <button key={s} onClick={() => onNav(s)} className={`flex-shrink-0 text-xs px-3 py-1.5 rounded-full ${isNavActive(s) ? 'bg-[#4C7FE0] text-white' : 'bg-white text-gray-500 border border-gray-200'}`}>{SECTION_LABEL[s]}</button>
            ))}
          </div>
          {subTabs && (
            <div className="sm:hidden mb-2 flex gap-1 overflow-x-auto pb-1">
              {subTabs.map(t => (
                <button key={t.key} onClick={t.onSelect} className={`flex-shrink-0 text-[11.5px] px-2.5 py-1 rounded-md ${t.active ? 'bg-[#4C7FE0] text-white font-medium' : 'text-gray-500'}`}>{t.label}</button>
              ))}
            </div>
          )}

          {loadError && <p className="text-xs text-red-500 bg-red-50 rounded-lg px-3 py-2 mb-2">{loadError}</p>}

          <div className="sm:hidden flex items-center gap-2 text-[11.5px] text-gray-500 mb-2">
            <button type="button" onClick={() => { setPlaygroundOpen(v => !v); setBaseballOpen(false) }} aria-label="오늘의 운동장(모바일)"
              className={`w-7 h-7 flex items-center justify-center rounded-full text-[14px] ${playgroundOpen ? 'bg-[#E8EFFC] ring-1 ring-[#4C7FE0]' : 'bg-white border border-gray-200'}`}><GamepadIcon size={16} className="text-[#4C7FE0]" /></button>
            {isSmUp === false && (<>
              <QuickLinks />
              <NotificationBell onNavigate={handleNotificationNavigate} />
              <ProfileButton fallbackName={author} />
            </>)}
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col w-full max-w-[80%] mx-auto">
        {loaded && section === 'meetings' && (
          <div className="flex-1 min-h-0 flex flex-col">
            {/* Header */}
            <div className="flex-shrink-0 px-6 pt-2 pb-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h1 className="text-[23px] font-semibold text-[#1F2933]">회의록</h1>
                  <p className="text-[13.5px] text-[#7A8491] mt-1">회의 내용을 기록하고 결정사항과 후속 업무를 관리하세요.</p>
                </div>
                <button
                  onClick={() => createMeeting()}
                  className="text-[13px] font-medium text-white bg-[#4C7FE0] hover:bg-[#3A6CC8] rounded-lg px-4 py-2.5 flex-shrink-0"
                >
                  + 새 회의
                </button>
              </div>
            </div>

            {/* Date Navigation */}
            <div className="flex-shrink-0 pb-3 flex items-center justify-center gap-1.5">
              <button onClick={prevMeetingMonth} className="w-7 h-7 flex items-center justify-center text-[#7A8491] hover:text-[#1F2933] rounded-md hover:bg-black/[0.03]">‹</button>
              <p className="text-[15px] font-semibold text-[#1F2933] w-[104px] text-center">{meetingYear}년 {meetingMonth}월</p>
              <button onClick={nextMeetingMonth} className="w-7 h-7 flex items-center justify-center text-[#7A8491] hover:text-[#1F2933] rounded-md hover:bg-black/[0.03]">›</button>
              <button onClick={gotoMeetingToday} className="ml-1.5 text-[12px] text-[#7A8491] hover:text-[#4C7FE0] border border-[#E5E8EB] rounded-md px-2.5 py-1">오늘</button>
            </div>

            {/* Toolbar */}
            <div className="flex-shrink-0 px-6 pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 border-b border-[#EEF0F2]">
              <div className="flex items-center gap-1 flex-wrap">
                {(['전체', '내회의', '이번주', '이번달'] as MeetingFilter[]).map(f => (
                  <button
                    key={f} onClick={() => selectMeetingFilter(f)}
                    className={`text-[12px] px-2.5 py-1 rounded-md transition-colors flex-shrink-0 ${meetingFilter === f ? 'bg-[#1F2933] text-white' : 'text-[#7A8491] hover:bg-black/[0.04]'}`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <input
                value={meetingSearch} onChange={e => setMeetingSearch(e.target.value)}
                placeholder="🔍 회의 검색"
                className="w-full sm:w-[260px] text-[13px] border border-[#E5E8EB] rounded-md px-3 py-1.5 focus:outline-none focus:border-[#4C7FE0] bg-white"
              />
            </div>

            {/* Workspace */}
            <div className="flex-1 min-h-0 flex">
              {/* Meeting List */}
              <div className={`${selectedMeetingId ? (meetingListCollapsed ? 'hidden' : 'hidden sm:block') : 'block'} w-full sm:w-[300px] flex-shrink-0 border-r border-[#EEF0F2] overflow-y-auto`}>
                <p className="text-[13px] font-semibold text-[#1F2933] px-4 pt-4 pb-2">최근 회의</p>
                {filteredMeetings.length === 0 ? (
                  <p className="text-[12.5px] text-[#B0B8C1] px-4 py-6">{meetings.length === 0 ? '아직 회의가 없습니다.' : '검색 결과가 없습니다.'}</p>
                ) : (
                  <div>
                    {meetingListRows.map(row => row.kind === 'single' ? (
                      <div
                        key={row.meeting.id}
                        onClick={() => guardComposerAnd('switch-meeting', () => setSelectedMeetingId(row.meeting.id))}
                        onMouseEnter={() => setHoveredKey(`meeting:${row.meeting.id}`)}
                        onMouseLeave={() => setHoveredKey(null)}
                        className={`px-4 py-3 cursor-pointer border-b border-l-2 border-b-[#F2F3F5] transition-colors ${selectedMeetingId === row.meeting.id ? 'bg-[#4C7FE0]/[0.06] border-l-[#4C7FE0]' : 'border-l-transparent hover:bg-[#F7F8F8]'}`}
                      >
                        <p className="text-[14px] font-semibold text-[#1F2933] truncate">{row.meeting.title}</p>
                        <p className="text-[12px] text-[#7A8491] mt-1">
                          {fmtMeetingDay(row.meeting.meeting_date)}{row.meeting.meeting_time && ` · ${row.meeting.meeting_time}`}
                        </p>
                        {row.meeting.attendees && <p className="text-[12px] text-[#B0B8C1] mt-0.5 truncate">{row.meeting.attendees}</p>}
                        {row.meeting.agenda && <p className="text-[12px] text-[#B0B8C1] mt-1 truncate">{row.meeting.agenda}</p>}
                      </div>
                    ) : (
                      <div key={`group-${row.title}`}>
                        <div
                          onClick={() => setWeeklyGroupExpanded(p => !p)}
                          className="px-4 py-3 cursor-pointer flex items-center gap-2 border-b border-l-2 border-b-[#F2F3F5] border-l-transparent hover:bg-[#F7F8F8]"
                        >
                          <div className="flex-1 min-w-0">
                            <p className="text-[14px] font-semibold text-[#1F2933] truncate">{row.title}</p>
                            <p className="text-[12px] text-[#7A8491] mt-1">{row.meetings.length}회 · 최근 {fmtMeetingDay(row.meetings[0].meeting_date)}</p>
                          </div>
                          <span className="text-[10px] text-[#7A8491] leading-none w-3 flex-shrink-0 text-right">{weeklyGroupExpanded ? '▼' : '▸'}</span>
                        </div>
                        {weeklyGroupExpanded && [...row.meetings].reverse().map(m => (
                          <div
                            key={m.id}
                            onClick={() => guardComposerAnd('switch-meeting', () => setSelectedMeetingId(m.id))}
                            onMouseEnter={() => setHoveredKey(`meeting:${m.id}`)}
                            onMouseLeave={() => setHoveredKey(null)}
                            className={`pl-9 pr-4 py-2.5 cursor-pointer border-b border-l-2 border-b-[#F2F3F5] transition-colors ${selectedMeetingId === m.id ? 'bg-[#4C7FE0]/[0.06] border-l-[#4C7FE0]' : 'border-l-transparent hover:bg-[#F7F8F8]'}`}
                          >
                            <p className="text-[13px] font-medium text-[#3A4249] truncate">
                              {fmtMeetingDayFull(m.meeting_date)}{m.meeting_time && ` · ${m.meeting_time}`}
                            </p>
                            {m.attendees && <p className="text-[11.5px] text-[#B0B8C1] mt-0.5 truncate">{m.attendees}</p>}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Meeting Detail */}
              <div className={`${selectedMeetingId ? 'block' : 'hidden sm:block'} flex-1 min-w-0 overflow-y-auto`}>
                {!selectedMeeting ? (
                  <div className="h-full flex flex-col items-center justify-center gap-3 px-6">
                    <p className="text-[13.5px] text-[#B0B8C1] text-center leading-relaxed">회의를 선택하면<br />회의 내용이 여기에 표시됩니다.</p>
                    <button onClick={() => createMeeting()} className="text-[12.5px] font-medium text-white bg-[#4C7FE0] hover:bg-[#3A6CC8] rounded-lg px-3.5 py-2">+ 첫 회의 기록</button>
                  </div>
                ) : (
                  renderMeetingDetail(selectedMeeting, false)
                )}
              </div>
            </div>
          </div>
        )}
        {/* 회의록 탭일 때도 이 컨테이너는 숨기기만 한다 — 언마운트하면 keep-alive 탭까지 같이 사라진다. */}
        <div className={section === 'meetings' ? 'hidden' : (section === 'schedule' || section === 'quiz') ? 'flex-1 min-h-0 overflow-hidden flex flex-col' : 'flex-1 min-h-0 overflow-y-auto px-4 pb-8'}>
        <div className={(section === 'schedule' || section === 'quiz') ? 'contents' : 'w-full space-y-5'}>
          {/* ══ 일상 (쉼터: 한마디·메뉴투표·룰렛·낙서) ══ */}
          {isMounted('life') && (
            <div className={section === 'life' ? 'space-y-5' : 'hidden'}>
              {quizEnabled && <QuizTurnBanner onGoToQuiz={() => setQuizOpen(true)} />}
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-gray-500">일상 · 쉼터</p>
                <div className="flex items-center gap-2">
                  {currentMember?.role === 'lead' && (
                    <button onClick={() => { void setQuizEnabled(!quizEnabled) }} className="text-[11.5px] text-gray-400 hover:text-[#5B54C4]" title="팀장만 보임 · 끄면 연상퀴즈 박스·알림·자동 시작이 모두 숨겨져요(기록은 보존)">
                      🎨 연상퀴즈 {quizEnabled ? '켜짐' : '꺼짐'}
                    </button>
                  )}
                  <Link href="/fun/settings/members" className="text-[11.5px] text-gray-400 hover:text-[#5B54C4]">⚙ 멤버 관리</Link>
                  <Link href="/fun/stats" className="text-[11.5px] text-gray-400 hover:text-[#5B54C4]">📊 기록</Link>
                </div>
              </div>
              {/* 1행(4칸): 오늘의 한마디 · 팀 운명 · 오늘의 팀 운세 · 오늘의 운세 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch">
                <div className="[&>div]:h-full"><DailyMessage /></div>
                <TeamFate compact />
                <TeamLottery />
                <DailyFortuneCard />
              </div>
              {/* 2행(4칸): 팀 나무 · 한 판(서류탑 / 룰렛 탭) · 연상퀴즈(메뉴 대신 이 박스로 들어간다) · 연혁(여기서 넘겨 보고, 전체 보기로 연혁 화면) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch">
                <div className="[&>div]:h-full"><TeamTree /></div>
                <MenuRouletteTabs />
                {/* 3칸: 팀 강아지(연상퀴즈 자리). 퀴즈를 다시 켜면 퀴즈 박스는 아래 줄에 따로 나온다 */}
                <div className="min-h-[300px]" id="pet-card"><PetCard /></div>
                <HistoryCard onOpenAll={() => setSection('history')} />
              </div>
              {quizEnabled && <div className="min-h-[200px] max-w-[420px]"><QuizStatusCard onGoToQuiz={() => setQuizOpen(true)} /></div>}
              {/* 3행: 낙서 보드 */}
              <DoodleBoard />
            </div>
          )}

          {/* 홈 밖의 화면은 loadAll 데이터를 쓰므로 받기 전엔 그리지 않는다 */}
          {!loaded && section !== 'life' && (
            <div className="py-20 text-center text-sm text-gray-400">불러오는 중...</div>
          )}
          {loaded && (<>
          {/* ══ 업무 ══ */}
          {section === 'work' && workTab === 'calendar' && (
            <RoutineCalendar />
          )}
          {section === 'work' && workTab === 'tasks' && groups.length > 0 && (
            <div className="flex items-center gap-1 overflow-x-auto">
              <button
                onClick={() => setActiveGroupId(null)}
                className={`flex-shrink-0 px-2.5 py-1 rounded-full text-[12px] transition-colors ${activeGroupId === null ? 'bg-[#4C7FE0]/10 text-[#4C7FE0] font-medium' : 'text-gray-400 hover:bg-white'}`}
              >
                전체
              </button>
              {groups.map(g => (
                <button
                  key={g.id}
                  onClick={() => setActiveGroupId(g.id)}
                  className={`flex-shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] transition-colors ${activeGroupId === g.id ? 'bg-[#4C7FE0]/10 text-[#4C7FE0] font-medium' : 'text-gray-400 hover:bg-white'}`}
                >
                  <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: g.color }} />
                  <span className="truncate">{g.name}</span>
                </button>
              ))}
            </div>
          )}
          {/* R&R 메모 페이지(팝업) */}
          {memoItemId && (() => {
            const g = groups.find(x => x.items.some(i => i.id === memoItemId))
            const it = g?.items.find(i => i.id === memoItemId)
            if (!g || !it) return null
            return (
              <RrMemoPanel
                key={it.id}
                item={it}
                groupName={g.name}
                me={currentMember}
                onClose={() => setMemoItemId(null)}
                onTogglePin={() => void togglePinItem(it)}
                onCountChange={n => setRrCounts(prev => (prev[it.id] === n ? prev : { ...prev, [it.id]: n }))}
              />
            )
          })()}
          {section === 'work' && workTab === 'tasks' && (
            // 오른쪽 "살려주세요" 칸은 익명채팅 SOS로 옮겨 R&R만 전체 폭으로 쓴다.
            <div className="grid grid-cols-1 gap-5 items-start">
            <div className="space-y-5 min-w-0">
              {upcomingReports.length > 0 && (
                <div className="bg-white rounded-2xl border border-stone-100 shadow-sm p-4">
                  <p className="text-xs font-semibold text-gray-500 mb-2">다가오는 보고일정</p>
                  <ul className="space-y-1.5">
                    {upcomingReports.map(s => (
                      <li key={s.id} className="flex items-center gap-2 text-sm">
                        <span className="text-[11px] font-medium text-[#4C7FE0] bg-[#4C7FE0]/10 rounded-full px-2 py-0.5 flex-shrink-0">{fmtDay(s.entry_date)}</span>
                        <span className="text-gray-800 truncate">{s.title}</span>
                        <span className="text-[11px] text-gray-400 flex-shrink-0">{s.author} · {s.itemTitle}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex items-center gap-2">
                <select value={filterAuthor} onChange={e => setFilterAuthor(e.target.value)} className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs bg-white">
                  {authors.map(a => <option key={a} value={a}>{a}</option>)}
                </select>
                <select value={filterType} onChange={e => setFilterType(e.target.value as '전체' | '업무기록' | '보고일정')} className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs bg-white">
                  <option value="전체">전체 유형</option>
                  <option value="업무기록">업무기록</option>
                  <option value="보고일정">보고일정</option>
                </select>
              </div>

              {/* 팀원(그룹) 카드를 한 줄에 모두 — 넓은 화면은 그룹 수만큼 열, 좁으면 2열·1열로 */}
              <div
                className="grid gap-4 items-start grid-cols-1 md:grid-cols-2 xl:[grid-template-columns:repeat(var(--rr-cols),minmax(0,1fr))]"
                style={{ '--rr-cols': Math.max(1, visibleGroups.length) } as React.CSSProperties}
              >
                {visibleGroups.map(g => (
                  <div
                    key={g.id}
                    onDragOver={e => { if (!dragGroupId) return; e.preventDefault(); if (dragOverGroupId !== g.id) setDragOverGroupId(g.id) }}
                    onDrop={e => { e.preventDefault(); if (dragGroupId) void moveGroup(dragGroupId, g.id); setDragGroupId(null); setDragOverGroupId(null) }}
                    className={`bg-white rounded-2xl border shadow-sm overflow-hidden min-w-0 transition-colors ${dragGroupId && dragOverGroupId === g.id && dragGroupId !== g.id ? 'border-[#4C7FE0] ring-2 ring-[#4C7FE0]/20' : 'border-stone-100'} ${dragGroupId === g.id ? 'opacity-50' : ''}`}
                  >
                    <div className="flex items-center gap-2 px-4 py-3 border-b border-stone-100 group">
                      {/* ⠿ 끌어서 팀원 순서 바꾸기 — 한 명만 보고 있을 땐 순서가 의미 없어 숨긴다 */}
                      {activeGroupId === null && (
                        <span
                          draggable
                          onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', g.id); setDragGroupId(g.id) }}
                          onDragEnd={() => { setDragGroupId(null); setDragOverGroupId(null) }}
                          title="끌어서 순서 바꾸기"
                          className="text-[13px] leading-none text-gray-300 hover:text-gray-500 cursor-grab active:cursor-grabbing select-none -ml-1.5 flex-shrink-0"
                        >⠿</span>
                      )}
                      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: g.color }} />
                      {editingGroupId === g.id ? (
                        <input
                          value={editGroupName} autoFocus
                          onChange={e => setEditGroupName(e.target.value)}
                          onBlur={() => saveEditGroup(g.id)}
                          onKeyDown={e => { if (e.key === 'Enter') saveEditGroup(g.id); if (e.key === 'Escape') setEditingGroupId(null) }}
                          className="text-sm font-semibold text-gray-800 border border-[#4C7FE0]/40 rounded px-1.5 py-0.5 flex-1"
                        />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800 flex-1">{g.name}</p>
                      )}
                      <button onClick={() => startEditGroup(g)} className="text-[11px] text-gray-300 hover:text-[#4C7FE0] opacity-0 group-hover:opacity-100 transition-opacity px-1">수정</button>
                      <button onClick={() => deleteGroup(g)} className="text-[11px] text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity px-1">삭제</button>
                    </div>

                    <div className="divide-y divide-stone-100">
                      {/* 📌 프로젝트로 고정한 R&R이 위로(고정끼리는 원래 순서) */}
                      {[...g.items].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)).map(item => {
                        const expanded = !collapsedItems.has(item.id)
                        const visibleSubtasks = item.subtasks.filter(matchesFilter)
                        const form = subForm[item.id] ?? EMPTY_SUB_FORM
                        const pinAllowed = canPinRr(currentMember, g.name)
                        const memoCount = rrCounts[item.id] ?? 0
                        return (
                          <div
                            key={item.id}
                            onDragOver={e => {
                              // 같은 카드 + 같은 고정 여부끼리만 놓을 수 있다(고정 행은 항상 위에 모이므로)
                              if (!dragItem || dragItem.groupId !== g.id || dragItem.pinned !== !!item.pinned) return
                              e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'
                              const r = e.currentTarget.getBoundingClientRect()
                              const before = e.clientY < r.top + r.height / 2
                              if (itemDropAt?.id !== item.id || itemDropAt.before !== before) setItemDropAt({ id: item.id, before })
                            }}
                            onDrop={e => {
                              if (!dragItem || dragItem.groupId !== g.id) return
                              e.preventDefault(); e.stopPropagation()
                              if (itemDropAt?.id === item.id) void moveItem(g.id, dragItem.id, item.id, itemDropAt.before)
                              setDragItem(null); setItemDropAt(null)
                            }}
                            className={`relative px-3 py-2 ${item.pinned ? 'bg-[#FFFBEB]' : ''} ${dragItem?.id === item.id ? 'opacity-40' : ''}`}
                          >
                            {/* 놓을 자리 표시선 */}
                            {dragItem && dragItem.id !== item.id && itemDropAt?.id === item.id && (
                              <span aria-hidden className={`pointer-events-none absolute left-2 right-2 h-0.5 rounded-full bg-[#4C7FE0] ${itemDropAt.before ? '-top-px' : '-bottom-px'}`} />
                            )}
                            {/* 좁은 열에서도 업무명이 잘리지 않게 — 상태는 점, 업무명은 줄바꿈, 고정·수정·삭제는 마우스를 올렸을 때만 자리를 차지 */}
                            <div className="flex items-start gap-1.5 cursor-pointer group" onClick={() => toggleExpand(item.id)}>
                              {/* ⠿ 끌어서 행 순서 바꾸기(같은 팀원 카드 안) — 마우스를 올렸을 때만 진하게 */}
                              {g.items.length > 1 && (
                                <span
                                  draggable
                                  onClick={e => e.stopPropagation()}
                                  onDragStart={e => { e.stopPropagation(); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', item.id); setDragItem({ id: item.id, groupId: g.id, pinned: !!item.pinned }) }}
                                  onDragEnd={() => { setDragItem(null); setItemDropAt(null) }}
                                  title="끌어서 순서 바꾸기"
                                  className="text-[12px] leading-5 text-gray-200 group-hover:text-gray-400 hover:!text-gray-600 cursor-grab active:cursor-grabbing select-none -ml-1 flex-shrink-0"
                                >⠿</span>
                              )}
                              <span className={`text-gray-300 text-[9px] leading-5 transition-transform flex-shrink-0 ${expanded ? 'rotate-90' : ''}`}>▶</span>
                              <button
                                onClick={e => { e.stopPropagation(); cycleStatus(item) }}
                                title={`${STATUS_LABEL[item.status]} (눌러서 상태 바꾸기)`}
                                aria-label={`상태: ${STATUS_LABEL[item.status]}`}
                                className="flex-shrink-0 w-3 h-5 flex items-center justify-center"
                              >
                                <span className={`w-2 h-2 rounded-full ${STATUS_DOT[item.status]}`} />
                              </button>
                              {editingItemId === item.id ? (
                                <input
                                  value={editItemTitle} autoFocus onClick={e => e.stopPropagation()}
                                  onChange={e => setEditItemTitle(e.target.value)}
                                  onBlur={() => saveEditItem(item.id)}
                                  onKeyDown={e => { if (e.key === 'Enter') saveEditItem(item.id); if (e.key === 'Escape') setEditingItemId(null) }}
                                  className="text-sm border border-[#4C7FE0]/40 rounded px-1.5 py-0.5 flex-1"
                                />
                              ) : (
                                <div className="flex-1 min-w-0 leading-5">
                                  {item.pinned && <span className="text-[11px] mr-0.5" title="프로젝트로 고정됨">📌</span>}
                                  {/* 업무명 → R&R 메모 페이지(회차 기록). 빈 자리를 누르면 지금처럼 하위 기록 토글 */}
                                  <button
                                    type="button"
                                    onClick={e => { e.stopPropagation(); setMemoItemId(item.id) }}
                                    title="메모 페이지 열기"
                                    className={`text-[13px] text-left break-words [word-break:keep-all] hover:text-[#2F5FC4] hover:underline underline-offset-2 ${item.status === 'done' ? 'text-gray-400' : item.pinned ? 'font-semibold text-gray-900' : 'text-gray-800'}`}
                                  >
                                    {item.title}
                                  </button>
                                  {memoCount > 0 && <span className="ml-1 inline-block align-middle text-[10px] leading-4 text-[#2F5FC4] bg-[#EAF1FD] rounded-full px-1.5 whitespace-nowrap" title="회차 기록 수">회차 {memoCount}</span>}
                                </div>
                              )}
                              {pinAllowed && (
                                <button onClick={e => { e.stopPropagation(); void togglePinItem(item) }} title={item.pinned ? '고정 해제' : '프로젝트로 고정(맨 위로)'} className="hidden group-hover:inline text-[11px] leading-5 text-gray-400 hover:text-[#B7791F] flex-shrink-0 whitespace-nowrap">
                                  {item.pinned ? '해제' : '고정'}
                                </button>
                              )}
                              {item.subtasks.length > 0 && <span className="text-[10.5px] leading-5 text-gray-400 flex-shrink-0 whitespace-nowrap" title="하위 기록 수">{item.subtasks.length}건</span>}
                              <button onClick={e => startEditItem(item, e)} className="hidden group-hover:inline text-[11px] leading-5 text-gray-400 hover:text-[#4C7FE0] flex-shrink-0 whitespace-nowrap">수정</button>
                              <button onClick={e => deleteItem(item, e)} className="hidden group-hover:inline text-[11px] leading-5 text-gray-400 hover:text-red-500 flex-shrink-0 whitespace-nowrap">삭제</button>
                            </div>

                            {/* 세부업무 = 이 R&R(중분류)의 소분류. 상태 점 아래로 가는 옅은 세로 안내선 + 업무명보다 한 칸 들여쓴 줄 목록.
                                세부 내용은 업무명 → 메모 창에서 보므로 여기선 제목·날짜만 */}
                            {expanded && (
                              <div className={`relative mt-1 mb-0.5 ${g.items.length > 1 ? 'ml-[30px]' : 'ml-[20px]'}`}>
                                <span aria-hidden className="absolute left-0 top-0 bottom-1.5 w-px bg-stone-200/70" />
                                {visibleSubtasks.length === 0 && <p className="pl-3 py-1 text-[11px] text-gray-300">세부업무 없음</p>}
                                {visibleSubtasks.map(s => (
                                  editingSubtaskId === s.id ? (
                                    <div key={s.id} className="ml-2 my-1 rounded-lg bg-white ring-1 ring-[#4C7FE0]/30 shadow-sm p-2 space-y-1.5">
                                      <input
                                        value={editSubForm.title} autoFocus
                                        onChange={e => setEditSubForm(prev => ({ ...prev, title: e.target.value }))}
                                        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) saveEditSubtask(s.id); if (e.key === 'Escape') setEditingSubtaskId(null) }}
                                        className="w-full bg-transparent outline-none text-[12px] text-gray-800"
                                      />
                                      <div className="flex items-center gap-1.5">
                                        <select value={editSubForm.type} onChange={e => setEditSubForm(prev => ({ ...prev, type: e.target.value as '업무기록' | '보고일정' }))} className="bg-stone-50 rounded px-1 py-0.5 text-[10.5px] text-gray-600 outline-none">
                                          <option value="업무기록">업무기록</option>
                                          <option value="보고일정">보고일정</option>
                                        </select>
                                        <input type="date" value={editSubForm.date} onChange={e => setEditSubForm(prev => ({ ...prev, date: e.target.value }))} className="bg-stone-50 rounded px-1 py-0.5 text-[10.5px] text-gray-600 outline-none" />
                                        <button onClick={() => setEditingSubtaskId(null)} className="ml-auto text-[10.5px] text-gray-400 hover:text-gray-600 px-1">취소</button>
                                        <button onClick={() => saveEditSubtask(s.id)} className="text-[10.5px] font-medium text-[#2F5FC4] hover:text-[#1E4AA8] px-1">저장</button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div key={s.id} className="group/sub ml-1 pl-[6px] pr-1.5 flex items-center gap-2 h-[24px] rounded-md hover:bg-[#F4F6F9] transition-colors">
                                      <span className={`w-[5px] h-[5px] rounded-full flex-shrink-0 ${s.entry_type === '보고일정' ? 'bg-[#4C7FE0]' : 'border border-gray-300'}`} />
                                      <p className="flex-1 min-w-0 truncate text-[12px] text-gray-600 group-hover/sub:text-gray-900" title={s.title}>{s.title}</p>
                                      {s.entry_type === '보고일정' && <span className="text-[9.5px] font-medium text-[#4C7FE0] bg-[#EEF3FD] rounded px-1 leading-[15px] flex-shrink-0">보고</span>}
                                      <span className="text-[10px] text-gray-300 tabular-nums flex-shrink-0 group-hover/sub:hidden">{fmtDay(s.entry_date)}</span>
                                      <span className="hidden group-hover/sub:flex items-center gap-2 flex-shrink-0">
                                        <button onClick={() => startEditSubtask(s)} className="text-[10px] text-gray-400 hover:text-[#4C7FE0]">수정</button>
                                        <button onClick={() => deleteSubtask(s)} className="text-[10px] text-gray-400 hover:text-red-500">삭제</button>
                                      </span>
                                    </div>
                                  )
                                ))}

                                <form onSubmit={e => handleAddSubtask(item, e)} className="ml-1 pl-[6px] pr-1.5 flex items-center gap-2 h-[24px]">
                                  <span className="w-[5px] text-[11px] leading-none text-gray-300 flex-shrink-0 text-center">+</span>
                                  <input
                                    value={form.title}
                                    placeholder="세부업무 추가"
                                    onChange={e => setSubForm(prev => ({ ...prev, [item.id]: { ...form, title: e.target.value } }))}
                                    className="flex-1 min-w-0 bg-transparent outline-none text-[12px] text-gray-700 placeholder:text-gray-300 focus:placeholder:text-gray-400"
                                  />
                                </form>
                              </div>
                            )}
                          </div>
                        )
                      })}

                      <form onSubmit={e => handleAddItem(g.id, e)} className="flex gap-1.5 px-3 py-2.5">
                        <input value={newItemTitle[g.id] ?? ''} placeholder="+ 항목 추가" onChange={e => setNewItemTitle(prev => ({ ...prev, [g.id]: e.target.value }))} className="flex-1 min-w-0 border border-gray-200 rounded-lg px-2.5 py-1.5 text-[12.5px]" />
                        <button type="submit" className="text-[11.5px] font-medium text-[#4C7FE0] px-1.5 whitespace-nowrap flex-shrink-0">추가</button>
                      </form>
                    </div>
                  </div>
                ))}
              </div>

              {activeGroupId === null && (
                <form onSubmit={handleAddGroup} className="bg-white rounded-2xl border border-stone-100 shadow-sm p-4 flex gap-2">
                  <input value={newGroupName} onChange={e => setNewGroupName(e.target.value)} placeholder="+ 그룹 추가 (예: 채용, 평가보상)" className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                  <button type="submit" className="bg-[#4C7FE0] hover:bg-[#3A6CC8] text-white rounded-lg px-4 py-2 text-sm font-medium">추가</button>
                </form>
              )}
            </div>
            </div>
          )}

          {/* ══ 일정 ══ */}
          {section === 'schedule' && (
            <>
              {/* 상단 고정 영역 */}
              <div className="flex-shrink-0 px-4 pt-2">
              {/* 한 줄 툴바 — 왼쪽: 월 이동 · 오늘 | 팀원 필터, 오른쪽: 공휴일 · 패밀리데이 · 휴가 · + 일정
                  (예전의 "일정" 제목/설명과 태그 필터 칩은 업무 > 요약 탭에선 중복이라 뺐다) */}
              <div className="flex items-center justify-between gap-3 flex-wrap mb-3 pb-3 border-b border-[#EEF0F2]">
                <div className="flex items-center gap-3 flex-wrap min-w-0">
                  <div className="flex items-center gap-0.5">
                    <button onClick={prevMonth} aria-label="이전 달" className="w-7 h-7 flex items-center justify-center text-[#7A8491] hover:text-[#1F2933] rounded-md hover:bg-black/[0.04]">‹</button>
                    <p className="text-[15px] font-semibold text-[#1F2933] w-[100px] text-center">{calYear}년 {calMonthNum}월</p>
                    <button onClick={nextMonth} aria-label="다음 달" className="w-7 h-7 flex items-center justify-center text-[#7A8491] hover:text-[#1F2933] rounded-md hover:bg-black/[0.04]">›</button>
                    <button onClick={gotoToday} className="ml-1 text-[12px] text-[#7A8491] hover:text-[#4C7FE0] border border-[#E5E8EB] rounded-md px-2.5 py-1">오늘</button>
                  </div>
                  <span className="w-px h-5 bg-[#E5E8EB]" aria-hidden />
                  <div className="flex items-center gap-1 flex-wrap">
                    <button
                      onClick={() => setSelectedMember(null)}
                      className={`text-[12px] px-2.5 py-1 rounded-md transition-colors ${selectedMember === null ? 'bg-[#1F2933] text-white' : 'text-[#7A8491] hover:bg-black/[0.04]'}`}
                    >
                      전체
                    </button>
                    {members.map(m => (
                      <button
                        key={m.id}
                        onClick={() => setSelectedMember(m.name)}
                        className={`text-[12px] px-2.5 py-1 rounded-md transition-colors ${selectedMember === m.name ? 'bg-[#1F2933] text-white' : 'text-[#7A8491] hover:bg-black/[0.04]'}`}
                      >
                        {m.name}
                      </button>
                    ))}
                    <button onClick={() => setShowMemberManager(p => !p)} title="팀원 관리" aria-label="팀원 관리" className="text-[12px] text-[#B0B8C1] hover:text-[#4C7FE0] px-1.5">⚙</button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => { setCalExpandAll(p => !p); setExpandedCalCell(null) }}
                    title="업무가 3건 이상인 칸을 모두 펼치거나 접습니다"
                    className={`text-[12px] font-medium rounded-md px-2.5 py-1.5 border transition-colors ${calExpandAll ? 'bg-[#1F2933] border-[#1F2933] text-white' : 'border-[#E5E8EB] text-[#5B6472] hover:bg-black/[0.04]'}`}
                  >
                    {calExpandAll ? '모두 접기' : '모두 펼치기'}
                  </button>
                  <button
                    onClick={() => setShowHolidayManager(p => !p)}
                    className={`text-[12px] font-medium rounded-md px-2.5 py-1.5 transition-colors ${showHolidayManager ? 'bg-[#FFE4E6] text-[#BE123C]' : 'text-[#BE123C] hover:bg-[#FFF1F2]'}`}
                  >
                    🎊 공휴일
                  </button>
                  <button
                    onClick={() => setShowFamilyDayManager(p => !p)}
                    className={`text-[12px] font-medium rounded-md px-2.5 py-1.5 transition-colors ${showFamilyDayManager ? 'bg-[#FEF3E2] text-[#B45309]' : 'text-[#B45309] hover:bg-[#FFF8EC]'}`}
                  >
                    🎉 패밀리데이
                  </button>
                  <button
                    onClick={() => setShowCommunityManager(p => !p)}
                    className={`text-[12px] font-medium rounded-md px-2.5 py-1.5 transition-colors ${showCommunityManager ? 'bg-[#E3F0FA] text-[#2F6E9F]' : 'text-[#2F6E9F] hover:bg-[#F2F8FD]'}`}
                  >
                    🤝 커뮤니티데이
                  </button>
                  <div className="relative">
                    <button
                      onClick={() => setShowLeaveMenu(p => !p)}
                      className={`text-[12px] font-medium rounded-md px-2.5 py-1.5 transition-colors ${showLeaveMenu ? 'bg-[#D1FAE5] text-[#065F46]' : 'text-[#065F46] hover:bg-[#ECFDF5]'}`}
                    >
                      🌴 휴가 ▾
                    </button>
                    {showLeaveMenu && (
                      <div className="absolute right-0 top-9 bg-white border border-[#EEF0F2] rounded-lg shadow-sm py-1 w-32 z-20">
                        {Array.from(LEAVE_TAGS).map(t => (
                          <button
                            key={t}
                            onClick={() => {
                              setDraft({ id: null, title: t, date: todayStr(), assignee: members[0]?.name ?? '', tag: t, note: '', status: null })
                              setShowLeaveMenu(false)
                            }}
                            className="w-full text-left text-[12.5px] text-[#3A4249] hover:bg-[#F7F8F8] px-3 py-1.5"
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => setDraft({ id: null, title: '', date: todayStr(), assignee: members[0]?.name ?? '', tag: '', note: '', status: null })}
                    className="ml-1 text-[12.5px] font-medium text-white bg-[#4C7FE0] hover:bg-[#3A6CC8] rounded-md px-3.5 py-1.5"
                  >
                    + 일정
                  </button>
                </div>
              </div>

              {showHolidayManager && (
                <div className="mb-4 bg-[#FFF1F2] border border-[#FECDD3] rounded-xl px-4 py-3">
                  <p className="text-[12px] font-semibold text-[#BE123C] mb-2.5">🎊 공휴일 관리</p>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {holidays.length === 0 && <span className="text-[11.5px] text-[#FB7185]">등록된 공휴일이 없습니다.</span>}
                    {holidays.map(h => (
                      <span key={h.id} className="flex items-center gap-1.5 text-[11.5px] text-[#BE123C] bg-white border border-[#FECDD3] rounded-lg px-2.5 py-1">
                        🎊 {h.date} {h.name}
                        <button onClick={() => removeHoliday(h.id)} className="text-[#FDA4AF] hover:text-red-500 leading-none">✕</button>
                      </span>
                    ))}
                  </div>
                  <form onSubmit={addHoliday} className="flex items-center gap-2">
                    <input
                      type="date" value={holidayDateInput} onChange={e => setHolidayDateInput(e.target.value)}
                      className="text-[12px] border border-[#FECDD3] rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#E11D48] bg-white"
                    />
                    <input
                      type="text" value={holidayNameInput} onChange={e => setHolidayNameInput(e.target.value)} placeholder="예: 광복절"
                      className="text-[12px] border border-[#FECDD3] rounded-lg px-2.5 py-1.5 w-28 focus:outline-none focus:border-[#E11D48] bg-white"
                    />
                    <button type="submit" className="text-[12px] font-medium text-white bg-[#E11D48] hover:bg-[#BE123C] rounded-lg px-3 py-1.5">추가</button>
                  </form>
                  {holidayError && <p className="text-[11px] text-red-500 mt-1">{holidayError}</p>}
                </div>
              )}

              {showFamilyDayManager && (
                <div className="mb-4 bg-[#FFF8EC] border border-[#FCE3BF] rounded-xl px-4 py-3">
                  <p className="text-[12px] font-semibold text-[#B45309] mb-2.5">🎉 패밀리데이 날짜 관리</p>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {familyDays.length === 0 && <span className="text-[11.5px] text-[#A78BFA]">등록된 패밀리데이가 없습니다.</span>}
                    {familyDays.map(f => (
                      <span key={f.id} className="flex items-center gap-1.5 text-[11.5px] text-[#B45309] bg-white border border-[#FCE3BF] rounded-lg px-2.5 py-1">
                        🎉 {f.date}
                        <button onClick={() => removeFamilyDay(f.id)} className="text-[#C4B5FD] hover:text-red-400 leading-none">✕</button>
                      </span>
                    ))}
                  </div>
                  <form onSubmit={addFamilyDay} className="flex items-center gap-2">
                    <input
                      type="date" value={familyDayInput} onChange={e => setFamilyDayInput(e.target.value)}
                      className="text-[12px] border border-[#FCE3BF] rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#D97706] bg-white"
                    />
                    <button type="submit" className="text-[12px] font-medium text-white bg-[#D97706] hover:bg-[#B45309] rounded-lg px-3 py-1.5">추가</button>
                  </form>
                  {familyDayError && <p className="text-[11px] text-red-500 mt-1">{familyDayError}</p>}
                </div>
              )}

              {showCommunityManager && (
                <div className="mb-4 bg-[#F2F8FD] border border-[#CFE3F3] rounded-xl px-4 py-3">
                  <p className="text-[12px] font-semibold text-[#2F6E9F] mb-1">🤝 커뮤니티데이</p>
                  <p className="text-[11px] text-[#6B9CC4] mb-2.5">매월 마지막 주 목요일 · 17시 조기퇴근{isLead ? ' · 날짜가 바뀌면 달력 날짜 칸의 🤝 표시를 끌어 옮기세요' : ''}</p>
                  <div className="flex flex-wrap gap-2">
                    {Array.from({ length: 6 }, (_, k) => {
                      const d = new Date(calYear, calMonthNum - 1 + k, 1)
                      const y = d.getFullYear()
                      const m = d.getMonth() + 1
                      const key = monthKey(y, m)
                      const date = communityDayOf(y, m, communityMoved)
                      const moved = date !== lastThursday(y, m)
                      return (
                        <span key={key} className="flex items-center gap-1.5 text-[11.5px] text-[#2F6E9F] bg-white border border-[#CFE3F3] rounded-lg px-2.5 py-1">
                          {m}월 · {fmtDay(date)}
                          {moved && <span className="text-[10px] text-[#B45309]">옮김</span>}
                          {moved && isLead && <button onClick={() => { void resetCommunityDay(key) }} title={`원래 날짜(${fmtDay(lastThursday(y, m))})로 되돌리기`} className="text-[#9CC3E2] hover:text-[#2F6E9F] leading-none">↺</button>}
                        </span>
                      )
                    })}
                  </div>
                </div>
              )}

              {showMemberManager && (
                <div className="flex items-center gap-1.5 flex-wrap mb-4 bg-[#FAFBFB] border border-[#EEF0F2] rounded-lg px-3 py-2.5">
                  {members.map(m => (
                    <span key={m.id} className="text-[11.5px] text-[#7A8491] bg-white border border-[#E5E8EB] rounded-md px-2 py-1 flex items-center gap-1.5">
                      {m.name}
                      <button onClick={() => removeMember(m)} className="text-[#C4CBD2] hover:text-red-500">✕</button>
                    </span>
                  ))}
                  <form onSubmit={addMember} className="flex items-center">
                    <input
                      value={newMemberName} onChange={e => setNewMemberName(e.target.value)} placeholder="+ 팀원 추가"
                      className="text-[11.5px] border border-dashed border-[#D3D8DD] rounded-md px-2 py-1 w-24 focus:outline-none focus:border-[#4C7FE0] bg-white"
                    />
                  </form>
                </div>
              )}

              </div>{/* end 상단 고정 */}

              {/* 스크롤 영역 */}
              <div ref={calScrollRef} className="flex-1 min-h-0 overflow-auto px-4 pb-8">
              {/* Calendar Surface */}
              {members.length === 0 ? (
                <p className="text-[12.5px] text-[#B0B8C1] bg-white rounded-xl border border-[#EEF0F2] p-6 text-center">팀원을 먼저 추가하면 표가 만들어집니다.</p>
              ) : (
                <div className="min-w-[760px] bg-white rounded-xl border border-[#E3E7EC] [overflow:clip]">
                    {/* 팀 달력 "레인" 표현 — 행 = 사람 레인. 색은 업무 영역(태그)만, 진행상태는 모양(완료=외곽선/지연=→ 굵은 테두리/취소=취소선),
                        부재(휴가·반차·공휴일·패밀리데이)는 칸을 칠하지 않고 옅은 바탕 + 얇은 선 + 회색 글씨로만 남긴다. */}
                    <div className="grid" style={{ gridTemplateColumns: '112px repeat(5, minmax(0, 1fr))' }}>
                      {/* sticky 요일 헤더 */}
                      <div className="sticky top-0 z-10 h-10 border-b border-[#E3E7EC] bg-white" />
                      {WEEKDAYS.map((w, wIdx) => {
                        const headerIsToday = monthWeeks.some(week => week[wIdx] && dateStr(week[wIdx]) === todayStr())
                        return (
                          <div
                            key={w}
                            className={`sticky top-0 z-10 h-10 flex items-center justify-center text-[12px] font-semibold border-b border-l border-[#E3E7EC] bg-white ${headerIsToday ? 'text-[#3B6FD8] !bg-[#EAF1FE]' : 'text-[#5B6472]'}`}
                          >
                            {w}
                          </div>
                        )
                      })}

                      {monthWeeks.map((week, wi) => {
                        const isOffDay = (ds: string) => familyDaySet.has(ds) || holidayMap.has(ds)
                        // 패밀리데이·커뮤니티데이를 끌고 있을 때 놓을 수 있는 칸(쉬는 날이 아닌 평일) — 날짜·팀·팀원 칸 공통.
                        const offDayDropProps = (ds: string) => offDayDrag && !isOffDay(ds) ? {
                          onDragOver: (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (offDayDropDs !== ds) setOffDayDropDs(ds) },
                          onDrop: (e: React.DragEvent) => { e.preventDefault(); void moveOffDay(ds) },
                        } : {}
                        const offDayDropMark = (ds: string) => offDayDrag && offDayDropDs === ds ? 'outline outline-2 -outline-offset-2 outline-[#4C7FE0] !bg-[#EEF3FD]' : ''
                        const fullLeaveOf = (name: string, ds: string) =>
                          !isOffDay(ds) && filteredEvents.some(ev => ev.assignee === name && ev.event_date === ds && ev.tag === '휴가')
                        return (
                        <Fragment key={wi}>

                          {/* ── 주 구분 — 선 대신 옅은 띠 ── */}
                          {wi > 0 && <div className="col-span-6 h-3 bg-[#F3F5F8]" />}
                          {/* 이번 주 시작 표시 — 요약 탭을 열면 여기까지 바로 내려 둔다 */}
                          {week.some(d => dateStr(d) === todayStr()) && <div data-this-week className="col-span-6 h-0" />}

                          {/* ── 날짜 행: 날짜 숫자 + 생일/주년(회색 글씨) + 출근 인원(휴가 일정 기준) ── */}
                          <div className="flex items-start px-3 pt-2.5 text-[11px] font-semibold text-[#8A94A3] border-t border-[#EEF0F2]">{wi + 1}주</div>
                          {week.map((d, di) => {
                            const ds = dateStr(d)
                            const isToday = ds === todayStr()
                            const isFuture = ds > todayStr()
                            let chips = dayEventChips(d)
                            // 캘린더가 월~금만 보여줘서 토/일에 걸린 생일·입사기념일은 셀이 없어 사라진다 —
                            // 그 주 금요일 칸에서 토/일도 같이 확인해 당겨서 보여준다.
                            if (di === 4) {
                              const sat = new Date(d); sat.setDate(d.getDate() + 1)
                              const sun = new Date(d); sun.setDate(d.getDate() + 2)
                              const satLabel = `(${sat.getMonth() + 1}/${sat.getDate()} 토)`
                              const sunLabel = `(${sun.getMonth() + 1}/${sun.getDate()} 일)`
                              chips = [...chips, ...dayEventChips(sat, satLabel), ...dayEventChips(sun, sunLabel)]
                            }
                            // 출근 인원 — 실제 근태가 아니라 달력에 올린 휴가 일정으로 센다. 종일 "휴가"면 부재, 반차류는 출근 + 반차로 따로 센다.
                            const off = isOffDay(ds)
                            const communityMonth = communityDayMap.get(ds)
                            // 입사일 전인 팀원은 그날 출근 인원에서 아예 뺀다 (예: 10/19 입사자는 10/16까지 분모에도 안 들어감).
                            const dayMembers = visibleMembers.filter(mem => { const h = hiredAtByName.get(mem.name); return !h || h <= ds })
                            const presence = dayMembers.map(mem => {
                              if (off) return 'off'
                              const leave = filteredEvents.find(ev => ev.assignee === mem.name && ev.event_date === ds && ev.tag && LEAVE_TAGS.has(ev.tag))
                              return !leave ? 'in' : leave.tag === '휴가' ? 'off' : 'half'
                            })
                            const presentCount = presence.filter(p => p !== 'off').length
                            const halfCount = presence.filter(p => p === 'half').length
                            return (
                              <div
                                key={d.toISOString()}
                                {...offDayDropProps(ds)}
                                className={`flex flex-col gap-1 px-2.5 py-2 border-l border-t border-[#EEF0F2] ${isToday ? `bg-gradient-to-b from-white to-[#EEF4FE] ${TODAY_COL_TOP}` : communityMonth ? 'bg-[#F5FAFE]' : ''} ${offDayDropMark(ds)}`}
                              >
                                <div className="flex items-baseline flex-wrap gap-x-1.5 gap-y-0.5">
                                  {isToday ? (
                                    <span className="self-center flex items-center gap-1 rounded-full bg-[#3B6FD8] text-white pl-2 pr-2.5 py-[1px] text-[11px] font-semibold">
                                      <span className="text-[13px] font-bold tabular-nums">{d.getDate()}</span>오늘
                                    </span>
                                  ) : (
                                    <span className="text-[14px] font-bold tabular-nums text-[#1F2933]">{d.getDate()}</span>
                                  )}
                                  {chips.map(c => (
                                    <span key={c.key} className="text-[10.5px] text-[#5B6472] whitespace-nowrap">{c.text}</span>
                                  ))}
                                </div>
                                {communityMonth && (
                                  // 커뮤니티데이 — 휴무가 아니라 17시 조기퇴근이라 그날 일정은 그대로 두고 표시만 붙인다. 팀장은 끌어서 다른 날로 옮긴다.
                                  <span
                                    draggable={isLead}
                                    onDragStart={isLead ? e => {
                                      e.dataTransfer.effectAllowed = 'move'
                                      e.dataTransfer.setData('text/plain', ds)
                                      setOffDayDrag({ kind: 'community', month: communityMonth })
                                    } : undefined}
                                    onDragEnd={() => { setOffDayDrag(null); setOffDayDropDs(null) }}
                                    title={isLead ? '끌어서 다른 날로 옮기기' : undefined}
                                    className={`self-start flex items-center gap-1 text-[10.5px] font-medium text-[#2F6E9F] bg-[#E3F0FA] border border-[#CFE3F3] rounded-full px-2 py-px ${isLead ? 'cursor-grab active:cursor-grabbing' : ''} ${offDayDrag?.kind === 'community' && offDayDrag.month === communityMonth ? 'opacity-50' : ''}`}
                                  >
                                    {isLead && <span className="text-[#9CC3E2]">⠿</span>}🤝 커뮤니티데이 · 17시 퇴근
                                  </span>
                                )}
                                {dayMembers.length > 0 && (
                                  <div
                                    className="flex items-center gap-1.5 text-[10px] text-[#5B6472] tabular-nums"
                                    title={off ? '팀 전체 휴무' : dayMembers.filter((_, i) => presence[i] !== 'in').map(m => m.name).join(', ') || '전원 출근'}
                                  >
                                    {/* 점 색 = 팀원 색. 부재는 같은 색 외곽선만, 반차는 반만 채운다. 오늘 이후는 아직 출근 전이라 전부 빈 원(휴가 예정자만 흐리게). */}
                                    <span className="flex gap-[2px]">
                                      {presence.map((p, i) => {
                                        const c = calMemberColor(dayMembers[i])
                                        return (
                                          <i
                                            key={dayMembers[i].id}
                                            title={dayMembers[i].name}
                                            className="block w-[7px] h-[7px] rounded-full"
                                            style={isFuture ? { boxShadow: `inset 0 0 0 1px ${c}`, opacity: p === 'off' ? 0.35 : 1 } : p === 'in' ? { background: c } : p === 'half' ? { background: `linear-gradient(90deg, ${c} 50%, transparent 50%)`, boxShadow: `inset 0 0 0 1px ${c}` } : { boxShadow: `inset 0 0 0 1px ${c}`, opacity: 0.55 }}
                                          />
                                        )
                                      })}
                                    </span>
                                    {isFuture ? '예정' : '출근'} {presentCount}/{dayMembers.length}{halfCount > 0 && ` · 반차 ${halfCount}`}
                                  </div>
                                )}
                              </div>
                            )
                          })}

                          {/* ── 인사관리팀 행 (짙은 남색 띠, 회의는 시간 블록) ── */}
                          <div className="min-h-[52px] flex items-center px-3 text-[12px] font-semibold text-white truncate bg-[#24324D]">인사관리팀</div>
                          {week.map(d => {
                            const ds = dateStr(d)
                            const isToday = ds === todayStr()
                            const familyDay = familyDays.find(f => f.date === ds)
                            const holidayName = holidayMap.get(ds)
                            const meetingsForDay = meetings.filter(m => m.meeting_date === ds)
                            if (familyDay || holidayName) {
                              // 공휴일이 우선. 패밀리데이는 팀장이 끌어서 다른 날로 옮길 수 있다.
                              const kind = holidayName ? 'holiday' : 'family'
                              const tone = kind === 'holiday'
                                ? { bg: 'bg-[#FFF8F9]', fg: 'text-[#D0607A]', sub: 'text-[#EBA5B4]', label: holidayName }
                                : { bg: 'bg-[#FFFAF0]', fg: 'text-[#B7862F]', sub: 'text-[#DDB778]', label: '패밀리데이' }
                              const movable = isLead && kind === 'family' && !!familyDay
                              const dragging = offDayDrag?.kind === 'family' && offDayDrag.id === familyDay?.id
                              return (
                                <div
                                  key={`team-${ds}`}
                                  style={{ gridRow: `span ${visibleMembers.length + 1}` }}
                                  draggable={movable}
                                  onDragStart={movable ? e => {
                                    e.dataTransfer.effectAllowed = 'move'
                                    e.dataTransfer.setData('text/plain', ds)
                                    if (familyDay) setOffDayDrag({ kind: 'family', id: familyDay.id })
                                  } : undefined}
                                  onDragEnd={() => { setOffDayDrag(null); setOffDayDropDs(null) }}
                                  title={movable ? '끌어서 다른 날로 옮기기' : undefined}
                                  className={`flex flex-col gap-0.5 p-2.5 border-l border-t border-[#EEF0F2] ${tone.bg} ${movable ? 'cursor-grab active:cursor-grabbing' : ''} ${dragging ? 'opacity-50' : ''}`}
                                >
                                  <span className={`text-[12px] font-semibold ${tone.fg}`}>{tone.label}</span>
                                  <span className={`text-[10.5px] ${tone.sub}`}>팀 전체 휴무</span>
                                  {movable && <span className={`mt-auto text-[10px] ${tone.sub}`}>⠿ 끌어서 옮기기</span>}
                                </div>
                              )
                            }
                            return (
                              <div
                                key={`team-${ds}`}
                                {...offDayDropProps(ds)}
                                onPointerEnter={() => { if (meetingsForDay.length === 1) void prefetchMeeting(meetingsForDay[0]) }}
                                onClick={() => {
                                  if (meetingsForDay.length === 0) createMeeting(ds, true)
                                  else if (meetingsForDay.length === 1) openMeetingPopup(meetingsForDay[0])
                                  else setDayPickerDate(ds)
                                }}
                                title={meetingsForDay.length === 0 ? '이 날짜로 회의록 작성' : meetingsForDay.length === 1 ? '회의록 열기' : `이 날짜의 회의 ${meetingsForDay.length}건`}
                                className={`group relative min-h-[52px] flex flex-col justify-center gap-1 p-1.5 border-l border-[#33426A] cursor-pointer ${isToday ? `bg-[#2E4372] ${TODAY_COL_SIDE}` : 'bg-[#24324D]'} hover:bg-[#2E4066]`}
                              >
                                {meetingsForDay.length === 0 ? (
                                  <span className="text-[11px] text-[#9FB3DA] text-center opacity-0 group-hover:opacity-100 transition-opacity">+ 회의</span>
                                ) : (
                                  <>
                                    {meetingsForDay.slice(0, 2).map(m => (
                                      <span key={m.id} className="flex items-center gap-2 min-w-0 text-[12.5px] font-semibold text-white bg-[#3A4F7A] rounded-md px-2.5 py-[7px] shadow-[inset_3px_0_0_#8DB4FF,inset_0_0_0_1px_#4E6696]">
                                        {m.meeting_time && <span className="flex-shrink-0 text-[#A9C6FF] tabular-nums">{m.meeting_time}</span>}
                                        <span className="truncate">{m.title}</span>
                                      </span>
                                    ))}
                                    {meetingsForDay.length > 2 && (
                                      <span className="text-[11px] font-medium text-[#C9D8F5] pl-1">+{meetingsForDay.length - 2}건 더보기</span>
                                    )}
                                  </>
                                )}

                                {dayPickerDate === ds && (
                                  <>
                                    <div className="fixed inset-0 z-40" onClick={e => { e.stopPropagation(); setDayPickerDate(null) }} />
                                    <div onClick={e => e.stopPropagation()} className="absolute left-0 top-full mt-1 z-50 w-60 bg-white border border-[#E5E8EB] rounded-lg shadow-lg py-1 text-left cursor-default">
                                      <p className="px-3 py-1.5 text-[11px] font-semibold text-[#7A8491]">{fmtMeetingDayFull(ds)} · 회의 {meetingsForDay.length}건</p>
                                      {meetingsForDay.map(m => (
                                        <button
                                          key={m.id}
                                          {...meetingPrefetchProps(m)}
                                          onClick={() => { setDayPickerDate(null); openMeetingPopup(m) }}
                                          className="w-full flex items-center gap-2 text-left px-3 py-2 hover:bg-[#F7F8F8]"
                                        >
                                          <span className="text-[11px] text-[#7A8491] flex-shrink-0">{m.meeting_time || '--:--'}</span>
                                          <span className="text-[12.5px] text-[#1F2933] truncate">{m.title}</span>
                                        </button>
                                      ))}
                                      <div className="border-t border-[#EEF0F2] mt-1 pt-1">
                                        <button
                                          onClick={() => { setDayPickerDate(null); createMeeting(ds, true) }}
                                          className="w-full text-left px-3 py-1.5 text-[12px] font-medium text-[#4C7FE0] hover:bg-[#F7F8F8]"
                                        >+ 새 회의</button>
                                      </div>
                                    </div>
                                  </>
                                )}
                              </div>
                            )
                          })}

                          {/* ── 멤버별 행 (패밀리데이/공휴일 컬럼은 팀 행 spanning 셀이 덮음) ── */}
                          {visibleMembers.map((mem, mi) => (
                            <Fragment key={mem.id}>
                              <div className="relative min-h-[68px] flex items-start gap-1.5 px-3 pt-2.5 text-[13px] font-semibold text-[#1F2933] border-t border-[#E6E9ED]">
                                <button
                                  type="button"
                                  onClick={() => { setCustomColorDraft(calMemberColor(mem)); setColorPickerMemberId(p => p === mem.id ? null : mem.id) }}
                                  title="팀원 색 바꾸기"
                                  aria-label={`${mem.name} 색 바꾸기`}
                                  className="mt-[5px] w-2.5 h-2.5 rounded-full flex-shrink-0 hover:ring-2 hover:ring-offset-1 hover:ring-[#D5DAE1]"
                                  style={{ background: calMemberColor(mem) }}
                                />
                                <span className="truncate">{mem.name}</span>
                                {colorPickerMemberId === mem.id && (
                                  <>
                                    <div className="fixed inset-0 z-40" onClick={() => setColorPickerMemberId(null)} />
                                    <div className="absolute left-2 top-8 z-50 w-[212px] p-2.5 bg-white border border-[#E5E8EB] rounded-lg shadow-lg flex flex-col gap-2.5 font-normal">
                                      <p className="text-[11px] font-semibold text-[#5B6472]">{mem.name} 달력 색</p>
                                      <div className="grid grid-cols-8 gap-1.5">
                                        {CAL_COLOR_SWATCHES.map(c => (
                                          <button
                                            key={c}
                                            type="button"
                                            onClick={() => setMemberColor(mem, c)}
                                            aria-label={`색 ${c}`}
                                            title={c}
                                            className={`w-5 h-5 rounded-full ${calMemberColor(mem).toUpperCase() === c ? 'ring-2 ring-offset-1 ring-[#1F2933]' : 'hover:scale-110 transition-transform'}`}
                                            style={{ background: c }}
                                          />
                                        ))}
                                      </div>
                                      <div className="flex items-center gap-2 pt-2 border-t border-[#EEF0F2]">
                                        <label className="flex items-center gap-1.5 text-[11.5px] text-[#5B6472] cursor-pointer">
                                          <input
                                            type="color"
                                            value={customColorDraft}
                                            onChange={e => setCustomColorDraft(e.target.value)}
                                            className="w-6 h-6 p-0 border border-[#E5E8EB] rounded cursor-pointer bg-transparent"
                                          />
                                          직접 고르기
                                        </label>
                                        <span className="text-[10.5px] text-[#8A94A3] tabular-nums">{customColorDraft.toUpperCase()}</span>
                                        <button
                                          type="button"
                                          onClick={() => setMemberColor(mem, customColorDraft)}
                                          className="ml-auto text-[11px] font-medium text-white bg-[#3A4E73] hover:bg-[#2E3F5E] rounded-md px-2 py-1"
                                        >적용</button>
                                      </div>
                                      {mem.calendar_color && (
                                        <button
                                          type="button"
                                          onClick={() => setMemberColor(mem, null)}
                                          className="self-start text-[10.5px] text-[#8A94A3] hover:text-[#4C7FE0]"
                                        >기본색으로 되돌리기</button>
                                      )}
                                    </div>
                                  </>
                                )}
                              </div>
                              {week.map((d, di) => {
                                const ds = dateStr(d)
                                if (isOffDay(ds)) return null
                                const isToday = ds === todayStr()
                                const cellKey = `${mem.name}|${ds}`
                                const cellEvents = filteredEvents.filter(ev => ev.assignee === mem.name && ev.event_date === ds)
                                const vacationEv = cellEvents.find(ev => ev.tag && LEAVE_TAGS.has(ev.tag))
                                const otherEvents = cellEvents.filter(ev => !(ev.tag && LEAVE_TAGS.has(ev.tag)))
                                const isFullLeave = vacationEv?.tag === '휴가'
                                const isPmLeave = !!vacationEv?.tag?.startsWith('오후')
                                const openEvent = (ev: ScheduleEvent) => setDraft({ id: ev.id, title: ev.title, date: ev.event_date, assignee: ev.assignee, tag: ev.tag ?? '', note: ev.note, status: ev.status })
                                // 이어지는 종일 휴가는 칸 경계를 넘어 선을 잇고, 첫 칸에만 "휴가 · n일"을 쓴다.
                                const leaveJoinPrev = isFullLeave && di > 0 && fullLeaveOf(mem.name, dateStr(week[di - 1]))
                                const leaveJoinNext = isFullLeave && di < week.length - 1 && fullLeaveOf(mem.name, dateStr(week[di + 1]))
                                let leaveRun = 1
                                if (isFullLeave && !leaveJoinPrev) {
                                  for (let k = di + 1; k < week.length && fullLeaveOf(mem.name, dateStr(week[k])); k++) leaveRun++
                                }
                                const expanded = calExpandAll || expandedCalCell === cellKey
                                const shown = expanded ? otherEvents : otherEvents.slice(0, 2)
                                return (
                                  <div
                                    key={ds}
                                    onClick={() => setDraft({ id: null, title: '', date: ds, assignee: mem.name, tag: '', note: '', status: null })}
                                    onDragOver={e => {
                                      if (offDayDrag) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (offDayDropDs !== ds) setOffDayDropDs(ds); return }
                                      if (!calDragId) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (calDragOver !== cellKey) setCalDragOver(cellKey)
                                    }}
                                    onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setCalDragOver(p => p === cellKey ? null : p) }}
                                    onDrop={e => {
                                      e.preventDefault()
                                      if (offDayDrag) { void moveOffDay(ds); return }
                                      const id = e.dataTransfer.getData('text/plain') || calDragId
                                      setCalDragOver(null); setCalDragId(null)
                                      if (id) void moveEvent(id, ds, mem.name)
                                    }}
                                    className={`group min-h-[68px] cursor-pointer flex flex-col border-t border-[#E6E9ED] ${calDragOver === cellKey || (offDayDrag && offDayDropDs === ds) ? 'outline outline-2 -outline-offset-2 outline-[#4C7FE0] !bg-[#EEF3FD]' : ''} ${
                                      leaveJoinPrev ? 'border-l border-l-[#F4FBF7]' : 'border-l border-l-[#EEF0F2]'
                                    } ${isFullLeave ? 'bg-[#F4FBF7]' : isToday ? 'bg-[#F3F7FE] hover:bg-[#EAF1FE]' : communityDayMap.has(ds) ? 'bg-[#F5FAFE] hover:bg-[#EDF5FC]' : 'bg-white hover:bg-[#F7F8FA]'} ${isToday ? (mi === visibleMembers.length - 1 ? TODAY_COL_BOTTOM : TODAY_COL_SIDE) : ''}`}
                                  >
                                    {isFullLeave && vacationEv && (
                                      <div
                                        onClick={e => { e.stopPropagation(); openEvent(vacationEv) }}
                                        className="flex flex-col gap-[7px] pt-[9px] pb-1.5"
                                        title={vacationEv.title || '휴가'}
                                      >
                                        <span className="px-2.5 min-h-[14px] text-[11px] font-medium text-[#4A9474]">
                                          {leaveJoinPrev ? '' : `휴가${leaveRun > 1 ? ` · ${leaveRun}일` : ''}`}
                                        </span>
                                        <i className={`block h-[2px] bg-[#BCE3D0] ${leaveJoinPrev ? 'ml-0' : 'ml-2.5 rounded-l'} ${leaveJoinNext ? 'mr-0' : 'mr-2.5 rounded-r'}`} />
                                      </div>
                                    )}
                                    {vacationEv && !isFullLeave && (
                                      <div
                                        onClick={e => { e.stopPropagation(); openEvent(vacationEv) }}
                                        className={`h-5 flex-shrink-0 flex items-center gap-1.5 px-2 text-[10.5px] font-medium text-[#4A9474] bg-[#F4FBF7] ${isPmLeave ? 'order-2' : ''}`}
                                        title={vacationEv.title || vacationEv.tag || ''}
                                      >
                                        <i className="block w-3.5 h-[2px] rounded bg-[#BCE3D0]" />
                                        {vacationEv.tag}
                                      </div>
                                    )}
                                    <div className="flex-1 flex flex-col gap-[3px] p-1.5">
                                      {shown.map(ev => {
                                        const c = calMemberColor(mem)
                                        // 일정은 "이 날까지 확인할 마감일"로 쓴다 — 상태보다 날짜가 지났는지가 중요해서
                                        // 지난 날짜는 자동으로 흐리게, 완료는 ✓만, 지연은 따로 표시하지 않는다.
                                        const past = ds < todayStr()
                                        const done = ev.status === 'done'
                                        const cancelled = ev.status === 'cancelled'
                                        return (
                                          <div
                                            key={ev.id}
                                            onClick={e => { e.stopPropagation(); openEvent(ev) }}
                                            draggable
                                            onDragStart={e => { e.stopPropagation(); e.dataTransfer.setData('text/plain', ev.id); e.dataTransfer.effectAllowed = 'move'; setCalDragId(ev.id) }}
                                            onDragEnd={() => { setCalDragId(null); setCalDragOver(null) }}
                                            title={`${ev.tag ? `[${ev.tag}] ` : ''}${ev.title}${ev.status ? ` · ${EVENT_STATUS_LABEL[ev.status]}` : ''} — 끌어서 다른 날짜로 옮길 수 있어요`}
                                            className={`flex items-center gap-[5px] text-[11.5px] font-medium rounded px-1.5 py-1 leading-tight cursor-grab active:cursor-grabbing ${
                                              cancelled ? 'opacity-50 line-through' : ''
                                            } ${past ? 'text-[#8A94A3]' : 'text-[#111827]'} ${calDragId === ev.id ? 'opacity-40' : ''}`}
                                            style={{ background: past ? '#F7F9FC' : CAL_CHIP_BG }}
                                          >
                                            <i className="block w-[7px] h-[7px] rounded-full flex-shrink-0" style={{ background: c, opacity: past ? 0.45 : 1 }} />
                                            <span className="min-w-0 truncate">{done && '✓ '}{ev.tag && <span className="text-[#8A94A3] font-normal">[{ev.tag}] </span>}{ev.title}</span>
                                          </div>
                                        )
                                      })}
                                      {otherEvents.length > 2 && !calExpandAll && (
                                        <button
                                          type="button"
                                          onClick={e => { e.stopPropagation(); setExpandedCalCell(expanded ? null : cellKey) }}
                                          className="self-start text-[11px] font-medium text-[#4C7FE0] hover:underline pl-1"
                                        >
                                          {expanded ? '접기' : `+${otherEvents.length - 2}건`}
                                        </button>
                                      )}
                                      {cellEvents.length === 0 && (
                                        <span className="m-auto text-[11px] text-[#9AA3AE] opacity-0 group-hover:opacity-100 transition-opacity">+</span>
                                      )}
                                    </div>
                                  </div>
                                )
                              })}
                            </Fragment>
                          ))}
                        </Fragment>
                        )
                      })}
                    </div>
                  </div>
              )}

              {unassignedEvents.length > 0 && (
                <div className="mt-4">
                  <p className="text-[11px] text-[#B0B8C1] mb-1.5">담당자 미배정 일정 {unassignedEvents.length}건 (클릭해서 담당자 지정)</p>
                  <div className="space-y-1.5">
                    {unassignedEvents.map(ev => (
                      <div
                        key={ev.id}
                        onClick={() => setDraft({ id: ev.id, title: ev.title, date: ev.event_date, assignee: ev.assignee, tag: ev.tag ?? '', note: ev.note, status: ev.status })}
                        className="flex items-center gap-2 bg-white rounded-lg border border-[#EEF0F2] px-3 py-2 text-[12px] text-[#7A8491] cursor-pointer hover:bg-[#F7F8F8]"
                      >
                        <span className="flex-1 min-w-0">{fmtDay(ev.event_date)} · {ev.title} {ev.assignee && <span className="text-[#B0B8C1]">({ev.assignee})</span>}</span>
                        <EventStatusStamp status={ev.status} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {/* 이번 주가 마지막 주여도 맨 위까지 올릴 수 있게 필요한 만큼만 늘리는 여백(아래 effect가 높이를 정한다) */}
              <div ref={calSpacerRef} aria-hidden />
              </div>{/* end 스크롤 영역 */}
            </>
          )}

          {/* ══ 목표 ══ */}
          {/* 연간계획(예전 '목표' 탭 자리) — 연간 업무 + 목표 */}
          {section === 'goals' && <YearPlanPanel />}
          {section === 'retro' && <RetroHub />}

          {/* ══ 아카이빙 ══ */}
          {section === 'archiving' && <ArchivingPanel />}

          {/* ══ 팀 ══ */}
          {section === 'team' && <TeamPersona view={teamView} />}

          {/* ══ 개인업무 ══ 팀원마다 자기 것만 보는 탭 — 내 일정만 걸린 달력 + 자유노트. */}
          {section === 'personal' && (
            <div className={`${meetingSideActive ? 'max-w-[1880px]' : 'max-w-[1240px]'} mx-auto space-y-5 pb-8`}>
              <div className="bg-white border border-[#E5E8EB] rounded-xl p-4">
                <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
                  <p className="text-[13.5px] font-semibold text-[#1F2933]">📅 내 업무달력 <span className="ml-1 text-[11.5px] font-normal text-[#9AA3AE]">👥 팀 미팅을 누르면 노트 옆에 회의 내용이 떠요</span></p>
                  <div className="flex items-center gap-1.5">
                    {!myCalWeekOnly && (
                      <div className="flex items-center gap-0.5">
                        <button onClick={myPrevMonth} aria-label="이전 달" className="w-7 h-7 flex items-center justify-center text-[#7A8491] hover:text-[#1F2933] rounded-md hover:bg-black/[0.04]">‹</button>
                        <p className="text-[13px] font-medium text-[#1F2933] w-[90px] text-center">{myCalYear}년 {myCalMonthNum}월</p>
                        <button onClick={myNextMonth} aria-label="다음 달" className="w-7 h-7 flex items-center justify-center text-[#7A8491] hover:text-[#1F2933] rounded-md hover:bg-black/[0.04]">›</button>
                        <button onClick={myGotoToday} className="ml-1 text-[11.5px] text-[#7A8491] hover:text-[#4C7FE0] border border-[#E5E8EB] rounded-md px-2 py-1">오늘</button>
                      </div>
                    )}
                    <button onClick={toggleMyCalWeekOnly} className="text-[11.5px] font-medium text-[#4C7FE0] bg-[#4C7FE0]/[0.08] hover:bg-[#4C7FE0]/15 rounded-md px-2.5 py-1">
                      {myCalWeekOnly ? '달력 전체 보기' : '이번 주만 보기'}
                    </button>
                  </div>
                </div>
                {!currentMember ? (
                  <p className="text-[12.5px] text-[#B0B8C1] py-8 text-center">로그인 이름과 일치하는 팀원 정보를 찾지 못해 개인 일정을 표시할 수 없습니다.</p>
                ) : (
                  <div className="grid grid-cols-5 border-t border-l border-[#EEF0F2] rounded-lg overflow-hidden">
                    {['월', '화', '수', '목', '금'].map(d => (
                      <div key={d} className="bg-[#FAFBFB] border-r border-b border-[#EEF0F2] text-center text-[11px] font-semibold text-[#9AA3AE] py-1.5">{d}</div>
                    ))}
                    {(myCalWeekOnly ? myMonthWeeks.filter(week => week.some(d => dateStr(d) === todayStr())) : myMonthWeeks).flatMap((week, wi) => week.map((d, di) => {
                      const ds = dateStr(d)
                      const inMonth = d.getMonth() === myCalMonthNum - 1
                      const isToday = ds === todayStr()
                      const dayEvents = myEvents.filter(ev => ev.event_date === ds)
                      // 팀 미팅 — 회의록이 있는 날은 그 회의(번외 포함), 없으면 정기(월·수) 예정만 흐리게. 휴일·패밀리데이엔 예정 표시 안 함.
                      const dayMeetings = meetings.filter(m => m.meeting_date === ds)
                      const regularPlanned = dayMeetings.length === 0 && (d.getDay() === 1 || d.getDay() === 3) && ds >= todayStr()
                        && !holidayMap.has(ds) && !familyDays.some(f => f.date === ds)
                      return (
                        <div
                          key={`${wi}-${di}`}
                          className={`min-h-[86px] border-r border-b border-[#EEF0F2] p-1.5 flex flex-col gap-1 ${isToday ? 'bg-[#F3F7FE]' : inMonth ? 'bg-white' : 'bg-[#FAFBFB]'}`}
                        >
                          <span className={`text-[11px] ${isToday ? 'font-semibold text-[#4C7FE0]' : inMonth ? 'text-[#5B6472]' : 'text-[#C4CBD2]'}`}>{d.getDate()}</span>
                          {dayMeetings.map(m => {
                            const active = meetingSideActive && selectedMeetingId === m.id
                            return (
                              <button
                                key={m.id}
                                type="button"
                                {...meetingPrefetchProps(m)}
                                onClick={() => active ? closeMeetingSide() : openMeetingSide(m)}
                                title={active ? '옆 회의창 닫기' : `${m.title} — 노트 옆에 회의 내용 띄우기`}
                                className={`w-full flex items-center gap-1 text-left text-[10.5px] font-semibold rounded px-1 py-0.5 leading-tight ${active ? 'bg-[#24324D] text-white ring-2 ring-[#4C7FE0]/50' : 'bg-[#24324D]/[0.08] text-[#24324D] hover:bg-[#24324D]/15'}`}
                              >
                                <span className="flex-shrink-0">👥</span>
                                <span className="truncate flex-1">{m.meeting_time ? `${m.meeting_time} ` : ''}{m.title === UNTITLED_MEETING ? '팀 미팅' : m.title}</span>
                              </button>
                            )
                          })}
                          {regularPlanned && (
                            <span title="정기 팀 미팅(월·수) — 아직 회의록이 없습니다" className="w-full flex items-center gap-1 text-[10.5px] font-medium rounded px-1 py-0.5 leading-tight border border-dashed border-[#24324D]/20 text-[#24324D]/45">
                              <span className="flex-shrink-0">👥</span><span className="truncate">팀 미팅 예정</span>
                            </span>
                          )}
                          {dayEvents.map(ev => (
                            <button
                              key={ev.id}
                              type="button"
                              onClick={() => setDraft({ id: ev.id, title: ev.title, date: ev.event_date, assignee: ev.assignee, tag: ev.tag ?? '', note: ev.note, status: ev.status })}
                              title={`${ev.tag ? `[${ev.tag}] ` : ''}${ev.title}`}
                              className={`w-full flex items-center text-left text-[10.5px] font-medium rounded px-1 py-0.5 leading-tight truncate bg-[#EEF3FD] text-[#1F2933] hover:bg-[#E3EBFB] ${ev.status === 'cancelled' ? 'opacity-50 line-through' : ''}`}
                            >
                              <span className="truncate flex-1">{ev.status === 'done' && '✓ '}{ev.title}</span>
                            </button>
                          ))}
                        </div>
                      )
                    }))}
                  </div>
                )}
              </div>

              <div className={meetingSideActive && selectedMeeting ? 'flex flex-col xl:flex-row gap-4 items-start' : ''}>
                <div className="w-full min-w-0 xl:flex-1">
                  <PersonalNotesBoard notes={myNotes} onAdd={addMyNote} onSave={saveMyNoteContent} onDelete={deleteMyNote} onReorder={reorderMyNotes} onUploadImage={uploadMyNoteImage} />
                </div>
                {meetingSideActive && selectedMeeting && (
                  <aside className="w-full xl:w-[50%] xl:sticky xl:top-4 bg-white border border-[#E5E8EB] rounded-xl overflow-hidden h-[calc(100vh-150px)] min-h-[560px] shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                    <PanZoomPane
                      storageKey="hrm_personal_meeting_side"
                      contentWidth={1440}
                      toolbarLeft={<p className="text-[12px] text-[#7A8491] truncate" title="보기 전용 — 고치려면 '크게 보기'">👥 팀 미팅 · {selectedMeeting.meeting_date}</p>}
                      toolbarRight={<>
                        <button onClick={() => openMeetingPopup(selectedMeeting)} title="회의창(팝업)으로 크게 보기 — 닫으면 다시 옆에 보입니다" className="text-[12px] font-medium text-[#7A8491] hover:text-[#1F2933] px-2 py-1 rounded-md hover:bg-black/[0.04]">크게 보기</button>
                        <button onClick={closeMeetingSide} className="text-[12px] font-medium text-[#7A8491] hover:text-[#1F2933] px-2 py-1 rounded-md hover:bg-black/[0.04]">닫기</button>
                      </>}
                    >
                      {renderMeetingDetail(selectedMeeting, true)}
                    </PanZoomPane>
                  </aside>
                )}
              </div>
            </div>
          )}

          {/* ══ 연혁 ══ */}
          {isMounted('history') && (
            <div className={section === 'history' ? '' : 'hidden'}><HistoryTimeline /></div>
          )}

          {/* ══ 연상퀴즈 ══ */}
          {section === 'quiz' && quizEnabled && (
            <iframe key="quiz-iframe" src="/drawing-game.html" className="w-full h-full border-0 flex-1 min-h-0" allow="clipboard-write" style={{ display: 'block' }} />
          )}
          </>)}
        </div>
        </div>
        </div>
      </main>
      <AnonChat />
      <SosPopup />
      <AnonPollPopup />
      {/* 야구는 운동장 광장 ⚾ 야구장에서 연다(2026-11-19 상단 '⚾ 야구' 메뉴 삭제) — 운동장 위에 겹쳐 뜨도록 뒤에 그린다 */}
      {playgroundOpen && <PlaygroundWidget onClose={() => setPlaygroundOpen(false)} onOpenBaseball={() => setBaseballOpen(true)} baseballOpen={baseballOpen} />}
      {baseballOpen && <BaseballWidget key={baseballView} initialView={baseballView} onClose={() => { setBaseballOpen(false); setBaseballView('list') }} />}
      <DuelWatcher widgetOpen={baseballOpen} onOpen={() => { setBaseballOpen(true); setPlaygroundOpen(false) }} />
      <GiftBoxModal onOpenGear={() => { setBaseballView('gear'); setBaseballOpen(true); setPlaygroundOpen(false) }} />

      {draft && (
        <div className="fixed inset-0 bg-black/20 flex items-center justify-center z-50 px-4" onClick={() => setDraft(null)}>
          <div onClick={e => e.stopPropagation()} className="bg-white rounded-2xl shadow-lg p-5 w-full max-w-sm space-y-2.5">
            <p className="text-sm font-semibold text-gray-800">{draft.id ? '일정 수정' : '일정 추가'}</p>
            <input
              value={draft.title} onChange={e => setDraft(d => d && { ...d, title: e.target.value })}
              placeholder="제목" autoFocus className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <input type="date" value={draft.date} onChange={e => setDraft(d => d && { ...d, date: e.target.value })} className="border border-gray-200 rounded-lg px-2 py-2 text-sm" />
              <select value={draft.assignee} onChange={e => setDraft(d => d && { ...d, assignee: e.target.value })} className="flex-1 border border-gray-200 rounded-lg px-2 py-2 text-sm">
                {members.map(m => <option key={m.id} value={m.name}>{m.name}</option>)}
                {!members.some(m => m.name === draft.assignee) && draft.assignee && <option value={draft.assignee}>{draft.assignee} (미등록)</option>}
              </select>
            </div>
            <ScheduleTagSelect value={draft.tag} onChange={tag => setDraft(d => d && { ...d, tag })} />
            <div>
              <p className="text-[11px] text-gray-400 mb-1">진행상태</p>
              <div className="flex gap-1.5">
                <button
                  type="button" onClick={() => setDraft(d => d && { ...d, status: null })}
                  className={`flex-1 text-[12px] py-1.5 rounded-lg border transition-colors ${draft.status === null ? 'border-[#4C7FE0] text-[#4C7FE0] bg-[#4C7FE0]/5 font-medium' : 'border-gray-200 text-gray-400'}`}
                >
                  없음
                </button>
                {(['done', 'delayed', 'cancelled'] as EventStatus[]).map(s => (
                  <button
                    key={s} type="button" onClick={() => setDraft(d => d && { ...d, status: s })}
                    className={`flex-1 flex items-center justify-center py-1.5 rounded-lg border transition-colors ${draft.status === s ? 'border-gray-300' : 'border-transparent opacity-50 hover:opacity-80'}`}
                  >
                    <EventStatusStamp status={s} />
                  </button>
                ))}
              </div>
            </div>
            <textarea
              value={draft.note} onChange={e => setDraft(d => d && { ...d, note: e.target.value })}
              placeholder="메모 (선택)" rows={2} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm resize-none"
            />
            <div className="flex gap-1.5 pt-1">
              <button onClick={saveDraft} className="text-[12.5px] font-medium text-white bg-[#4C7FE0] hover:bg-[#3A6CC8] rounded-lg px-3 py-1.5">저장</button>
              {draft.id && <button onClick={() => deleteDraftEvent(draft.id!)} className="text-[12.5px] font-medium text-red-500 px-3 py-1.5">삭제</button>}
              <button onClick={() => setDraft(null)} className="text-[12.5px] font-medium text-gray-500 px-3 py-1.5">취소</button>
            </div>
          </div>
        </div>
      )}

      {meetingPopupOpen && selectedMeeting && (
        <div className="fixed inset-0 bg-black/30 z-50 flex items-start justify-center p-4 sm:p-6" onClick={closeMeetingPopup}>
          <div onClick={e => e.stopPropagation()} className="bg-white rounded-2xl border border-[#EEF0F2] shadow-2xl w-full max-w-[1760px] h-full flex flex-col overflow-hidden">
            <div className="flex-shrink-0 flex items-center justify-between gap-3 px-5 py-2.5 border-b border-[#EEF0F2]">
              <p className="text-[12.5px] text-[#7A8491]">회의창 — 쓰는 내용은 바로 회의록에 저장됩니다</p>
              <div className="flex items-center gap-1">
                <button onClick={closeMeetingPopup} className="text-[13px] font-medium text-[#7A8491] hover:text-[#1F2933] px-2.5 py-1.5 rounded-md hover:bg-black/[0.04]">닫기</button>
              </div>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto">
              {renderMeetingDetail(selectedMeeting, true)}
            </div>
          </div>
        </div>
      )}

      {flash && (
        <div className={`fixed bottom-5 right-5 text-white text-[12.5px] px-4 py-2.5 rounded-lg shadow-lg z-50 ${flashTone === 'error' ? 'bg-red-600' : 'bg-gray-900'}`}>
          {flash}
        </div>
      )}

      <ReportConflictDialog wr={workReport} />

      {saveConflict && (() => {
        const c = saveConflict
        const who = '안건 메모'
        const when = c.updatedAt ? fmtConflictTime(c.updatedAt) : null
        return (
          <div className="fixed inset-0 bg-black/30 z-[60] flex items-center justify-center px-4" onClick={() => setSaveConflict(null)}>
            <div onClick={e => e.stopPropagation()} className="bg-white rounded-2xl border border-[#EEF0F2] w-full max-w-[560px] max-h-[85vh] overflow-y-auto p-5">
              <p className="text-[15px] font-semibold text-[#1F2933] mb-1">{who}이 그 사이 먼저 저장돼 최신 내용으로 바꿨습니다</p>
              <p className="text-[12.5px] text-[#7A8491] mb-4">
                {c.updatedBy ? `${c.updatedBy}님` : '다른 분'}{when ? ` · ${when}` : ''}. 내가 쓴 내용은 아래에 남겨뒀어요 — 필요하면 복사해서 다시 붙여넣으세요.
              </p>
              <div className="border border-[#E5E8EB] rounded-lg p-3 mb-4">
                <p className="text-[11.5px] font-semibold text-[#1F2933] mb-1.5">내가 쓴 내용 (저장 안 됨)</p>
                <p className="text-[12.5px] text-[#3A4249] leading-relaxed whitespace-pre-wrap break-words max-h-[280px] overflow-y-auto">
                  {c.localValue || <span className="text-[#B0B8C1]">내용이 없습니다.</span>}
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => { void navigator.clipboard.writeText(c.localValue).then(() => showFlash('내가 쓴 내용을 복사했습니다'), () => showFlash('복사에 실패했습니다', 'error')) }}
                  className="text-[12.5px] font-medium text-[#4C7FE0] border border-[#4C7FE0]/40 hover:bg-[#4C7FE0]/5 rounded-lg px-3.5 py-2"
                >내 내용 복사</button>
                <button onClick={() => setSaveConflict(null)} className="text-[12.5px] font-medium text-white bg-[#4C7FE0] hover:bg-[#3A6CC8] rounded-lg px-3.5 py-2">확인</button>
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
