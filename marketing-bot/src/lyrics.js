// 공식 가사와 음성 인식 결과를 맞춰 줄마다 시작 시간을 구한다.
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7a3]/
const LABEL = /^(verse|chorus|pre-?chorus|post-?chorus|bridge|intro|outro|hook|refrain|interlude|drop|rap|break|instrumental|벌스|코러스|후렴|브릿지)\b[\s\d:.-]*$/i
const CREDIT = /^(credits?$|(lyrics?|words|music|composed|arranged|produced|written|vocals?|mixed|mastered|piano|synthesizer|drums|bass|guitar|computer programming)\b.*\bby\b|(작사|작곡|편곡)\s*[:：])/i

export function lyricLines(lyrics) {
  return (lyrics || '').split(/\r?\n/).map((l) => l.trim())
    .filter((l) => l && !CREDIT.test(l) && !/^[[(*{<].*[\])*}>]$/.test(l) && !LABEL.test(l) && /[\p{L}\p{N}]/u.test(l))
}

// 라틴 문자는 단어 단위, 한중일 문자는 글자 단위로 비교한다. 한국어는 띄어쓰기가 인식마다 달라진다.
export function tokenize(text) {
  return (text.normalize('NFKC').toLowerCase().replace(/['’`]/g, '').match(/[\p{L}\p{N}\p{M}]+/gu) || [])
    .flatMap((w) => (CJK.test(w) ? [...w] : [w]))
}

function similarity(a, b) {
  if (a === b) return 1
  if (CJK.test(a) || CJK.test(b)) return 0
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return 1 - row[b.length] / Math.max(a.length, b.length)
}

export function alignLyrics(lines, words) {
  const A = lines.flatMap((text, line) => tokenize(text).map((t, k) => ({ t, line, k })))
  const B = words.flatMap(({ w, s, e }) => {
    const ts = tokenize(w)
    return ts.map((t, i) => ({ t, s: s + ((e - s) * i) / ts.length, e: s + ((e - s) * (i + 1)) / ts.length }))
  })
  const W = B.length + 1
  const score = new Float64Array((A.length + 1) * W)
  const from = new Uint8Array(score.length)
  const GAP = -0.35
  for (let i = 0; i <= A.length; i++) for (let j = 0; j < W; j++) {
    const at = i * W + j
    if (!i || !j) { score[at] = (i + j) * GAP; from[at] = i ? 1 : 2; continue }
    const sim = similarity(A[i - 1].t, B[j - 1].t)
    const diag = score[at - W - 1] + (sim >= 0.6 ? sim * 1.5 : -1)
    const up = score[at - W] + GAP
    const left = score[at - 1] + GAP
    score[at] = Math.max(diag, up, left)
    from[at] = score[at] === diag ? 0 : score[at] === up ? 1 : 2
  }
  for (let i = A.length, j = B.length; i && j;) {
    const at = i * W + j
    if (from[at] === 1) i--
    else if (from[at] === 2) j--
    else {
      i--; j--
      if (similarity(A[i].t, B[j].t) >= 0.6) A[i].hit = B[j]
    }
  }

  const out = lines.map((text, line) => {
    const tokens = A.filter((a) => a.line === line)
    const hits = tokens.filter((a) => a.hit)
    if (!hits.length) return { text, start: null, end: null, confidence: 0 }
    const [first] = hits
    // 첫 단어를 못 들었으면 앞 단어 수만큼 거슬러 올라가 추정한다.
    const start = first.hit.s - Math.min(first.k * (CJK.test(first.t) ? 0.16 : 0.28), 1.5)
    return { text, start, end: hits.at(-1).hit.e, confidence: hits.length / tokens.length }
  })
  let prev = 0
  for (const l of out) {
    if (l.start === null) continue
    l.start = +Math.max(l.start, prev).toFixed(2)
    l.end = +Math.max(l.end, l.start + 0.2).toFixed(2)
    l.confidence = +l.confidence.toFixed(2)
    prev = l.start + 0.1
  }
  return out
}
