import fs from 'node:fs/promises'
import path from 'node:path'
import { alignLyrics, lyricLines } from './lyrics.js'
import { loudnessEnvelope, meanLoudness, transcribe } from './audio.js'
import { ROOT } from './config.js'

const MIN_SECONDS = 40

export class Tracks {
  constructor({ api, dir, python, model, fetchFn = fetch, transcribeFn = transcribe }) {
    Object.assign(this, { api, dir, python, model, transcribeFn })
    this.fetch = fetchFn
  }

  async list() {
    const all = []
    for (let page = 1, more = true; more && page <= 20; page++) {
      const res = await this.fetch(`${this.api}/music?limit=100&sortBy=latest&page=${page}`, { signal: AbortSignal.timeout(20_000) })
      if (!res.ok) throw new Error(`MUKU MUSIC 목록을 가져오지 못했습니다 (HTTP ${res.status})`)
      const { data, meta } = await res.json()
      all.push(...data)
      more = meta?.hasNext
    }
    return all.filter((t) => t.reviewStatus === 'approved' && t.coverImageUrl && t.audioUrl && t.audioDuration >= MIN_SECONDS * 1000)
  }

  async #download(url, file, kind) {
    const { protocol, hostname } = new URL(url)
    if (protocol !== 'https:' || hostname !== 'cdn.muku.xyz') throw new Error('MUKU CDN에 있는 파일만 사용할 수 있습니다')
    const res = await this.fetch(url, { signal: AbortSignal.timeout(120_000) })
    if (!res.ok) throw new Error(`${kind}을(를) 내려받지 못했습니다 (HTTP ${res.status})`)
    await fs.writeFile(file, Buffer.from(await res.arrayBuffer()))
  }

  folder(pId) {
    if (!/^[\w-]+$/.test(pId)) throw new Error('곡 ID가 올바르지 않습니다')
    return path.join(this.dir, pId)
  }

  // 이미지에 넣을 커버만 받는다. 릴스를 만든 적이 있으면 그때 받은 파일을 쓴다.
  async cover(track) {
    const file = path.join(this.folder(track.pId), 'cover')
    if (await fs.stat(file).catch(() => null)) return file
    await fs.mkdir(path.dirname(file), { recursive: true })
    await this.#download(track.coverImageUrl, `${file}.tmp`, '커버')
    await fs.rename(`${file}.tmp`, file)
    return file
  }

  #listen(audio, start, length, prompts) {
    return this.transcribeFn(audio, {
      python: this.python, script: path.join(ROOT, 'tools/transcribe.py'), model: this.model, cacheDir: path.join(this.dir, '.models'), start, length, prompts,
    })
  }

  async saved(pId) {
    const dir = this.folder(pId)
    const data = await fs.readFile(path.join(dir, 'analysis.json'), 'utf8').then(JSON.parse).catch(() => null)
    return data && { ...data, audio: path.join(dir, 'audio'), cover: path.join(dir, 'cover') }
  }

  // 곡 파일과 분석 결과는 저장해 두고, 수정 요청이 오면 다시 쓴다.
  async prepare(track) {
    const dir = this.folder(track.pId)
    const files = { audio: path.join(dir, 'audio'), cover: path.join(dir, 'cover') }
    const saved = path.join(dir, 'analysis.json')
    const cached = await this.saved(track.pId)
    if (cached) return cached

    await fs.mkdir(dir, { recursive: true })
    await Promise.all([this.#download(track.audioUrl, files.audio, '음원'), this.#download(track.coverImageUrl, files.cover, '커버')])
    const envelope = await loudnessEnvelope(files.audio)
    const texts = lyricLines(track.lyrics)
    const lines = texts.length
      ? alignLyrics(texts, (await this.#listen(files.audio, 0, 0))[0]).map((l) => ({ ...l, loudness: l.start === null ? null : meanLoudness(envelope, l.start, l.end) }))
      : []
    const analysis = { seconds: envelope.length / 30, envelope, lines }
    await fs.writeFile(`${saved}.tmp`, JSON.stringify(analysis))
    await fs.rename(`${saved}.tmp`, saved)
    return { ...analysis, ...files }
  }

  // 고른 구간만 두 번 더 듣고(가사 참고 없이, 가사 참고해서) 세 결과의 중간값을 쓴다.
  // 두 번 이상 비슷하게 들리지 않은 줄은 사람이 확인하도록 표시한다.
  async refine(analysis, first, last) {
    const lines = analysis.lines.slice(first, last + 1)
    const texts = lines.map((l) => l.text)
    const from = Math.max(0, lines[0].start - 1.5)
    const passes = await this.#listen(analysis.audio, from, lines.at(-1).end + 1.5 - from, ['', texts.join(', ')])
    const heard = [lines, ...passes.map((words) => alignLyrics(texts, words))]
    const picked = lines.map((l, i) => {
      const found = heard.map((h) => h[i]).filter((h) => h.start !== null)
      const good = found.filter((h) => h.confidence >= 0.6)
      const use = (good.length ? good : found).sort((a, b) => a.start - b.start)
      if (!use.length) return { text: l.text, start: null, end: null, sure: false }
      // 셋이면 가운데, 둘이면 서로 비슷할 때는 구간만 들은 쪽(더 정밀), 아니면 전체를 들은 쪽
      const mid = use.length === 2 ? (Math.abs(use[0].start - use[1].start) <= 0.3 ? use[1] : use.find((u) => u === l) || use[1]) : use[Math.floor(use.length / 2)]
      return { text: l.text, start: mid.start, end: mid.end, sure: good.filter((h) => Math.abs(h.start - mid.start) <= 0.3).length >= 2 }
    })
    // 듣지 못한 줄은 앞뒤 줄 사이에 고르게 놓는다.
    return picked.map((l, i) => {
      if (l.start !== null) return l
      const before = picked.findLastIndex((x, k) => k < i && x.start !== null)
      const after = picked.findIndex((x, k) => k > i && x.start !== null)
      const from = before < 0 ? lines[0].start - 1 : picked[before].start
      const to = after < 0 ? from + (i - before + 1) : picked[after].start
      const start = from + ((to - from) * (i - before)) / ((after < 0 ? picked.length : after) - before)
      return { ...l, start, end: start + 1 }
    }).map((l, i, all) => ({ text: l.text, start: +l.start.toFixed(2), end: +Math.max(l.end, l.start + 0.3).toFixed(2), sure: l.sure && (!i || l.start > all[i - 1].start) }))
  }
}
