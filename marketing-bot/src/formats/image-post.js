import { checkCaption, finalCaption } from '../content.js'
import { collectHeadlines } from '../sources.js'

// 뉴스와 웹 검색으로 소재를 찾아 이미지 1~N장을 만든다.
export class ImagePost {
  constructor({ spec, brand, ai, images, review, collect = collectHeadlines }) {
    Object.assign(this, { spec, brand, ai, images, review, collect })
  }

  check(content) {
    const { length } = content.slides
    if (length < 1 || length > this.spec.maxSlides) throw new Error(`슬라이드는 1~${this.spec.maxSlides}장이어야 합니다 (현재 ${length}장)`)
    if (content.slides.some((s) => !s.headline.trim())) throw new Error('제목이 빈 슬라이드가 있습니다')
    return checkCaption(content)
  }

  async create({ count, topic, date }) {
    const headlines = await this.collect(this.brand.feeds)
    const { plans, errors } = await this.#plan({ count, topic, date, headlines })
    const built = await Promise.allSettled(plans.map(async (p) => this.images.buildNew(this.check(p), this.spec)))
    return {
      contents: built.filter((r) => r.status === 'fulfilled').map((r) => r.value),
      errors: [...errors, ...built.filter((r) => r.status === 'rejected').map((r) => r.reason)],
    }
  }

  // 이미지 비용을 쓰기 전에 검수한다. 봇이 고른 소재가 중복이면 한 번 더 찾고, 요청받은 주제는 만들되 경고를 남긴다.
  async #plan({ count, topic, date, headlines }) {
    const history = await this.review.history()
    const plans = []
    const dropped = []
    const errors = []
    for (let attempt = 0; attempt < 2 && plans.length < count; attempt++) {
      let proposed
      try {
        proposed = await this.ai.propose({
          spec: this.spec, count: count - plans.length, headlines, topic, date,
          recentTitles: [...[...plans, ...dropped].map((p) => p.title), ...this.review.recent(history)],
        })
      } catch (err) {
        if (!attempt) throw err
        errors.push(err)
        break
      }
      const drafts = proposed.map((p) => ({ ...p, format: this.spec.id }))
      const reviews = (await this.review.check([...plans, ...drafts], history)).slice(plans.length)
      drafts.forEach((p, i) => (!topic && reviews[i].verdict === 'duplicate' ? dropped : plans).push({ ...p, review: reviews[i] }))
    }
    if (plans.length < count && dropped.length) {
      errors.push(new Error(`이미 다룬 내용과 겹쳐 ${count - plans.length}개를 만들지 않았습니다: ${dropped.map((p) => `${p.title}${p.review.matches[0] ? ` ↔ ${p.review.matches[0].title}` : ''}`).join(', ')}`))
    }
    return { plans, errors }
  }

  async interpret({ content, references, ...rest }) {
    return this.ai.revise({
      ...rest, content, spec: this.spec, attachmentCount: references.length,
      images: await Promise.all(content.slides.map((s) => this.images.read(s.file))),
    })
  }

  async apply(content, result, references) {
    this.check({ ...content, caption: result.caption, hashtags: result.hashtags, slides: result.slides }) // 이미지 비용을 쓰기 전에 확인
    return this.check(await this.images.buildRevision(content, result, references, this.spec))
  }

  notes() {
    return ''
  }

  assets(content) {
    return content.slides.map((s, i) => ({ file: s.file, name: `${i + 1}.jpg`, alt: s.alt }))
  }

  payload(content, urls) {
    return { caption: finalCaption(content), images: urls.map((url, i) => ({ url, alt: content.slides[i].alt })) }
  }
}
