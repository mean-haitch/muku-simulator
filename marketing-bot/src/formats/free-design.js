import fs from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import sharp from 'sharp'
import { renderSlides } from '../canvas.js'

// 미리보기는 힉스필드 생성물, 팀이 지정한 드라이브 폴더 파일, 나머지 순으로 보여 준다.
const first = (i) => (i.key.startsWith('hf:') ? 0 : i.picked ? 1 : 2)
const FIXES = 2

// 인스타 게시물이 아닌 그림(아이콘, 로고 시안, 배너 등)을 부탁받은 대로 그린다. 게시하지 않고 스레드에 파일로만 올린다.
export class FreeDesign {
  constructor({ spec, ai, dir, drive, materials, render = renderSlides }) {
    Object.assign(this, { spec, ai, dir, drive, materials, render })
  }

  check(content) {
    const { length } = content.slides
    if (length < 1 || length > this.spec.maxImages) throw new Error(`이미지는 1~${this.spec.maxImages}장이어야 합니다 (현재 ${length}장)`)
    return content
  }

  #assets() {
    return this.drive?.configured ? this.drive.list().then((l) => l.filter((a) => (a.kind ?? 'image') === 'image'), () => []) : Promise.resolve([])
  }

  async #images(slides, content) {
    const own = this.materials && content.materials ? await this.materials.files(slides.map((s) => s.html).join('\n'), content.materials.items) : {}
    const ids = [...new Set(slides.flatMap((s) => s.html.match(/drive:[\w-]+/g) || []))]
    const known = new Set((await this.#assets()).map((a) => `drive:${a.id}`))
    return { ...own, ...Object.fromEntries(await Promise.all(ids.filter((k) => known.has(k)).map(async (k) => [k, await this.drive.file(k.slice(6))]))) }
  }

  // 슈퍼매치 자료와 첨부 파일을 모은다. 이미지 소재는 Claude가 미리 볼 수 있게 한다.
  async #gather(request, attachments) {
    if (!this.materials) return { materials: null, errors: [] }
    const { facts, items, errors } = await this.materials.gather({ request, attachments, spec: this.spec })
    const previews = []
    for (const item of items.filter((i) => i.kind === 'image' && !i.noPreview).sort((a, b) => first(a) - first(b)).slice(0, 10)) {
      previews.push({ key: item.key, images: await this.materials.preview(item).catch(() => []) })
    }
    return { materials: { facts, items, previews: previews.filter((p) => p.images.length) }, errors }
  }

  async create({ topic, request, attachments = [] }) {
    const ask = [topic, request].filter(Boolean).join('\n') || '아무거나 하나 그려줘'
    const { materials, errors } = await this.#gather(ask, attachments)
    const drawn = await this.ai.freeDesign({ spec: this.spec, request: ask, assets: await this.#assets(), materials })
    const content = this.check({
      format: this.spec.id, request: ask, note: drawn.note || '', materials: materials && { facts: materials.facts, items: materials.items }, title: drawn.title, angle: drawn.angle, sources: [], caption: '', hashtags: [], tracks: [],
      slides: drawn.images.map((s) => ({ headline: '', subtext: '', ink: '#000000', ...s })),
    })
    return { contents: [await this.#finish(content)], errors }
  }

  async #finish(content, changed = content.slides.map(() => true)) {
    const slides = [...content.slides]
    const images = await this.#images(slides, content)
    const results = []
    let todo = slides.map((_, i) => i).filter((i) => changed[i])
    for (let round = 0; todo.length; round++) {
      const rendered = await this.render(todo.map((i) => slides[i]), images, { free: true })
      todo.forEach((i, n) => (results[i] = rendered[n]))
      if (round === FIXES) break
      const fixes = await this.ai.checkFree({ spec: this.spec, images: todo.map((i) => ({ image: i + 1, request: content.request, ...slides[i], issues: results[i].issues, jpeg: results[i].jpeg })) })
      const valid = fixes.filter((f) => todo.includes(f.image - 1))
      for (const { image, ...f } of valid) slides[image - 1] = { ...slides[image - 1], ...f }
      todo = [...new Set(valid.map((f) => f.image - 1))]
    }
    const saved = await Promise.all(slides.map(async (s, i) => {
      if (!results[i]) return s
      const png = !!results[i].png
      const file = `${randomUUID()}.${png ? 'png' : 'jpg'}`
      await fs.writeFile(path.join(this.dir, file), png ? results[i].png : results[i].jpeg)
      return { ...s, file, issues: results[i].issues }
    }))
    return { ...content, slides: saved }
  }

  async interpret({ content, ...rest }) {
    delete rest.references // 첨부 사진은 아직 쓰지 않는다
    const { materials, previews } = this.materials ? await this.materials.more(content.materials, rest.request) : { materials: content.materials, previews: [] }
    const result = await this.ai.reviseFree({
      ...rest, content, spec: this.spec, assets: await this.#assets(), materials: materials && { ...materials, previews },
      images: await Promise.all(content.slides.map((s) => sharp(path.join(this.dir, s.file)).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer())),
    })
    return { ...result, materials }
  }

  async apply(content, result) {
    const slides = result.images.map(({ source_image, html, ...s }) => {
      const base = content.slides[source_image - 1]
      if (!base && !html) throw new Error('새 이미지의 디자인이 비어 있습니다')
      return html ? { ...base, headline: '', subtext: '', ink: '#000000', ...s, html } : { ...base, alt: s.alt || base.alt }
    })
    const next = this.check({ ...content, materials: result.materials ?? content.materials, title: result.title || content.title, note: result.note ?? content.note, slides })
    return this.#finish(next, result.images.map((s) => !!s.html))
  }

  notes({ slides }) {
    const left = slides.flatMap((s, i) => (s.issues || []).map((t) => `${i + 1}번: ${t}`))
    return left.length ? `화면에서 확인해 주세요\n${left.join('\n')}` : ''
  }

  assets(content) {
    return content.slides.map((s, i) => ({ file: s.file, name: `${i + 1}${path.extname(s.file)}`, alt: s.alt }))
  }

  payload() {
    throw new Error('자유 디자인은 인스타에 게시하지 않습니다')
  }
}
