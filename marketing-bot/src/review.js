import { finalCaption } from './content.js'

const plain = (s) => (s || '').normalize('NFKC').toLowerCase()
const squash = (s) => plain(s).replace(/[^\p{L}\p{N}]/gu, '')
const has = (text, phrase) => {
  const words = plain(phrase).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return !!words && new RegExp(`(^|[^\\p{L}\\p{N}])${words}($|[^\\p{L}\\p{N}])`, 'u').test(plain(text))
}

// 비교에 쓰는 내용만 뽑는다.
const gist = (c) => ({
  title: c.title, caption: finalCaption(c), track: c.track && { pId: c.track.pId, title: c.track.title, artist: c.track.artistName },
  text: c.slides ? c.slides.map((s) => [s.headline, s.subtext].filter(Boolean).join(' - ')).join(' / ') : c.plan?.hook || '',
})
const PUBLISHED = ['published', 'uncertain']
const MIN_EXACT = 20 // 이보다 짧은 캡션은 우연히 같을 수 있다

// 이미 올렸거나 만들었던 콘텐츠와 겹치는지 확인한다. 기준은 content-design/review.md.
export class Review {
  constructor({ spec, ai, store, instagram }) {
    Object.assign(this, { spec, ai, store, instagram })
  }

  // 인스타 게시물과 봇 기록을 최신순으로 합친다. 인스타를 못 읽으면 이유를 남기고 봇 기록만 쓴다.
  async history({ exceptId } = {}) {
    const bot = this.store.records().filter((r) => r.id !== exceptId && r.content.caption).map((r) => ({
      key: `post:${r.id}:${r.version}`, from: 'bot', status: r.status, date: r.created_at.slice(0, 10), link: r.permalink, ...gist(r.content),
    }))
    let media = []
    let problem = null
    if (!this.instagram.configured) problem = '인스타 계정이 아직 연결되지 않았어요'
    else {
      try {
        media = await this.instagram.posts()
      } catch (err) {
        console.error('인스타 게시 기록 조회 실패', err)
        problem = `인스타 기록을 불러오지 못했어요 (${err.message})`
      }
    }
    const known = new Set(bot.map((e) => e.link).filter(Boolean)) // 봇이 올린 게시물은 봇 기록에 이미 있다
    const instagram = media.filter((m) => !known.has(m.permalink)).map((m) => ({
      key: `ig:${m.id}`, from: 'instagram', status: 'published', date: (m.timestamp || '').slice(0, 10), link: m.permalink,
      title: (m.caption || '').split('\n')[0].slice(0, 60) || '(캡션 없음)', caption: m.caption || '', text: '',
    }))
    const entries = [...bot, ...instagram].sort((a, b) => b.date.localeCompare(a.date))
    return { entries, problem, compared: { instagram: problem ? null : media.length, bot: bot.length } }
  }

  // 소재를 고를 때 미리 피하도록 보여 줄 목록
  recent({ entries }, limit = 60) {
    return entries.slice(0, limit).map((e) => (e.from === 'bot' ? e.title : e.caption.replace(/\s+/g, ' ').slice(0, 120))).filter(Boolean)
  }

  sameTrack(track, entry) {
    if (entry.track) return entry.track.pId === track.pId
    return has(entry.caption, track.title) && has(entry.caption, track.artist)
  }

  posted(track, { entries }) {
    return entries.some((e) => this.sameTrack({ pId: track.pId, title: track.title, artist: track.artistName }, e))
  }

  // 초안마다 { verdict, reason, matches, seen, compared, problem }. 검수가 실패하면 verdict는 'unknown'.
  async check(contents, history) {
    const { entries, problem, compared } = history
    const base = { compared, problem, seen: entries.map((e) => e.key) }
    const point = ({ key, title, link, date, from, status }) => ({ key, title, link, date, from, status })
    const drafts = contents.map(gist)
    const results = drafts.map((d) => {
      const song = d.track ? entries.filter((e) => this.sameTrack(d.track, e)) : []
      if (song.length) return { ...base, verdict: 'duplicate', reason: '같은 곡을 이미 다뤘어요.', matches: song.slice(0, 3).map(point) }
      const body = squash(d.caption)
      const same = body.length >= MIN_EXACT ? entries.filter((e) => squash(e.caption) === body) : []
      return same.length ? { ...base, verdict: 'duplicate', reason: '캡션이 똑같은 콘텐츠가 있어요.', matches: same.slice(0, 3).map(point) } : null
    })

    const left = drafts.map((d, i) => ({ ...d, i })).filter(({ i }) => !results[i])
    const pool = entries.slice(0, this.spec.compareLatest)
    if (!left.length) return results
    if (!pool.length && left.length === 1) {
      results[left[0].i] = { ...base, verdict: 'clear', reason: '', matches: [] }
      return results
    }
    try {
      const answers = await this.ai.review({
        spec: this.spec,
        drafts: left.map((d) => ({ id: `N${d.i + 1}`, title: d.title, text: d.text, caption: d.caption })),
        entries: pool.map((e, i) => ({ id: `P${i + 1}`, date: e.date, status: e.status, title: e.title, text: e.text, caption: e.caption.slice(0, 500) })),
      })
      for (const { i, title } of left) {
        const a = answers.find((r) => r.draft === `N${i + 1}`)
        if (!a) throw new Error(`"${title}"의 검수 결과가 없습니다`)
        // 함께 만든 초안끼리 겹치면 뒤의 것에만 표시한다.
        const siblings = a.match_ids.filter((id) => /^N\d+$/.test(id)).map((id) => Number(id.slice(1)) - 1)
        const matches = [
          ...a.match_ids.filter((id) => /^P\d+$/.test(id)).map((id) => pool[Number(id.slice(1)) - 1]).filter(Boolean).map(point),
          ...siblings.filter((n) => n >= 0 && n < i).map((n) => ({ key: `new:${n}`, title: drafts[n].title, link: null, date: '', from: 'bot', status: 'draft' })),
        ]
        const onlyLater = !matches.length && siblings.some((n) => n > i)
        const clear = a.verdict === 'clear' || onlyLater
        results[i] = { ...base, verdict: clear ? 'clear' : a.verdict, reason: clear ? '' : a.reason, matches: clear ? [] : matches.slice(0, 3) }
      }
    } catch (err) {
      console.error('중복 검수 실패', err)
      for (const { i } of left) results[i] = { ...base, verdict: 'unknown', reason: err.message, matches: [], seen: [] }
    }
    return results
  }

  // 글이 바뀐 수정본만 다시 검수한다.
  async afterEdit(id, before, after) {
    if (JSON.stringify(gist(before)) === JSON.stringify(gist(after))) return after
    const [review] = await this.check([after], await this.history({ exceptId: id }))
    return { ...after, review }
  }

  // 게시 직전: 검수한 뒤에 새로 올라온 게시물만 비교한다. 멈춰야 하면 결과를, 괜찮으면 null을 돌려준다.
  async beforePublish(id, content) {
    const history = await this.history({ exceptId: id })
    if (history.problem) return { verdict: 'unknown', reason: history.problem, matches: [] }
    const seen = new Set(content.review?.seen)
    const entries = history.entries.filter((e) => PUBLISHED.includes(e.status) && !seen.has(e.key))
    if (!entries.length) return null
    const [result] = await this.check([content], { ...history, entries })
    return result.verdict === 'clear' ? null : result
  }
}
