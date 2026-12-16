const cleanTag = (t) => t.replace(/[#\s]/g, '')

export function finalCaption({ caption, hashtags }) {
  return [caption.trim(), hashtags.map((t) => `#${t}`).join(' ')].filter(Boolean).join('\n\n')
}

// 인스타 제한(캡션 2,200자, 해시태그 30개, 멘션 20개)을 게시 시점이 아니라 초안 단계에서 확인한다.
export function checkCaption(content) {
  const out = { ...content, hashtags: [...new Set(content.hashtags.map(cleanTag).filter(Boolean))] }
  const full = finalCaption(out)
  if (!full) throw new Error('캡션이 비어 있습니다')
  if (full.length > 2200) throw new Error(`캡션이 인스타 제한 2,200자를 넘습니다 (${full.length}자)`)
  if ((full.match(/#[^\s#]+/g) || []).length > 30) throw new Error('해시태그가 30개를 넘습니다')
  if ((full.match(/@[\w.]+/g) || []).length > 20) throw new Error('멘션이 20개를 넘습니다')
  return out
}
