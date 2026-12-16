import fs from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { renderSlides } from '../canvas.js'
import { checkCaption, finalCaption } from '../content.js'
import { collectHeadlines } from '../sources.js'

const FIXES = 2
const page = (pId) => `https://muku.xyz/music/${pId}`

// MUKU의 곡과 창작자 이야기로 소재를 잡고, Claude가 HTML로 그린 이미지 1~N장을 만든다.
export class DesignPost {
  constructor({ spec, brand, ai, tracks, store, review, dir, drive, collect = collectHeadlines, render = renderSlides }) {
    Object.assign(this, { spec, brand, ai, tracks, store, review, dir, drive, collect, render })
  }

  check(content) {
    const { length } = content.slides
    if (length < 1 || length > this.spec.maxSlides) throw new Error(`슬라이드는 1~${this.spec.maxSlides}장이어야 합니다 (현재 ${length}장)`)
    if (content.slides.some((s) => !s.headline.trim())) throw new Error('제목이 빈 슬라이드가 있습니다')
    return checkCaption(content)
  }

  async create({ count, topic, request, date }) {
    const [catalog, history, headlines] = await Promise.all([this.tracks.list(), this.review.history(), topic ? this.collect(this.brand.feeds) : []])
    const theme = [topic, request].filter(Boolean).join(' / ')
    const driveErrors = []
    const assets = await this.#assetList().catch((err) => (driveErrors.push(err), []))
    const { plans, errors } = await this.#plan({ count, topic: theme, date, headlines, catalog, history, assets })
    errors.push(...driveErrors)
    const contents = []
    const recent = this.store.records().map((r) => r.content.slides?.[0]?.background).filter(Boolean).slice(0, 2)
    for (const p of plans) {
      try {
        contents.push(await this.#draw(p, recent))
        recent.unshift(contents.at(-1).slides[0].background)
      } catch (err) {
        console.error(`이미지 디자인 실패: ${p.title}`, err)
        errors.push(new Error(`${p.title}: ${err.message}`))
      }
    }
    return { contents, errors }
  }

  // 그리기 전에 검수한다. 봇이 고른 소재가 중복이면 한 번 더 찾고, 요청받은 주제는 만들되 경고를 남긴다.
  async #plan({ count, topic, date, headlines, catalog, history, assets }) {
    const plans = []
    const dropped = []
    const errors = []
    for (let attempt = 0; attempt < 2 && plans.length < count; attempt++) {
      let proposed
      try {
        proposed = await this.ai.planPosts({
          spec: this.spec, count: count - plans.length, topic, date, headlines, catalog, assets,
          recentTitles: [...[...plans, ...dropped].map((p) => p.title), ...this.review.recent(history)],
        })
      } catch (err) {
        if (!attempt) throw err
        errors.push(err)
        break
      }
      const drafts = proposed.map(({ track_ids, asset_ids = [], note, angle, ...p }) => {
        const tracks = this.#known(track_ids, catalog)
        const used = this.#knownAssets(asset_ids, assets)
        return this.check({
          ...p, format: this.spec.id, tracks, assets: used,
          angle: `${angle}${note ? `\n확인할 점: ${note}` : ''}${used.length ? `\n쓴 드라이브 에셋: ${used.map((a) => a.path).join(', ')}` : ''}`,
          sources: [...new Set([...tracks.map((t) => page(t.pId)), ...p.sources])],
        })
      })
      const reviews = (await this.review.check([...plans, ...drafts], history)).slice(plans.length)
      drafts.forEach((p, i) => (!topic && reviews[i].verdict === 'duplicate' ? dropped : plans).push({ ...p, review: reviews[i] }))
    }
    if (plans.length < count && dropped.length) errors.push(new Error(`이미 다룬 내용과 겹쳐 ${count - plans.length}개를 만들지 않았습니다: ${dropped.map((p) => p.title).join(', ')}`))
    return { plans, errors }
  }

  #known(ids, catalog) {
    return [...new Set(ids)].map((id) => catalog.find((t) => t.pId === id)).filter(Boolean)
      .map(({ pId, title, artistName, description, coverImageUrl }) => ({ pId, title, artistName, description: description || '', coverImageUrl }))
  }

  #assetList() {
    return this.drive?.configured ? this.drive.list().then((l) => l.filter((a) => (a.kind ?? 'image') === 'image')) : Promise.resolve([])
  }

  #knownAssets(ids, list) {
    return [...new Set(ids)].map((id) => list.find((a) => a.id === id.replace(/^drive:/, ''))).filter(Boolean)
      .map(({ id, path: p, description }) => ({ id, path: p, description }))
  }

  async #images({ tracks, photos = [], assets = [] }) {
    const covers = await Promise.all(tracks.map(async (t) => [`cover:${t.pId}`, await this.tracks.cover(t)]))
    const drive = await Promise.all(assets.map(async (a) => [`drive:${a.id}`, await this.drive.file(a.id)]))
    return Object.fromEntries([...covers, ...drive, ...photos.map((f, i) => [`photo:${i + 1}`, path.join(this.dir, f)])])
  }

  // 최근 2개와 같은 배경색은 빼고 고르게 한다.
  async #draw(content, recent) {
    const names = this.spec.backgrounds?.length ? this.spec.backgrounds : Object.keys(this.spec.colors)
    const all = names.map((n) => this.spec.colors[n])
    const fresh = all.filter((c) => !recent.slice(0, 2).includes(c))
    const backgrounds = fresh.length ? fresh : all
    const images = await this.#images(content)
    const drawn = await this.ai.designSlides({ spec: this.spec, content, images, backgrounds })
    return this.#finish({ ...content, slides: content.slides.map((s, i) => ({ ...s, ...drawn[i] })) }, images, undefined, backgrounds)
  }

  // 그린 결과를 코드로 재고 Claude가 눈으로 본 뒤, 고칠 곳이 있으면 고쳐서 다시 그린다.
  async #finish(content, images, changed = content.slides.map(() => true), backgrounds) {
    const slides = [...content.slides]
    const results = []
    let todo = slides.map((_, i) => i).filter((i) => changed[i])
    for (let round = 0; todo.length; round++) {
      const rendered = await this.render(todo.map((i) => slides[i]), images)
      todo.forEach((i, n) => (results[i] = rendered[n]))
      if (round === FIXES) break
      const fixes = await this.ai.checkSlides({ spec: this.spec, backgrounds, slides: todo.map((i) => ({ slide: i + 1, ...slides[i], issues: results[i].issues, jpeg: results[i].jpeg })) })
      const valid = fixes.filter((f) => todo.includes(f.slide - 1))
      for (const { slide, ...f } of valid) slides[slide - 1] = { ...slides[slide - 1], ...f }
      todo = [...new Set(valid.map((f) => f.slide - 1))]
    }
    const saved = await Promise.all(slides.map(async (s, i) => {
      if (!results[i]) return s
      const file = `${randomUUID()}.jpg`
      await fs.writeFile(path.join(this.dir, file), results[i].jpeg)
      return { ...s, file, issues: results[i].issues }
    }))
    return { ...content, slides: saved }
  }

  async interpret({ content, references, ...rest }) {
    return this.ai.reviseSlides({
      ...rest, content, spec: this.spec, attachmentCount: references.length, catalog: await this.tracks.list(), assets: await this.#assetList(),
      images: await Promise.all(content.slides.map((s) => fs.readFile(path.join(this.dir, s.file)))),
    })
  }

  async apply(content, result, references) {
    const extra = this.#known(result.track_ids, await this.tracks.list())
    const tracks = [...content.tracks, ...extra.filter((t) => !content.tracks.some((o) => o.pId === t.pId))]
    const old = content.assets || []
    const added = this.#knownAssets(result.asset_ids || [], result.asset_ids?.length ? await this.#assetList() : [])
    const assets = [...old, ...added.filter((a) => !old.some((o) => o.id === a.id))]
    const slides = result.slides.map(({ source_slide, html, background, ink, ...copy }) => {
      const base = content.slides[source_slide - 1]
      if (!base && !html) throw new Error('새 슬라이드의 디자인이 비어 있습니다')
      return html ? { ...base, ...copy, html, background, ink } : { ...base, ...copy }
    })
    const next = this.check({ ...content, tracks, assets, caption: result.caption, hashtags: result.hashtags, slides })
    const photos = await Promise.all(references.map(async (data) => {
      const file = `${randomUUID()}.jpg`
      await fs.writeFile(path.join(this.dir, file), data)
      return file
    }))
    next.photos = [...(content.photos || []), ...photos]
    return this.#finish(next, await this.#images(next), result.slides.map((s) => !!s.html))
  }

  notes({ slides }) {
    const left = slides.flatMap((s, i) => (s.issues || []).map((t) => `${i + 1}번: ${t}`))
    return left.length ? `화면에서 확인해 주세요\n${left.join('\n')}` : ''
  }

  assets(content) {
    return content.slides.map((s, i) => ({ file: s.file, name: `${i + 1}.jpg`, alt: s.alt }))
  }

  payload(content, urls) {
    return { caption: finalCaption(content), images: urls.map((url, i) => ({ url, alt: content.slides[i].alt })) }
  }
}
