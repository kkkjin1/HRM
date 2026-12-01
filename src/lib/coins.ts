'use client'

// 🪙 코인 지갑 하나(2026-12-01, supabase/unify_coins.sql) — 잔액 = race_garage.coins.
// 레이싱·폭탄·격투기·포격전·물주기로 벌고, 차 부품·옷장·호떡 물건에 쓴다. 폭탄 옷장 coins 는 거울.
// 잔액이 바뀌면 COINS_CHANGED 를 쏘아 다른 화면(광장 메뉴 🪙 등)이 다시 읽게 한다.
import { createClient } from '@/lib/supabase/client'

export const COINS_CHANGED = 'hrm:coins-changed'
export const coinsChanged = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(COINS_CHANGED)) }

// 격투기·포격전 판 끝 보상 — 받은 코인 수(0 = 상한·이미 받음), 실패하면 null
export async function gameReward(game: 'brawl' | 'fort', gid: string, result: 'win' | 'lose' | 'draw', rank: number, humans: number): Promise<number | null> {
  const { data, error } = await createClient().rpc('game_reward', { p_game: game, p_gid: gid, p_result: result, p_rank: rank, p_humans: humans })
  if (error || typeof data !== 'number') return null
  coinsChanged()
  return data
}
export const rewardText = (got: number | null) => got === null ? null : got > 0 ? `🪙 코인 +${got}` : '🪙 오늘 받을 수 있는 코인을 다 받았어요'
