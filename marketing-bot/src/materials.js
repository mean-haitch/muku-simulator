import fs from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import sharp from 'sharp'
import { frames, run } from './audio.js'
import { TRIGGER } from './higgsfield.js'
import { MAX_FILE_BYTES } from './drive.js'

const MAX_BYTES = 400e6
export const PREVIEW_BYTES = 700e6 // 이보다 큰 영상은 미리 내려받아 보지 않는다
export const KEY = /(?:sm|file|brand|hf|drive):[\w-]+/g
const LOGO = path.join(path.dirname(new URL(import.meta.url).pathname), '../assets/brand')

export function kindOf(mimetype = '', name = '') {
  if (mimetype.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(name)) return 'image'
  if (mimetype.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(name)) return 'video'
  if (mimetype.startsWith('audio/') || /\.(mp3|wav|m4a|aac|flac|ogg)$/i.test(name)) return 'audio'
  return 'other'
}

// 자유 디자인과 자유 영상에 쓸 소재를 모은다. 슈퍼매치 공식 소재와 팀이 Slack에 올린 파일.
// 소재는 { key, kind, desc, url 또는 file }로 기록해 두고, 쓸 때 내려받아 data/materials에 보관한다.
export class Materials {
  constructor({ supermatch, dir, drive, higgsfield, plan, fetch = globalThis.fetch, probe = duration }) {
    Object.assign(this, { supermatch, dir, drive, higgsfield, plan, fetch, probe })
  }

  async gather({ request = '', attachments = [], spec }) {
    const facts = []
    const items = []
    const errors = []
    if (this.supermatch) {
      try {
        const m = await this.supermatch.find(request)
        if (m) {
          facts.push(await this.supermatch.facts(m))
          items.push(...this.supermatch.materials(m))
        }
      } catch (err) {
        errors.push(err)
      }
    }
    // 공식 MUKU 로고(심볼 + 워드마크). 그리지 말고 이 파일을 쓴다.
    for (const ink of ['white', 'black']) items.push({ key: `brand:logo-${ink}`, kind: 'image', file: path.join(LOGO, `muku-logo-${ink}.svg`), noPreview: true, desc: `MUKU 공식 로고(심볼 + MUKU 워드마크), ${ink === 'white' ? '흰색. 어두운 바탕용' : '검정. 밝은 바탕용'}, 가로:세로 116:24 SVG` })
    try {
      items.push(...await this.folders(request))
    } catch (err) {
      errors.push(err)
    }
    attachments.forEach((a, i) => items.push({ key: `file:${i + 1}`, kind: kindOf(a.mimetype, a.name), file: a.file, desc: `팀이 Slack에 올린 파일 "${a.name}"` }))
    // 힉스필드는 크레딧이 드니 부탁에 "힉스필드"가 있을 때만 쓴다. 부탁했는데 못 만들면 대신 그리지 않고 멈춘다.
    if (TRIGGER.test(request)) items.push(...await this.generate({ request, spec, facts: facts.join('\n\n'), items }))
    await this.measure(items.filter((i) => i.file))
    return { facts: facts.join('\n\n'), items, errors }
  }

  // 부탁에 이름이 나온 드라이브 폴더의 파일. 팀이 쓰라고 지정한 소재다.
  async folders(request) {
    if (!this.drive?.configured) return []
    const items = []
    for (const folder of await this.drive.mentioned(request)) {
      for (const f of (await this.drive.folderFiles(folder)).filter((x) => x.bytes <= MAX_FILE_BYTES)) {
        const size = [f.width && `${f.width}×${f.height}`, f.seconds && `길이 ${f.seconds}초`].filter(Boolean).join(', ')
        items.push({ key: `drive:${f.id}`, kind: f.kind, drive: f.id, picked: true, bytes: f.bytes, desc: `팀이 지정한 드라이브 폴더 "${folder.path}"의 파일 "${f.path}"${size ? `, ${size}` : ''}` })
      }
    }
    return items
  }

  // 수정 댓글에 폴더 이름이 새로 나오면 그 파일을 소재에 더하고 미리보기를 만든다.
  async more(materials, request) {
    const have = new Set((materials?.items || []).map((i) => i.key))
    const added = (await this.folders(request)).filter((i) => !have.has(i.key))
    if (!added.length) return { materials, previews: [] }
    await this.measure(added)
    const previews = []
    for (const item of added.filter((i) => ['image', 'video'].includes(i.kind) && !(i.kind === 'video' && i.bytes > PREVIEW_BYTES)).slice(0, 10)) {
      previews.push({ key: item.key, images: await this.preview(item).catch(() => []) })
    }
    return { materials: { facts: materials?.facts || '', items: [...(materials?.items || []), ...added] }, previews: previews.filter((p) => p.images.length) }
  }

  async generate({ request, spec, facts, items }) {
    if (!this.higgsfield?.configured) throw new Error('힉스필드 키가 없어 생성하지 못했습니다. .env에 HF_API_KEY_ID와 HF_API_KEY_SECRET을 넣어 주세요')
    const { jobs } = await this.plan({ spec, request, materials: { facts, items: items.filter((i) => !i.noPreview), previews: [] } })
    if (!jobs.length) return []
    return Promise.all(jobs.map(async (job, n) => {
      const from = job.kind === 'video' && job.from ? items.find((i) => i.key === job.from && i.kind === 'image') : null
      const file = await this.higgsfield.generate({ ...job, source: from && await this.resolve(from) })
      const what = job.kind === 'image' ? '이미지' : `영상(${from ? `${from.key}를 움직인 것, ` : ''}소리 없음)`
      return { key: `hf:${n + 1}`, kind: job.kind, file, desc: `힉스필드로 생성한 ${what}. 프롬프트: ${job.prompt}` }
    }))
  }

  // 영상과 소리의 길이를 설명에 적는다. 내려받아야 알 수 있어서 영상을 만들 때만 부른다.
  async measure(items) {
    for (const item of items) {
      if (!['video', 'audio'].includes(item.kind) || /길이 \d/.test(item.desc)) continue
      const s = await this.resolve(item).then(this.probe).catch(() => 0)
      if (s) item.desc += `, 길이 ${Math.round(s)}초`
    }
    return items
  }

  async resolve(item) {
    if (item.file) return item.file
    const file = item.drive ? await this.drive.file(item.drive) : await this.#download(item)
    if (item.kind !== 'video') return file
    // 큰 원본 영상은 렌더링이 느리니 긴 변 1920px H.264로 한 번 줄여 둔다.
    const proxy = `${file.replace(/\.\w+$/, '')}-1920.mp4`
    if (!(await exists(proxy))) {
      await run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', "scale='if(gt(iw,ih),min(1920,iw),-2)':'if(gt(iw,ih),-2,min(1920,ih))'", '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', `${proxy}.mp4`], { label: '소재 영상 변환', timeout: 900_000 })
      await fs.rename(`${proxy}.mp4`, proxy)
    }
    return proxy
  }

  async #download(item) {
    await fs.mkdir(this.dir, { recursive: true })
    const id = createHash('sha1').update(item.url).digest('hex').slice(0, 16)
    const file = path.join(this.dir, `${id}${path.extname(new URL(item.url).pathname) || ''}`)
    if (!(await exists(file))) {
      const res = await this.fetch(item.url, { signal: AbortSignal.timeout(600_000) })
      if (!res.ok) throw new Error(`소재를 내려받지 못했습니다 (${res.status}): ${item.desc}`)
      if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error(`소재가 너무 큽니다: ${item.desc}`)
      const part = `${file}.part`
      await pipeline(Readable.fromWeb(res.body), createWriteStream(part))
      await fs.rename(part, file)
    }
    return file
  }

  // Claude가 볼 수 있는 미리보기 JPEG. 영상은 장면 3개, 소리는 없음.
  async preview(item) {
    if (item.kind === 'image') return [await sharp(await this.resolve(item)).rotate().resize(640, 640, { fit: 'inside' }).flatten({ background: '#ffffff' }).jpeg({ quality: 80 }).toBuffer()]
    if (item.kind !== 'video') return []
    const file = await this.resolve(item)
    const s = await this.probe(file).catch(() => 6)
    return frames(file, [0.15, 0.5, 0.85].map((p) => +(s * p).toFixed(2)))
  }

  // HTML에 쓴 소재 키 → 로컬 파일
  async files(html, items) {
    const used = new Set(html.match(KEY) || [])
    const found = items.filter((i) => used.has(i.key))
    // 드라이브 에셋 목록에서 고른 파일은 소재 목록에 없어도 쓴다.
    for (const key of used) {
      if (!key.startsWith('drive:') || found.some((i) => i.key === key) || !this.drive?.configured) continue
      const f = await this.drive.info(key.slice(6))
      if (f) found.push({ key, kind: f.kind || 'image', drive: f.id })
    }
    return Object.fromEntries(await Promise.all(found.map(async (i) => [i.key, await this.resolve(i)])))
  }
}

async function exists(file) {
  return fs.access(file).then(() => true, () => false)
}

export async function duration(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { label: '길이 확인' })
  return Number(stdout.trim()) || 0
}
