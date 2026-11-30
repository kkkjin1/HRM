// 도시 찍기 지도의 시·도/주 경계(얇은 선) — /geo/admin1.json(Natural Earth admin-1 단순화, 약 0.5MB)을
// 도시 찍기를 처음 열 때 한 번만 받아 온다(Supabase 안 씀, Vercel 정적 파일). 만들기: scratchpad genadmin1.cjs.
// 파일 형식: { q, r: [[x0, y0, dx, dy, ...]] } — 경도·위도 ×q 정수, 첫 점 뒤는 차이값.

export type AdminRing = { pts: Float32Array; minLon: number; maxLon: number; minLat: number; maxLat: number } // pts = [lon, lat, lon, lat, ...]

let data: AdminRing[] | null = null
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

export function admin1(): AdminRing[] | null { return data }

// 아직 없으면 받아 온다. 받으면 onReady를 한 번 부른다(지도 다시 그리기용)
export function loadAdmin1(onReady?: () => void) {
  if (data) return
  if (onReady) listeners.add(onReady)
  if (loading) return
  loading = fetch('/geo/admin1.json')
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j: { q: number; r: number[][] }) => {
      data = j.r.map(enc => {
        const n = enc.length / 2
        const pts = new Float32Array(enc.length)
        let x = 0, y = 0
        let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity
        for (let i = 0; i < n; i++) {
          x = i ? x + enc[2 * i] : enc[0]
          y = i ? y + enc[2 * i + 1] : enc[1]
          const lon = x / j.q, lat = y / j.q
          pts[2 * i] = lon; pts[2 * i + 1] = lat
          if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon
          if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat
        }
        return { pts, minLon, maxLon, minLat, maxLat }
      })
      listeners.forEach(l => l()); listeners.clear()
    })
    .catch(() => { loading = null }) // 실패하면 시·도 선 없이 나라 지도만(다음에 다시 시도)
}
