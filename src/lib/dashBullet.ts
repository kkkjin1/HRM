// 회의록 글 칸 — 줄 맨 앞에 "- "(대시+띄어쓰기)를 치면 들여쓴 원형 블릿 "  • "으로 바꾼다.
// 블릿 줄에서 Tab = 2단계 "    ◦ "(한 번 더 들여쓴 빈 원), Shift+Tab = 1단계로 되돌리기(2026-11-30 사용자 요청).
// 바뀐 값을 textarea에 먼저 넣고 커서를 옮겨 두면 React가 같은 값으로 다시 그려도 커서가 안 튄다.
export const BULLET_1 = '  • '
export const BULLET_2 = '    ◦ '

function apply(el: HTMLTextAreaElement, lineStart: number, oldLen: number, prefix: string): string {
  const v = el.value
  const c = el.selectionStart, e = el.selectionEnd
  const next = v.slice(0, lineStart) + prefix + v.slice(lineStart + oldLen)
  const d = prefix.length - oldLen
  const move = (p: number) => (p >= lineStart + oldLen ? p + d : Math.min(p, lineStart) === p ? p : lineStart + prefix.length)
  el.value = next
  el.setSelectionRange(move(c), move(e))
  return next
}

export function dashToBullet(el: HTMLTextAreaElement): string {
  const v = el.value
  const c = el.selectionStart
  if (c >= 2 && el.selectionEnd === c && v[c - 1] === ' ' && v[c - 2] === '-' && (c === 2 || v[c - 3] === '\n')) {
    return apply(el, c - 2, 2, BULLET_1)
  }
  return v
}

// Tab/Shift+Tab — 커서가 있는 줄이 블릿 줄이면 단계를 바꾸고 새 값을, 아니면 null(평소 Tab 동작 그대로)
export function bulletTab(el: HTMLTextAreaElement, shift: boolean): string | null {
  const v = el.value
  const lineStart = v.lastIndexOf('\n', el.selectionStart - 1) + 1
  const rest = v.slice(lineStart)
  if (!shift) {
    if (rest.startsWith(BULLET_1)) return apply(el, lineStart, BULLET_1.length, BULLET_2)
    if (rest.startsWith('• ')) return apply(el, lineStart, 2, BULLET_2) // 예전에 들여쓰기 없이 만든 블릿
    if (rest.startsWith(BULLET_2)) return v // 이미 2단계 — 칸 이동 대신 그대로
    return null
  }
  if (rest.startsWith(BULLET_2)) return apply(el, lineStart, BULLET_2.length, BULLET_1)
  if (rest.startsWith(BULLET_1) || rest.startsWith('• ')) return v
  return null
}
