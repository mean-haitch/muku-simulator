import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { GoogleGenAI } from '@google/genai'
import satori from 'satori'
import sharp from 'sharp'
import { ROOT } from './config.js'

export const WIDTH = 1080
export const HEIGHT = 1350 // 4:5, 인스타 피드가 허용하는 가장 긴 세로 비율

const h = (type, style, children) => ({ type, props: { style: { display: 'flex', ...style }, children } })
// 어절 단위로만 줄을 바꾼다. satori는 문장부호 앞에서도 줄을 끊어 마침표만 다음 줄로 보내곤 한다.
const words = (text, style) => h('div', { flexWrap: 'wrap', columnGap: '0.26em', ...style },
  text.split(/\s+/).map((w) => h('div', { maxWidth: '100%' }, w)))
const noEmoji = (s) => s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').trim()

let fonts
const loadFonts = async () => (fonts ??= await Promise.all([['Medium', 500], ['Bold', 700]].map(async ([name, weight]) => ({
  name: 'Pretendard', weight, style: 'normal', data: await fs.readFile(path.join(ROOT, `assets/fonts/Pretendard-${name}.otf`)),
}))))

export async function composeSlide(background, { headline, subtext }, { brand, spec, index, total }) {
  const title = noEmoji(headline)
  const size = title.length <= 14 ? 104 : title.length <= 26 ? 84 : title.length <= 44 ? 66 : 52
  const svg = await satori(h('div', {
    width: WIDTH, height: HEIGHT, boxSizing: 'border-box', flexDirection: 'column', justifyContent: 'space-between', padding: 80,
    fontFamily: 'Pretendard', color: '#ffffff',
    backgroundImage: 'linear-gradient(to bottom, rgba(10,10,10,0.55) 0%, rgba(10,10,10,0) 25%, rgba(10,10,10,0.15) 45%, rgba(10,10,10,0.92) 100%)',
  }, [
    h('div', { justifyContent: 'space-between', fontSize: 32 }, [
      h('div', { fontWeight: 700, letterSpacing: 4 }, brand.wordmark),
      h('div', { fontWeight: 500, opacity: 0.75 }, total > 1 ? `${index + 1} / ${total}` : ''),
    ]),
    h('div', { flexDirection: 'column' }, [
      h('div', { width: 72, height: 8, borderRadius: 4, backgroundColor: spec.accent, marginBottom: 36 }, ''),
      words(title, { fontSize: size, fontWeight: 700, lineHeight: 1.22, letterSpacing: -2 }),
      ...(subtext.trim()
        ? [words(noEmoji(subtext), { marginTop: 28, fontSize: 36, fontWeight: 500, lineHeight: 1.5, opacity: 0.85 })]
        : []),
    ]),
  ]), { width: WIDTH, height: HEIGHT, fonts: await loadFonts() })

  return sharp(background)
    .resize(WIDTH, HEIGHT, { fit: 'cover' })
    .composite([{ input: Buffer.from(svg) }])
    .flatten({ background: '#0a0a0a' })
    .toColourspace('srgb')
    .jpeg({ quality: 90 })
    .toBuffer()
}

export class Images {
  constructor({ apiKey, model, brand, dir, client }) {
    this.client = client || new GoogleGenAI({ apiKey })
    this.model = model
    this.brand = brand
    this.dir = dir
  }

  async #generate(prompt, references = []) {
    const input = [
      { type: 'text', text: prompt },
      ...references.map((buf) => ({ type: 'image', mime_type: 'image/jpeg', data: buf.toString('base64') })),
    ]
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.client.interactions.create({
        model: this.model, input, response_format: { type: 'image', aspect_ratio: '4:5', image_size: '2K' },
      }).catch((err) => {
        if ((err.statusCode ?? err.status) !== 429) throw err
        throw new Error('Gemini 이미지 생성 한도에 걸렸습니다. Google AI Studio에서 결제 설정과 사용 한도를 확인해 주세요', { cause: err })
      })
      if (res.output_image?.data) return Buffer.from(res.output_image.data, 'base64')
    }
    throw new Error('이미지 모델이 이미지를 돌려주지 않았습니다')
  }

  async #save(buffer, ext) {
    const name = `${randomUUID()}.${ext}`
    await fs.writeFile(path.join(this.dir, name), buffer)
    return name
  }

  read(name) {
    return fs.readFile(path.join(this.dir, name))
  }

  #style(prompt, spec) {
    return `${prompt}\n\nBrand visual style: ${spec.visualStyle}\nBackground image for a vertical 4:5 social post. Keep the lower half calm and dark so white text can be placed over it. No text, letters, logos, watermarks, or recognizable real people.`
  }

  async #asJpeg(buffer) {
    return sharp(buffer).rotate().resize(1536, 1536, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer()
  }

  async newBackground(prompt, spec, references = []) {
    return this.#save(await this.#generate(this.#style(prompt, spec), await Promise.all(references.map((r) => this.#asJpeg(r)))), 'png')
  }

  async editBackground(name, instruction, references = []) {
    const sources = await Promise.all([await this.read(name), ...references].map((r) => this.#asJpeg(r)))
    return this.#save(await this.#generate(
      `Edit the first image: ${instruction}\nKeep everything else in the first image unchanged.${references.length ? ' Use the other images as references.' : ''} Do not add text, letters, or logos.`, sources,
    ), 'png')
  }

  async render(slide, index, total, spec) {
    const jpeg = await composeSlide(await this.read(slide.background), slide, { brand: this.brand, spec, index, total })
    return { ...slide, file: await this.#save(jpeg, 'jpg') }
  }

  async buildNew(content, spec) {
    const slides = await Promise.all(content.slides.map(async (s, i) =>
      this.render({ ...s, background: await this.newBackground(s.image_prompt, spec) }, i, content.slides.length, spec)))
    return { ...content, slides }
  }

  async buildRevision(content, revision, references, spec) {
    const slides = await Promise.all(revision.slides.map(async (r, i) => {
      const base = content.slides[r.source_slide - 1]
      const slide = { headline: r.headline, subtext: r.subtext, alt: r.alt, image_prompt: base?.image_prompt ?? r.image_instruction, background: base?.background }
      if (!base || r.image_action === 'regenerate') {
        slide.image_prompt = r.image_instruction || r.alt
        slide.background = await this.newBackground(slide.image_prompt, spec, references)
      } else if (r.image_action === 'edit') {
        slide.background = await this.editBackground(base.background, r.image_instruction, references)
      }
      return this.render(slide, i, revision.slides.length, spec)
    }))
    return { ...content, caption: revision.caption, hashtags: revision.hashtags, slides }
  }
}
