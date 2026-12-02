'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { isHiredBy, type Member } from '@/lib/members'
import { sharedChannel } from '@/lib/realtimeHub'

// 팀원 목록 + 로그인 사용자 이름을 앱 전체에서 딱 한 번만 불러와 공유한다.
// 예전엔 useMembers/useCurrentMember를 부르는 컴포넌트마다 members 조회·실시간 채널·auth.getUser()를
// 각자 따로 했다(일상 탭 하나에 getUser 약 15회, members 조회 20회+, 채널 20개+). getUser()는 auth
// 잠금을 잡은 채 네트워크 요청을 하고, 일반 DB 조회도 토큰을 꺼낼 때 같은 잠금을 기다려서 — 탭을
// 누를 때마다 이 요청들이 한 줄로 줄을 서며 화면이 수 초씩 버벅였다. 여기서 1회 조회·1채널로 모은다.
type MembersContextValue = {
  members: Member[]          // 전체 (입사 예정자 포함)
  activeMembers: Member[]    // 오늘 기준 입사한 사람만 — 팀 참여형 기능의 기본 명단
  today: string
  membersLoaded: boolean
  reload: () => Promise<void>
  authName: string | null
  // 로그인 계정에 연결된 members.id(DB 함수 current_member_id = auth.uid() ↔ members.auth_user_id). null = 연결 없음·조회 실패.
  myMemberId: string | null
  authLoaded: boolean
}

function localToday() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const MembersContext = createContext<MembersContextValue | null>(null)

export function MembersProvider({ children }: { children: React.ReactNode }) {
  const [members, setMembers] = useState<Member[]>([])
  const [membersLoaded, setMembersLoaded] = useState(false)
  const [authName, setAuthName] = useState<string | null>(null)
  const [myMemberId, setMyMemberId] = useState<string | null>(null)
  const [authLoaded, setAuthLoaded] = useState(false)
  const [today, setToday] = useState(localToday)

  // 자정이 지나 입사일이 되면 새로고침 없이 바로 명단에 들어오도록 날짜를 1분마다 확인한다.
  useEffect(() => {
    const id = setInterval(() => setToday(prev => { const t = localToday(); return t === prev ? prev : t }), 60_000)
    return () => clearInterval(id)
  }, [])

  // 입사 예정자 제외를 기능마다 따로 하다 보니 새 기능·새 입사자 때마다 빠지는 곳이 생겼다 —
  // 여기서 한 번만 거르고 useMembers()가 기본으로 이 명단을 돌려준다.
  const activeMembers = useMemo(() => members.filter(m => isHiredBy(m, today)), [members, today])

  // 로그인 계정 ↔ 팀원 연결은 DB가 auth.uid()로 판단한다(사용자가 바꿀 수 있는 계정 이름으로 찾지 않는다).
  // 실패하면 "나 없음"으로 둔다 — 이름으로 대신 찾지 않는다.
  const loadMyMemberId = useCallback(async () => {
    const { data, error } = await createClient().rpc('current_member_id')
    setMyMemberId(error ? null : ((data as string | null) ?? null))
  }, [])

  const reload = useCallback(async () => {
    const supabase = createClient()
    const cols = 'id, name, nickname, role, color_key, position, hired_at, birthday, gives, needs, avatar_url, back_number'
    // 퇴사자(left_at)는 명단에서 뺀다. left_at 컬럼이 아직 없는 DB면 예전 조회로 대체.
    const withLeft = await supabase.from('members').select(`${cols}, left_at`).order('created_at')
    const data = withLeft.error ? (await supabase.from('members').select(cols).order('created_at')).data : withLeft.data
    if (data) setMembers((data as Member[]).filter(m => !m.left_at))
    setMembersLoaded(true)
  }, [])

  useEffect(() => {
    const supabase = createClient()
    reload()
    // 표시용 이름만 필요해 getUser(네트워크 왕복 + auth 잠금) 대신 저장된 세션을 읽는다(2026-11-23).
    // 실제 신원 확인은 서버(proxy·requireUser)와 DB(current_member_id)가 한다.
    let knownUserId: string | null = null
    let initialDone = false // 첫 조회(아래 Promise.all) 전에 온 SIGNED_IN은 첫 조회가 대신한다
    Promise.all([supabase.auth.getSession(), loadMyMemberId()]).then(([{ data }]) => {
      const user = data.session?.user
      knownUserId = user?.id ?? null
      initialDone = true
      setAuthName(user?.user_metadata?.name ?? user?.email ?? null)
      setAuthLoaded(true)
    })

    // 로그인/로그아웃/이름 변경 시에만 갱신. 콜백 안에서 supabase 호출을 바로 await하면 auth 잠금과
    // 교착될 수 있어(supabase-js 알려진 이슈) members 재조회는 setTimeout으로 콜백 밖에서 돌린다.
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== 'SIGNED_IN' && event !== 'SIGNED_OUT' && event !== 'USER_UPDATED') return
      setAuthName(session?.user?.user_metadata?.name ?? session?.user?.email ?? null)
      setAuthLoaded(true)
      // SIGNED_IN은 페이지를 열 때·탭에 돌아올 때도 같은 계정으로 다시 온다 — 계정이 실제로 바뀐 경우에만 다시 받는다.
      if (event === 'SIGNED_IN' && initialDone && (session?.user?.id ?? null) !== knownUserId) {
        knownUserId = session?.user?.id ?? null
        setTimeout(() => { reload(); loadMyMemberId() }, 0)
      }
      if (event === 'SIGNED_OUT') knownUserId = null
      if (event === 'SIGNED_OUT') setMyMemberId(null)
    })

    const channel = sharedChannel(`members-changes-${Math.random().toString(36).slice(2)}`) // 공용 실시간 채널(realtimeHub)에 붙는다
      .on('postgres_changes', { event: '*', schema: 'public', table: 'members' }, () => reload())
      .subscribe()

    return () => {
      sub.subscription.unsubscribe()
      channel.unsubscribe()
    }
  }, [reload, loadMyMemberId])

  return (
    <MembersContext.Provider value={{ members, activeMembers, today, membersLoaded, reload, authName, myMemberId, authLoaded }}>
      {children}
    </MembersContext.Provider>
  )
}

export function useMembersContext() {
  const ctx = useContext(MembersContext)
  if (!ctx) throw new Error('MembersProvider 바깥에서 useMembers/useCurrentMember를 호출했습니다.')
  return ctx
}
