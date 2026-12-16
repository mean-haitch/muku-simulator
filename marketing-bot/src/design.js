import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'yaml'
import { z } from 'zod'

// content-design/*.md를 읽는다. 앞부분 설정은 코드가, 본문은 Claude가 지침으로 쓴다.
const num = (min, max) => z.number().min(min).max(max)
const common = { id: z.string(), name: z.string(), daily: z.number().int().min(0).max(10), command: z.string().min(1), language: z.string() }

const BrandSpec = z.object({ name: z.string(), wordmark: z.string(), feeds: z.array(z.url()) })
const PersonaSpec = z.object({ name: z.string().min(1), title: z.string(), askName: z.string().min(1), acks: z.array(z.string().min(1)).min(1),
  readEmojis: z.array(z.string().regex(/^[a-z0-9_+'-]+$/)).min(1).default(['eyes']),
  cheekyRate: z.number().min(0).max(1).default(0),
  slangRate: z.number().min(0).max(1).default(0),
  slang: z.array(z.string().min(1)).default([]),
  reactionEmojis: z.array(z.union([z.string(), z.number()]).transform(String).pipe(z.string().regex(/^[a-z0-9_+'-]+$/))).default([]),
})
const GuideSpec = z.object({ name: z.string() })
const ReviewSpec = z.object({ name: z.string(), language: z.string(), compareLatest: z.number().int().min(10).max(500) })
const FORMATS = {
  image: z.object({
    ...common, kind: z.literal('image'), maxSlides: z.number().int().min(1).max(10),
    accent: z.string().regex(/^#[0-9a-f]{6}$/i), visualStyle: z.string(),
  }),
  design: z.object({
    ...common, kind: z.literal('design'), maxSlides: z.number().int().min(1).max(10),
    colors: z.record(z.string(), z.string().regex(/^#[0-9a-f]{6}$/i)).refine((c) => Object.keys(c).length >= 2, '색이 2개 이상이어야 합니다'),
    backgrounds: z.array(z.string()).default([]),
    dailyResearch: z.string().default(''),
    examples: z.array(z.string()).max(5).default([]),
  }),
  free: z.object({
    ...common, kind: z.literal('free'), maxImages: z.number().int().min(1).max(6), publish: z.literal(false).default(false),
    colors: z.record(z.string(), z.string().regex(/^#[0-9a-f]{6}$/i)),
  }),
  'free-video': z.object({
    ...common, kind: z.literal('free-video'), maxVideos: z.number().int().min(1).max(4), publish: z.literal(false).default(false),
    colors: z.record(z.string(), z.string().regex(/^#[0-9a-f]{6}$/i)),
  }),
  'track-reel': z.object({
    ...common, kind: z.literal('track-reel'), cta: z.string(), skipTracks: z.array(z.string()).default([]),
    clipMin: num(8, 60), clipMax: num(8, 60), ctaSeconds: num(2, 10),
    lyricMove: num(0.2, 2), lyricLead: num(0, 2), lyricSize: num(40, 130), loudness: num(-30, -8),
  }).refine((s) => s.clipMin < s.clipMax, { path: ['clipMin'], message: 'clipMax보다 작아야 합니다' }),
}

function read(file, schemaOf) {
  const name = path.basename(file)
  const m = fs.readFileSync(file, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/)
  if (!m) throw new Error(`${name}: 맨 위에 --- 로 감싼 설정이 없습니다`)
  let settings
  try {
    settings = parse(m[1])
  } catch (err) {
    throw new Error(`${name}: 설정을 읽을 수 없습니다 (${err.message})`)
  }
  const schema = schemaOf(settings)
  if (!schema) throw new Error(`${name}: kind는 ${Object.keys(FORMATS).join(', ')} 중 하나여야 합니다`)
  const result = schema.safeParse(settings)
  if (!result.success) throw new Error(`${name}: ${result.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join(', ')}`)
  return { ...result.data, guide: m[2].trim() }
}

export function loadDesign(dir) {
  const brand = read(path.join(dir, 'brand.md'), () => BrandSpec)
  const persona = read(path.join(dir, 'persona.md'), () => PersonaSpec)
  const review = read(path.join(dir, 'review.md'), () => ReviewSpec)
  // 슈퍼매치 소재로 만들 때만 덧붙이는 디자인 지침. 없어도 된다.
  const supermatch = path.join(dir, 'supermatch.md')
  brand.supermatch = fs.existsSync(supermatch) ? read(supermatch, () => GuideSpec).guide : ''
  const formats = fs.readdirSync(dir).filter((f) => f.endsWith('.md') && !['README.md', 'brand.md', 'persona.md', 'review.md', 'supermatch.md'].includes(f)).sort().map((f) => {
    const spec = read(path.join(dir, f), (s) => FORMATS[s?.kind])
    if (`${spec.id}.md` !== f) throw new Error(`${f}: id는 파일 이름과 같아야 합니다 (현재 ${spec.id})`)
    if (spec.backgrounds) {
      const unknown = spec.backgrounds.find((n) => !spec.colors[n])
      if (unknown) throw new Error(`${f}: backgrounds의 "${unknown}"가 colors에 없습니다`)
    }
    if (spec.examples) spec.examples = spec.examples.map((e) => path.join(dir, e))
    const lost = spec.examples?.find((e) => !fs.existsSync(e))
    if (lost) throw new Error(`${f}: 예시 이미지가 없습니다 (${lost})`)
    return spec
  })
  for (const key of ['command']) {
    const seen = formats.map((f) => f[key])
    const dup = seen.find((v, i) => seen.indexOf(v) !== i)
    if (dup) throw new Error(`content-design: ${key} "${dup}"를 두 문서가 함께 쓰고 있습니다`)
  }
  return { brand, persona, review, formats }
}
