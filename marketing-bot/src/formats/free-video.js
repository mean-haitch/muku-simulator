import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { frames, run } from '../audio.js'
import { ROOT, VIDEO_BITRATE } from '../config.js'
import { KEY, PREVIEW_BYTES, duration } from '../materials.js'

// 미리보기는 힉스필드 생성물, 팀이 지정한 드라이브 폴더 파일, 나머지 순으로 보여 준다.
const first = (i) => (i.key.startsWith('hf:') ? 0 : i.picked ? 1 : 2)
const HYPERFRAMES = path.join(ROOT, 'node_modules/hyperframes/bin/hyperframes.mjs')
const GSAP = path.join(ROOT, 'templates/track-reel/gsap.min.js')
const FIXES = 1
const ENV = { HYPERFRAMES_NO_TELEMETRY: '1', DO_NOT_TRACK: '1', HYPERFRAMES_NO_UPDATE_CHECK: '1' }

// Claude가 쓴 마크업과 GSAP 코드를 HyperFrames 프로젝트로 감싸 mp4로 만든다.
export async function renderClip(clip, { files, fonts, outDir }) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'muku-free-'))
  try {
    const assets = path.join(dir, 'assets')
    await fs.mkdir(assets)
    const names = {}
    await Promise.all([
      fs.copyFile(GSAP, path.join(assets, 'gsap.min.js')),
      ...fonts.faces.map((f) => fs.copyFile(f.file, path.join(assets, path.basename(f.file)))),
      ...Object.entries(files).map(([key, file], i) => {
        names[key] = `assets/m${i}${path.extname(file)}`
        return fs.symlink(file, path.join(dir, names[key]))
      }),
    ])
    const body = clip.html.replace(KEY, (k) => names[k] ?? k)
    const faces = fonts.faces.map((f) => `@font-face{font-family:"${f.family}";font-weight:${f.weight};src:url(assets/${path.basename(f.file)})}`).join('\n')
    await fs.writeFile(path.join(dir, 'index.html'), `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=${clip.width}, height=${clip.height}">
<script src="assets/gsap.min.js"></script>
<style>${faces}
html,body{margin:0;background:${clip.background}}
#root{position:relative;width:${clip.width}px;height:${clip.height}px;overflow:hidden;font-family:"Pretendard",sans-serif;color:#fff;word-break:keep-all}
#root *{box-sizing:border-box}
</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-width="${clip.width}" data-height="${clip.height}" data-duration="${clip.duration}">
<div id="hf-bg" style="position:absolute;inset:0;background:${clip.background}"></div>
${body}
</div>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
${clip.script}
window.__timelines["main"] = tl;
</script>
</body></html>`)
    const issues = []
    const lint = await run(process.execPath, [HYPERFRAMES, 'lint', '--json', '.'], { label: '영상 검사', cwd: dir, env: ENV }).catch((err) => ({ stdout: err.detail || '' }))
    try {
      const found = JSON.parse(lint.stdout.slice(lint.stdout.indexOf('{')))
      for (const f of found.findings || []) if (f.severity === 'error') issues.push(`${f.code}: ${f.message}`.slice(0, 300))
    } catch { /* 검사 결과를 못 읽으면 렌더링 결과로 판단한다 */ }
    const made = path.join(dir, 'out.mp4')
    try {
      await run(process.execPath, [HYPERFRAMES, 'render', '--fps', '30', '--quality', 'high', '--video-bitrate', VIDEO_BITRATE, '--output', made], { label: '영상 렌더링', cwd: dir, timeout: 900_000, env: ENV })
    } catch (err) {
      return { file: null, issues: [...issues, `렌더링 실패: ${err.detail || err.message}`.slice(0, 1500)] }
    }
    const length = await duration(made)
    if (Math.abs(length - clip.duration) > 0.5) issues.push(`영상 길이가 ${length.toFixed(1)}초로 나왔다 (${clip.duration}초여야 한다)`)
    const file = `${randomUUID()}.mp4`
    await fs.copyFile(made, path.join(outDir, file))
    return { file, issues }
  } finally {
    if (process.env.KEEP_REEL_DIR) console.log('작업 폴더', dir)
    else await fs.rm(dir, { recursive: true, force: true })
  }
}

const sceneTimes = (d) => [0.08, 0.3, 0.55, 0.8, 0.97].map((p) => +(d * p).toFixed(2))

// 인스타 릴스 틀이 아닌 영상(슈퍼매치 홍보, 올려 준 음원·영상으로 만드는 것 등)을 부탁받은 대로 만든다. 게시하지 않는다.
export class FreeVideo {
  constructor({ spec, ai, dir, fonts, materials, drive, render = renderClip, snapshot = frames }) {
    Object.assign(this, { spec, ai, dir, fonts, materials, drive, render, snapshot })
  }

  #assets() {
    return this.drive?.configured ? this.drive.list().catch(() => []) : Promise.resolve([])
  }

  check(content) {
    const { length } = content.videos
    if (length < 1 || length > this.spec.maxVideos) throw new Error(`영상은 1~${this.spec.maxVideos}개여야 합니다 (현재 ${length}개)`)
    return content
  }

  async #gather(request, attachments) {
    if (!this.materials) return { materials: { facts: '', items: [], previews: [] }, errors: [] }
    const { facts, items, errors } = await this.materials.gather({ request, attachments, spec: this.spec })
    await this.materials.measure(items)
    const previews = []
    for (const item of items.filter((i) => ['image', 'video'].includes(i.kind) && !i.noPreview && !(i.kind === 'video' && i.bytes > PREVIEW_BYTES)).sort((a, b) => first(a) - first(b)).slice(0, 10)) {
      previews.push({ key: item.key, images: await this.materials.preview(item).catch(() => []) })
    }
    return { materials: { facts, items, previews: previews.filter((p) => p.images.length) }, errors }
  }

  async create({ topic, request, attachments = [] }) {
    const ask = [topic, request].filter(Boolean).join('\n') || '짧은 영상 하나 만들어줘'
    const { materials, errors } = await this.#gather(ask, attachments)
    const made = await this.ai.freeVideo({ spec: this.spec, request: ask, materials, assets: await this.#assets() })
    const content = this.check({
      format: this.spec.id, request: ask, title: made.title, angle: made.angle, note: made.note || '', sources: [], caption: '', hashtags: [], tracks: [],
      materials: { facts: materials.facts, items: materials.items }, videos: made.videos,
    })
    return { contents: [await this.#finish(content)], errors }
  }

  async #finish(content, changed = content.videos.map(() => true)) {
    const videos = [...content.videos]
    const results = []
    let todo = videos.map((_, i) => i).filter((i) => changed[i])
    for (let round = 0; todo.length; round++) {
      for (const i of todo) {
        const files = this.materials ? await this.materials.files(videos[i].html, content.materials.items) : {}
        results[i] = await this.render(videos[i], { files, fonts: this.fonts, outDir: this.dir })
      }
      if (round === FIXES) break
      const looked = await Promise.all(todo.map(async (i) => {
        const times = sceneTimes(videos[i].duration)
        const shots = results[i].file ? await this.snapshot(path.join(this.dir, results[i].file), times) : []
        return { video: i + 1, ...videos[i], issues: results[i].issues, times, frames: shots }
      }))
      const fixes = await this.ai.checkFreeVideo({ spec: this.spec, request: content.request, videos: looked, materials: content.materials })
      const valid = fixes.filter((f) => todo.includes(f.video - 1))
      for (const { video, ...f } of valid) videos[video - 1] = f
      todo = [...new Set(valid.map((f) => f.video - 1))]
    }
    const broken = videos.findIndex((_, i) => results[i] && !results[i].file)
    if (broken >= 0) throw new Error(`영상 ${broken + 1}을 만들지 못했습니다. ${results[broken].issues.at(-1)}`)
    return { ...content, videos: videos.map((v, i) => (results[i] ? { ...v, file: results[i].file, issues: results[i].issues } : v)) }
  }

  async interpret({ content, ...rest }) {
    delete rest.references
    const shots = await Promise.all(content.videos.map((v) => this.snapshot(path.join(this.dir, v.file), sceneTimes(v.duration).slice(1, 4))))
    const { materials, previews } = this.materials ? await this.materials.more(content.materials, rest.request) : { materials: content.materials, previews: [] }
    const result = await this.ai.reviseFreeVideo({ ...rest, content, spec: this.spec, frames: shots, materials: { ...materials, previews }, assets: await this.#assets() })
    return { ...result, materials }
  }

  async apply(content, result) {
    const videos = result.videos.map(({ source_video, html, script, ...v }) => {
      const base = content.videos[source_video - 1]
      if (!base && !html) throw new Error('새 영상의 내용이 비어 있습니다')
      return html ? { ...v, html, script } : { ...base, alt: v.alt || base.alt }
    })
    const next = this.check({ ...content, materials: result.materials ?? content.materials, title: result.title || content.title, note: result.note ?? content.note, videos })
    return this.#finish(next, result.videos.map((v) => !!v.html))
  }

  notes({ videos }) {
    const left = videos.flatMap((v, i) => (v.issues || []).map((t) => `${i + 1}번: ${t}`))
    return left.length ? `확인해 주세요\n${left.join('\n')}` : ''
  }

  assets(content) {
    return content.videos.map((v) => ({ file: v.file, name: `${v.name || 'video'}-${v.width}x${v.height}.mp4`, alt: v.alt }))
  }

  payload() {
    throw new Error('자유 영상은 인스타에 바로 게시하지 않습니다')
  }
}
