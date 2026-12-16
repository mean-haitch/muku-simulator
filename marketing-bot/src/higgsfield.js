import fs from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import sharp from 'sharp'

// 힉스필드(api.higgsfield.ai)로 이미지와 영상을 생성한다. 크레딧이 들어서 팀이 부탁에 "힉스필드"를 적었을 때만 쓴다.
// 문서: https://docs.higgsfield.ai/docs/llms.txt

const API = 'https://api.higgsfield.ai'
export const TRIGGER = /힉스\s*필드|higgs\s*field/i
export const IMAGE_MODEL = 'recraft/v4.1/text-to-image'
export const VIDEO_MODEL = 'kling-video/v3.0/std'
export const IMAGE_RATIOS = ['1:1', '4:5', '3:4', '2:3', '9:16', '16:9', '3:2', '4:3']
const VIDEO_RATIOS = ['16:9', '9:16', '1:1']
const TERMINAL = new Set(['completed', 'failed', 'nsfw', 'canceled'])
const MAX_BYTES = 400e6

const rgb = (hex) => {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex.trim())
  return m && { rgb: m.slice(1).map((h) => parseInt(h, 16)) }
}

// Kling 텍스트→영상은 16:9, 9:16, 1:1만 받는다. 가로세로 방향이 같은 쪽으로 맞춘다.
export function videoRatio(ratio) {
  if (VIDEO_RATIOS.includes(ratio)) return ratio
  const [w, h] = ratio.split(':').map(Number)
  return w > h ? '16:9' : w < h ? '9:16' : '1:1'
}

export class Higgsfield {
  constructor({ keyId, secret, dir, store, today, dailyLimit = 10, fetch = globalThis.fetch, sleep, timeout = 20 * 60_000 }) {
    Object.assign(this, { keyId, secret, dir, store, today, dailyLimit, fetch, timeout })
    this.sleep = sleep || ((ms) => new Promise((r) => setTimeout(r, ms)))
  }

  get configured() {
    return !!(this.keyId && this.secret)
  }

  async #call(url, { method = 'POST', body, idempotency } = {}) {
    const res = await this.fetch(url.startsWith('http') ? url : `${API}${url}`, {
      method,
      headers: {
        authorization: `Key ${this.keyId}:${this.secret}`,
        ...(body && { 'content-type': 'application/json' }),
        ...(idempotency && { 'idempotency-key': idempotency }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    })
    const text = await res.text()
    if (!res.ok) throw new Error(`힉스필드 요청이 실패했습니다 (${res.status}): ${text.slice(0, 300)}`)
    return text ? JSON.parse(text) : {}
  }

  // 하루에 생성할 수 있는 횟수를 넘지 않게 먼저 한 칸 잡아 둔다.
  #reserve() {
    const key = `higgsfield:${this.today()}`
    const used = this.store.get(key) ?? 0
    if (used >= this.dailyLimit) throw new Error(`오늘 힉스필드 생성 한도(${this.dailyLimit}번)를 다 썼습니다. HF_DAILY_LIMIT로 늘릴 수 있습니다`)
    this.store.set(key, used + 1)
  }

  // 로컬 파일을 힉스필드 저장소에 올리고 공개 주소를 받는다. 형식이 제각각이라 JPEG로 바꿔서 올린다.
  async upload(file) {
    const data = await sharp(file).rotate().resize(2048, 2048, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#000000' }).jpeg({ quality: 90 }).toBuffer()
    const up = await this.#call('/files/generate-upload-url', { body: { content_type: 'image/jpeg' } })
    const res = await this.fetch(up.upload_url, { method: 'PUT', headers: up.upload_headers || { 'content-type': 'image/jpeg' }, body: data, signal: AbortSignal.timeout(120_000) })
    if (!res.ok) throw new Error(`힉스필드에 사진을 올리지 못했습니다 (${res.status})`)
    return up.public_url
  }

  // job: { kind: 'image' | 'video', prompt, aspect_ratio, duration, colors, source(로컬 이미지 파일, 영상만) }
  async generate(job) {
    let endpoint
    let body
    if (job.kind === 'image') {
      endpoint = IMAGE_MODEL
      const colors = (job.colors || []).map(rgb).filter(Boolean)
      body = { prompt: job.prompt, resolution: '1k', aspect_ratio: IMAGE_RATIOS.includes(job.aspect_ratio) ? job.aspect_ratio : '1:1', output_format: 'png', ...(colors.length && { colors }) }
    } else {
      const image = job.source && await this.upload(job.source)
      endpoint = `${VIDEO_MODEL}/${image ? 'image' : 'text'}-to-video`
      body = {
        prompt: job.prompt, duration: Math.min(15, Math.max(3, Math.round(job.duration || 5))), sound: 'off',
        ...(image ? { image_url: image } : { aspect_ratio: videoRatio(job.aspect_ratio || '9:16') }),
      }
    }
    this.#reserve()
    const req = await this.#call(`/${endpoint}`, { body, idempotency: randomUUID() })
    const result = await this.#wait(req)
    const url = job.kind === 'image' ? result.images?.[0]?.url : result.video?.url
    if (!url) throw new Error('힉스필드가 결과 파일 주소를 주지 않았습니다')
    return this.#download(url, job.kind === 'image' ? '.png' : '.mp4')
  }

  // 문서 권장대로 2초에서 시작해 10초까지 늘려 가며 상태를 확인한다.
  async #wait(req) {
    const until = Date.now() + this.timeout
    let delay = 2000
    let status = req
    while (!TERMINAL.has(status.status)) {
      if (Date.now() > until) throw new Error(`힉스필드 생성이 ${Math.round(this.timeout / 60_000)}분 안에 끝나지 않았습니다 (요청 ${req.request_id})`)
      await this.sleep(delay + Math.random() * 500)
      delay = Math.min(delay * 1.5, 10_000)
      status = await this.#call(req.status_url || `/requests/${req.request_id}/status`, { method: 'GET' })
    }
    if (status.status === 'nsfw') throw new Error('힉스필드 검열에 걸려 생성하지 못했습니다. 부탁 문구나 사진을 바꿔 주세요')
    if (status.status !== 'completed') throw new Error(`힉스필드 생성이 실패했습니다 (${status.status})${status.error ? `: ${JSON.stringify(status.error).slice(0, 300)}` : ''}`)
    return status
  }

  // 결과물은 7일 뒤 지워지니 바로 내려받아 둔다.
  async #download(url, ext) {
    await fs.mkdir(this.dir, { recursive: true })
    const file = path.join(this.dir, `hf-${randomUUID()}${path.extname(new URL(url).pathname) || ext}`)
    const res = await this.fetch(url, { signal: AbortSignal.timeout(600_000) })
    if (!res.ok) throw new Error(`힉스필드 결과물을 내려받지 못했습니다 (${res.status})`)
    if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error('힉스필드 결과물이 너무 큽니다')
    await pipeline(Readable.fromWeb(res.body), createWriteStream(`${file}.part`))
    await fs.rename(`${file}.part`, file)
    return file
  }
}
