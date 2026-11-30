import { describe, expect, it } from 'vitest'
import { BIG_MAPS, CELL_WATER, boardSize, connected, isBigMap, newBombState, oddMid } from './bomb'

const seats6 = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => ({ id, team: (i < 3 ? 'A' : 'B') as 'A' | 'B' }))

describe('큰 맵(31×21) 5종', () => {
  it('큰 맵은 인원과 상관없이 31×21, 작은 맵은 그대로', () => {
    for (const m of BIG_MAPS) { expect(boardSize('versus', 2, false, m)).toEqual([31, 21]); expect(isBigMap(m)).toBe(true) }
    expect(boardSize('versus', 6, false, 'forest')).toEqual([21, 15])
    expect(boardSize('versus', 4, false, 'forest')).toEqual([17, 13])
  })
  for (const m of BIG_MAPS) {
    it(`${m}: 배치가 펼쳐지고 6자리 모두 서로 이어져 있다(상자는 부술 수 있으니 길로 침)`, () => {
      for (const seed of [1, 7, 42]) {
        const s = newBombState(seed, seats6, 0.72, 'versus', m)
        expect([s.cols, s.rows]).toEqual([31, 21])
        expect(s.timeLimit).toBe(300)
        const my = oddMid(s.rows)
        const pts: [number, number][] = [[1, 1], [1, my], [1, s.rows - 2], [s.cols - 2, 1], [s.cols - 2, my], [s.cols - 2, s.rows - 2]]
        expect(connected(s.grid, s.cols, s.rows, pts), `${m} seed ${seed}`).toBe(true)
        // 시작 자리는 비어 있다
        for (const p of s.players) expect(s.grid[p.y * s.cols + p.x]).toBe(0)
      }
    })
  }
  it('배는 바다가 있고, 놀이공원·번화가·사무실은 순간이동 문이 있다', () => {
    const ship = newBombState(1, seats6, 0.72, 'versus', 'ship')
    expect(ship.grid.filter(c => c === CELL_WATER).length).toBeGreaterThan(40)
    expect(newBombState(1, seats6, 0.72, 'versus', 'bigpark').portals.length).toBe(4)
    expect(newBombState(1, seats6, 0.72, 'versus', 'downtown').portals.length).toBe(1)
    expect(newBombState(1, seats6, 0.72, 'versus', 'office').portals.length).toBe(1)
  })
})
