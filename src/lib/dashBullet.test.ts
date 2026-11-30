import { describe, expect, it } from 'vitest'
import { BULLET_1, BULLET_2, bulletTab, dashToBullet } from './dashBullet'

// textarea 대신 쓰는 작은 가짜 — 값과 커서만 흉내 낸다.
function fake(value: string, caret = value.length) {
  const el = { value, selectionStart: caret, selectionEnd: caret, setSelectionRange: (a: number, b: number) => { el.selectionStart = a; el.selectionEnd = b } }
  return el as unknown as HTMLTextAreaElement
}

describe('줄 맨 앞 "- " → 들여쓴 "  • "', () => {
  it('첫 줄 맨 앞', () => expect(dashToBullet(fake('- '))).toBe(BULLET_1))
  it('둘째 줄 맨 앞', () => expect(dashToBullet(fake('안건\n- '))).toBe(`안건\n${BULLET_1}`))
  it('줄 중간의 "- "는 그대로', () => expect(dashToBullet(fake('a - '))).toBe('a - '))
  it('커서는 블릿 뒤로, 뒤 글은 유지', () => {
    const el = fake('- 뒤', 2)
    expect(dashToBullet(el)).toBe(`${BULLET_1}뒤`)
    expect(el.selectionStart).toBe(BULLET_1.length)
  })
})

describe('블릿 줄에서 Tab = 2단계 ◦, Shift+Tab = 1단계', () => {
  it('Tab → 2단계, 커서는 글자 기준 그대로', () => {
    const el = fake(`안건\n${BULLET_1}할 일`)
    expect(bulletTab(el, false)).toBe(`안건\n${BULLET_2}할 일`)
    expect(el.selectionStart).toBe(el.value.length)
  })
  it('Shift+Tab → 1단계', () => {
    const el = fake(`${BULLET_2}세부`)
    expect(bulletTab(el, true)).toBe(`${BULLET_1}세부`)
  })
  it('예전 "• " 블릿도 Tab으로 2단계', () => expect(bulletTab(fake('• 옛날'), false)).toBe(`${BULLET_2}옛날`))
  it('블릿 아닌 줄은 null(평소 Tab — 칸 이동)', () => expect(bulletTab(fake('그냥 글'), false)).toBeNull())
  it('커서가 블릿 기호 앞에 있어도 기호 뒤로 보정', () => {
    const el = fake(`${BULLET_1}글`, 1)
    bulletTab(el, false)
    expect(el.selectionStart).toBe(BULLET_2.length)
  })
})
