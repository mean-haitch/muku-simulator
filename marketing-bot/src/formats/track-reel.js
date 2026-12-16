import path from 'node:path'
import { checkCaption, finalCaption } from '../content.js'
import { frames } from '../audio.js'
import { renderReel } from '../reel.js'

const FIELDS = ['first_line', 'reveal_line', 'last_line', 'show_lyrics', 'clip_start', 'lyric_offset', 'line_edits', 'hook', 'credits', 'cover_text', 'tone']
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

// MUKU MUSIC의 곡 하나를 골라 가사 릴스를 만든다.
export class TrackReel {
  constructor({ spec, ai, tracks, store, review, dir, fonts, render = renderReel, snapshot = frames }) {
    Object.assign(this, { spec, ai, tracks, store, review, dir, fonts, render, snapshot })
  }

  usage = '<곡 제목>'

  async create({ count, topic, request, exceptId }) {
    const used = new Set([...this.spec.skipTracks, ...this.store.usedTracks()])
    const [all, history] = await Promise.all([this.tracks.list(), this.review.history({ exceptId })])
    let queue
    if (topic) {
      const key = topic.toLowerCase()
      const found = all.filter((t) => `${t.title} ${t.artistName} ${t.pId}`.toLowerCase().includes(key))
      const exact = found.filter((t) => t.title.toLowerCase() === key || t.pId === topic)
      const picks = exact.length ? exact : found
      if (!picks.length) throw new Error(`MUKU MUSIC에서 "${topic}"에 맞는 곡을 찾지 못했습니다`)
      if (picks.length > 1) throw new Error(`"${topic}"에 맞는 곡이 여러 개입니다. 더 정확히 적어 주세요: ${picks.slice(0, 5).map((t) => `${t.title} (${t.artistName}, ${t.pId})`).join(', ')}`)
      queue = [{ track: picks[0], reason: '요청받은 곡입니다.' }]
    } else {
      const candidates = all.filter((t) => !used.has(t.pId) && !this.review.posted(t, history)).slice(0, request ? undefined : 40) // 조건이 있으면 전체에서 찾는다
      if (!candidates.length) throw new Error('아직 소개하지 않은 곡이 없습니다')
      const picks = await this.ai.pickTracks({ spec: this.spec, count: count + 2, tracks: candidates, recent: this.review.recent(history), request })
      const seen = new Set()
      queue = picks.filter((p) => !seen.has(p.id) && seen.add(p.id)).map((p) => ({ track: candidates.find((t) => t.pId === p.id), reason: p.reason })).filter((p) => p.track)
      if (!queue.length) throw new Error('소개할 만한 곡을 고르지 못했습니다')
    }

    const contents = []
    const errors = []
    for (const { track, reason } of queue) { // 실패하면 다음 후보로 넘어간다
      if (contents.length === count) break
      try {
        contents.push(await this.#first(track, reason, { history, requested: !!topic }))
      } catch (err) {
        console.error(`트랙 릴스 실패: ${track.title}`, err)
        errors.push(new Error(`${track.title}: ${err.message}`))
      }
    }
    return { contents, errors: contents.length === count ? [] : errors }
  }

  async #first(track, reason, { history, requested }) {
    const { pId, title, artistName, description, genres } = track
    const info = { pId, title, artistName, description: description || '', genres: (genres || []).map((g) => g.name) }
    const analysis = await this.tracks.prepare(track)
    let problem
    for (let attempt = 0; attempt < 3; attempt++) {
      const plan = await this.ai.planReel({ spec: this.spec, track: info, analysis, problem })
      let ready
      try {
        ready = await this.#resolve(plan, analysis)
      } catch (err) {
        problem = err.message // 길이나 줄 번호가 맞지 않으면 이유를 알려 주고 다시 고르게 한다
        continue
      }
      const content = {
        format: this.spec.id, title: `${title} - ${artistName}`, angle: `${reason}${plan.note ? `\n확인할 점: ${plan.note}` : ''}`,
        sources: [`https://muku.xyz/music/${pId}`], track: info, aiGenerated: plan.ai_generated, caption: plan.caption, hashtags: plan.hashtags,
        plan: Object.fromEntries(FIELDS.map((k) => [k, plan[k]])),
      }
      const checked = this.check(content)
      const [review] = await this.review.check([checked], history) // 영상을 만들기 전에 검수한다
      if (review.verdict === 'duplicate' && !requested) throw new Error(`이미 다룬 내용과 겹칩니다 (${review.reason})`)
      return this.#build({ ...checked, review }, analysis, ready)
    }
    throw new Error(`알맞은 구간을 찾지 못했습니다 (${problem})`)
  }

  check(content) {
    if (!content.plan.hook.trim()) throw new Error('첫 화면 문장이 비어 있습니다')
    if (content.plan.hook.length > 80) throw new Error('첫 화면 문장이 80자를 넘습니다')
    if (content.plan.credits.length > 3 || content.plan.credits.some((c) => c.length > 60)) throw new Error('크레딧은 60자 이하로 최대 3줄입니다')
    return checkCaption(content)
  }

  // 줄 번호를 실제 가사와 시간으로 바꾸고, 길이가 맞는지 렌더링 전에 확인한다.
  // 같은 구간을 고칠 때는 처음 들은 시간을 다시 쓴다. 요청하지 않은 줄이 움직이면 안 된다.
  async #resolve(plan, analysis, heard) {
    if (!plan.show_lyrics) return { lines: [], plan: { ...plan, reveal: 0 } }
    const { first_line: a, reveal_line: r, last_line: b } = plan
    const picked = analysis.lines.slice(a, b + 1)
    if (a < 0 || b >= analysis.lines.length || a > r || r > b) throw new Error('가사 줄 번호는 first_line ≤ reveal_line ≤ last_line 이어야 합니다')
    if (picked[0].start === null || picked.at(-1).start === null) throw new Error('첫 줄과 마지막 줄은 시간이 확인된 줄이어야 합니다')
    if (picked.filter((l) => l.start === null).length > picked.length / 3) throw new Error('시간을 확인하지 못한 가사가 너무 많은 구간입니다')
    const edits = new Map(plan.line_edits.map((e) => [e.line, e]))
    const refined = heard?.from === a && heard.to === b ? heard.lines : await this.tracks.refine(analysis, a, b)
    const lines = refined.map((l, i) => {
      const shift = plan.lyric_offset + (edits.get(a + i)?.shift ?? 0)
      return { ...l, start: l.start + shift, end: l.end + shift, text: edits.get(a + i)?.text.trim() || l.text }
    })
    if (lines.some((l, i) => i && l.start <= lines[i - 1].start)) throw new Error('가사 시간이 앞줄보다 빨라집니다')
    const ready = { lines, heard: { from: a, to: b, lines: refined }, clipFrom: refined[0].start, plan: { ...plan, reveal: r - a } }
    this.timing(ready, analysis)
    return ready
  }

  timing({ lines, plan, clipFrom }, analysis) {
    return this.render.timeline({ lines, reveal: plan.reveal, clipStart: plan.clip_start, clipFrom, seconds: analysis.seconds, spec: this.spec })
  }

  async #build(content, analysis, ready) {
    const video = await this.render({ analysis, lines: ready.lines, clipFrom: ready.clipFrom, plan: ready.plan, spec: this.spec, track: content.track, outDir: this.dir, fonts: this.fonts })
    const unsure = ready.lines.filter((l) => !l.sure).map((l) => ({ at: +(l.start - video.start).toFixed(1), text: l.text }))
    return { ...content, file: video.file, video: { ...video, file: undefined }, unsure, lyricless: !ready.lines.length, heard: ready.heard }
  }

  async interpret({ content, references, ...rest }) {
    const analysis = await this.#analysis(content)
    const { duration, reveal } = content.video
    return this.ai.reviseReel({
      ...rest, content, analysis, spec: this.spec, attachmentCount: references.length,
      images: await this.snapshot(path.join(this.dir, content.file), [1, (reveal + duration) / 2, duration - 1]),
    })
  }

  // 분석 파일이 지워졌으면 다시 내려받는다.
  async #analysis({ track }) {
    const saved = await this.tracks.saved(track.pId)
    if (saved) return saved
    const found = (await this.tracks.list()).find((t) => t.pId === track.pId)
    if (!found) throw new Error('MUKU MUSIC에서 이 곡을 더 이상 찾을 수 없습니다')
    return this.tracks.prepare(found)
  }

  async apply(content, result) {
    const plan = Object.fromEntries(FIELDS.map((k) => [k, result[k]]))
    const before = Object.fromEntries(FIELDS.map((k) => [k, content.plan[k] ?? (k === 'tone' ? 'auto' : undefined)]))
    const next = this.check({ ...content, plan, caption: result.caption, hashtags: result.hashtags })
    if (JSON.stringify(plan) === JSON.stringify(before)) return next // 캡션만 바뀌면 영상을 다시 만들지 않는다
    const analysis = await this.#analysis(content)
    return this.#build(next, analysis, await this.#resolve(plan, analysis, content.heard))
  }

  // 같은 스레드에서 다른 곡으로 바꾼다.
  async swap(id, { song, request }) {
    const { contents, errors } = await this.create({ count: 1, topic: song, request, exceptId: id })
    if (!contents.length) throw errors[0]
    return contents[0]
  }

  notes({ unsure, lyricless, video }) {
    const notes = []
    if (lyricless) notes.push('가사를 쓰지 않고 곡 제목과 아티스트를 넣었어요.')
    if (unsure.length) notes.push(`가사 타이밍을 확인해 주세요: ${unsure.map((l) => `${clock(l.at)} "${l.text}"`).join(', ')}`)
    return [`영상 ${Math.round(video.duration)}초, 원곡 ${clock(video.start)}부터`, ...notes].join('\n')
  }

  assets(content) {
    return [{ file: content.file, name: 'reel.mp4', alt: `${content.title} reel` }]
  }

  payload(content, [url]) {
    return { caption: finalCaption(content), video: { url, coverMs: Math.round(((content.video.reveal + content.video.end) / 2) * 1000) }, aiGenerated: content.aiGenerated }
  }
}
