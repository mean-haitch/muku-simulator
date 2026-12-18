import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { openSync } from 'fontkit'
import sharp from 'sharp'
import { checkVideo, cutClip, run } from './audio.js'
import { ROOT, VIDEO_BITRATE } from './config.js'

const TEMPLATE = path.join(ROOT, 'templates/track-reel')
const HYPERFRAMES = path.join(ROOT, 'node_modules/hyperframes/bin/hyperframes.mjs')
const MIN_REVEAL = 4 // 첫 화면 문장을 읽을 시간
const html = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// ── 글자 크기 ─────────────────────────────────────────────
// General Sans는 재배포할 수 없어 저장소에 없다. 없으면 Pretendard로 만든다.
export function fontSet(dirs) {
  const find = (name) => dirs.map((d) => path.join(d, name)).find(existsSync)
  const latin = [['Regular', 400], ['Medium', 500], ['Semibold', 600]].map(([n, weight]) => ({ family: 'General Sans', weight, file: find(`GeneralSans-${n}.otf`) }))
  const korean = [['Medium', '400 500'], ['Bold', '600 700']].map(([n, weight]) => ({ family: 'Pretendard', weight, file: find(`Pretendard-${n}.otf`) }))
  const hasLatin = latin.every((f) => f.file)
  const bold = [hasLatin && latin[2].file, korean[1].file].filter(Boolean).map((f) => openSync(f))
  return {
    hasLatin,
    faces: [...(hasLatin ? latin : []), ...korean],
    width(text, size, tracking = -0.03) {
      let sum = 0
      for (const ch of text) {
        const font = bold.find((f) => f.hasGlyphForCodePoint(ch.codePointAt(0))) || bold.at(-1)
        sum += font.glyphForCodePoint(ch.codePointAt(0)).advanceWidth / font.unitsPerEm + tracking
      }
      return sum * size
    },
  }
}

// 한 줄에 맞추고, 너무 작아지면 두 줄로 고르게 나눈다.
export function fitLine(text, fonts, { size = 100, width = 940, min = 66 } = {}) {
  const one = Math.min(size, (size * width) / fonts.width(text, size))
  const parts = text.split(' ')
  if (one >= min || parts.length < 2) return { rows: [text], size: Math.floor(one) }
  const splits = parts.slice(1).map((_, i) => [parts.slice(0, i + 1).join(' '), parts.slice(i + 1).join(' ')])
  const widest = (rows) => Math.max(...rows.map((r) => fonts.width(r, size)))
  const rows = splits.reduce((a, b) => (widest(b) < widest(a) ? b : a))
  return { rows, size: Math.floor(Math.min(size * 0.84, (size * width) / widest(rows))) }
}

export function wrap(text, fonts, { size, width, tracking }) {
  const parts = text.split(/\s+/)
  const greedy = (limit) => parts.reduce((rows, w) => {
    const joined = rows.length ? `${rows.at(-1)} ${w}` : w
    if (rows.length && fonts.width(joined, size, tracking) <= limit) rows[rows.length - 1] = joined
    else rows.push(w)
    return rows
  }, [])
  const count = greedy(width).length
  let limit = width
  while (limit > 200 && greedy(limit - 20).length === count) limit -= 20 // 줄 수는 그대로 두고 길이를 고르게
  return greedy(limit)
}

// ── 시간표 ────────────────────────────────────────────────
// clipFrom: 가사 시간을 손봐도 음원 구간은 움직이지 않게, 원래 첫 줄 시간을 따로 받는다.
export function timeline({ lines, reveal, clipStart, clipFrom, seconds, spec }) {
  if (!lines.length) {
    const length = Math.min((spec.clipMin + spec.clipMax) / 2, seconds)
    const start = Math.max(0, Math.min(clipStart, seconds - length))
    return { start: +start.toFixed(2), duration: +length.toFixed(2), reveal: 4.4, end: +(length - spec.ctaSeconds).toFixed(2), lines: [] }
  }
  const start = Math.max(0, (clipFrom ?? lines[0].start) - 0.2)
  const timed = lines.map((l) => ({ ...l, t: +(l.start - start).toFixed(2) }))
  const last = timed.at(-1)
  const end = last.t + Math.max(1.4, Math.min(2.6, last.end - last.start + 0.2))
  const duration = end + spec.ctaSeconds
  const turn = timed[reveal]?.t >= MIN_REVEAL ? timed[reveal].t : timed.find((l) => l.t >= MIN_REVEAL)?.t ?? 4.4
  if (duration < spec.clipMin || duration > spec.clipMax) {
    throw new Error(`영상이 ${duration.toFixed(1)}초가 됩니다. ${spec.clipMin}~${spec.clipMax}초가 되도록 가사 구간을 ${duration < spec.clipMin ? '늘려' : '줄여'} 주세요`)
  }
  if (start + duration > seconds) throw new Error('고른 구간 뒤에 남은 음원이 부족합니다. 더 앞 구간을 골라 주세요')
  if (turn > end - 1.5) throw new Error('커버가 줄어드는 시점이 너무 늦습니다. 더 앞의 가사를 reveal_line으로 골라 주세요')
  return { start: +start.toFixed(2), duration: +duration.toFixed(2), reveal: turn, end: +end.toFixed(2), lines: timed }
}

// ── 색 ────────────────────────────────────────────────────
const toHsl = (r, g, b) => {
  const [R, G, B] = [r / 255, g / 255, b / 255]
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min, l = (max + min) / 2
  const h = !d ? 0 : max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4
  return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]
}
const toRgb = (h, s, l) => [0, 8, 4].map((n) => {
  const k = (n + h / 30) % 12
  return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
})
const luminance = (rgb) => rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
// 글자 뒤 배경이 밝을수록 어두운 막을 짙게 깐다.
const veilFor = (ink, dark, behind, atLeast, target = 4.5) => {
  for (let a = atLeast; a < 0.95; a += 0.05) {
    if (contrast(ink, behind.map((v, i) => v * (1 - a) + dark[i] * a)) >= target) return +a.toFixed(2)
  }
  return 0.95
}

const TOO_BUSY = 42 // 샘플 Echo Dust는 34, 글씨가 묻힌 Dancing with the Radio는 50이었다

export async function palette(cover, tone = 'auto') {
  const { data } = await sharp(cover).resize(40, 40, { fit: 'cover' }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })
  const pixels = Array.from({ length: 1600 }, (_, i) => [...data.subarray(i * 3, i * 3 + 3)])
  const hue = (list) => {
    let x = 0, y = 0, sat = 0
    for (const p of list) {
      const [h, s, l] = toHsl(...p)
      const w = s * (1 - Math.abs(2 * l - 1))
      x += Math.cos((h * Math.PI) / 180) * w; y += Math.sin((h * Math.PI) / 180) * w; sat += w
    }
    return [((Math.atan2(y, x) * 180) / Math.PI + 360) % 360, sat / list.length]
  }
  const byLight = [...pixels].sort((a, b) => luminance(a) - luminance(b))
  const [darkHue, darkSat] = hue(byLight.slice(0, 800))
  const [inkHue, inkSat] = hue(byLight.slice(-320))
  // 글씨와 배경이 같은 색 계열이면 화면이 한 색으로 뭉친다. 글씨는 흰색에 가깝게, 배경은 덜 진하게 한다.
  const apart = Math.abs(((inkHue - darkHue + 540) % 360) - 180)
  const muted = tone === 'muted'
  const mono = !muted && apart < 60
  const ink = toRgb(inkHue, muted || mono ? 0.12 : Math.min(0.58, inkSat * 4), muted || mono ? 0.95 : 0.89)
  const dark = toRgb(darkHue, muted ? 0.08 : Math.min(mono ? 0.4 : 0.68, darkSat * 2.2), muted ? 0.07 : 0.1)
  const saturation = muted ? 0.2 : mono ? 0.6 : 1
  // 첫 화면에서 커버는 세로 전체를 채우고 가운데 1080px만 보인다.
  const region = (y0, y1) => {
    const list = pixels.filter((_, i) => { const x = i % 40, y = Math.floor(i / 40); return y >= y0 * 40 && y < y1 * 40 && x >= 9 && x < 31 })
    const bright = list.sort((a, b) => luminance(b) - luminance(a)).slice(0, Math.ceil(list.length / 3))
    return [0, 1, 2].map((c) => bright.reduce((s, p) => s + p[c], 0) / bright.length)
  }
  return { ink, dark, region, saturation, mono, busy: await busyness(cover) }
}

// 첫 화면에서 제목과 가사가 놓이는 자리의 그림이 얼마나 복잡한지(이웃한 칸의 밝기 차이 평균)
async function busyness(cover) {
  const { data } = await sharp(cover).resize(96, 96, { fit: 'cover' }).flatten().greyscale().raw().toBuffer({ resolveWithObject: true })
  let sum = 0, n = 0
  for (let y = 38; y < 72; y++) for (let x = 22; x < 73; x++, n++) sum += Math.abs(data[y * 96 + x] - data[y * 96 + x + 2]) + Math.abs(data[y * 96 + x] - data[(y + 2) * 96 + x])
  return sum / n
}

async function background(cover, out, { dark, ink, card, saturation }) {
  const blurred = await sharp(cover).resize(1080, 1920, { fit: 'cover' }).flatten().modulate({ saturation }).toColourspace('srgb').blur(70).toBuffer()
  // 아래 절반의 글자 자리에서 대비가 4.5:1이 될 때까지 어둡게 한다.
  // shade는 템플릿의 #shade가 그 높이에 까는 어두운 막의 농도다.
  const readable = async (top, height, shade) => {
    const { data } = await sharp(blurred).extract({ left: 90, top, width: 900, height }).resize(6, 6).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const brightest = Array.from({ length: 36 }, (_, i) => [...data.subarray(i * 3, i * 3 + 3)]).sort((a, b) => luminance(b) - luminance(a))[0]
    let k = 0.8
    while (k > 0.1 && contrast(ink, brightest.map((v, i) => v * k * (1 - shade) + dark[i] * shade)) < 4.8) k -= 0.05
    return k
  }
  const k = Math.min(await readable(1060, 520, 0.45), card ? await readable(230, 230, 0.15) : 1)
  await sharp(blurred).linear(k, 0).jpeg({ quality: 88 }).toFile(out)
}

// ── 렌더링 ────────────────────────────────────────────────
export async function renderReel({ analysis, lines, clipFrom, plan, spec, track, outDir, fonts }) {
  const t = timeline({ lines, reveal: plan.reveal, clipStart: plan.clip_start, clipFrom, seconds: analysis.seconds, spec })
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'muku-reel-'))
  try {
    const assets = path.join(dir, 'assets')
    await fs.mkdir(assets)
    const { ink, dark, region, saturation, busy } = await palette(analysis.cover, plan.tone)
    // 커버의 글자와 우리 문구가 겹치거나 그림이 복잡하면, 커버를 처음부터 앨범 크기로 보여 주고 글씨는 그 밖에 둔다.
    const card = plan.cover_text === 'conflict' || busy >= TOO_BUSY
    await Promise.all([
      ...['gsap.min.js', 'logo.svg'].map((f) => fs.copyFile(path.join(TEMPLATE, f), path.join(assets, f))),
      ...fonts.faces.map((f) => fs.copyFile(f.file, path.join(assets, path.basename(f.file)))),
      sharp(analysis.cover).resize(1920, 1920, { fit: 'cover' }).flatten().toColourspace('srgb').jpeg({ quality: 92 }).toFile(path.join(assets, 'cover.jpg')),
      background(analysis.cover, path.join(assets, 'bg.jpg'), { dark, ink, card, saturation }),
      cutClip(analysis.audio, path.join(assets, 'clip.wav'), { start: t.start, length: t.duration, loudness: spec.loudness }),
    ])

    const styled = t.lines.map((l) => ({ t: l.t, ...fitLine(l.text, fonts, { size: spec.lyricSize }) }))
    const name = fitLine(track.title, fonts, { size: 110 })
    const label = `<div class="n">${name.rows.map(html).join('<br>')}</div><div class="a">${html(track.artistName)}</div>`
    const titled = card || plan.cover_text !== 'none'
    // 앨범 크기로 시작하면 제목을 얹을 자리가 없으니, 커버에 제목이 없는 곡은 마지막 화면에 적는다.
    const credits = card && plan.cover_text === 'none' && lines.length ? [track.title, ...plan.credits] : plan.credits
    const hookSize = plan.hook.length > 56 ? 60 : card ? 64 : 68
    const from = Math.round(t.start * 30)
    const fill = {
      FONT_FACES: fonts.faces.map((f) => `@font-face{font-family:"${f.family}";font-weight:${f.weight};src:url(assets/${path.basename(f.file)}) format("opentype")}`).join('\n'),
      INK: `rgb(${ink.join(' ')})`, DARK: dark.join(' '),
      VEIL_MID: titled ? 0 : veilFor(ink, dark, region(0.4, 0.6), 0.1, 3.5),
      VEIL_LOW: lines.length ? veilFor(ink, dark, region(0.6, 0.76), 0.26, 3.5) : 0.3,
      HOOK_SIZE: hookSize, HOOK_TOP: card ? 240 : 280, HOOK: wrap(plan.hook, fonts, { size: hookSize, width: 800, tracking: -0.022 }).map(html).join('<br>'),
      NAME_SIZE: name.size, NAME_TOP: name.rows.length > 1 ? 1070 : 1100,
      TITLE: titled ? '' : `<div id="title">${label}</div>`,
      NAME: lines.length ? '' : `<div id="name">${label}</div>`,
      CTA: html(spec.cta), CREDITS: credits.map(html).join('<br>'), DURATION: t.duration,
      DATA: JSON.stringify({
        amp: analysis.envelope.slice(from, from + Math.ceil(t.duration * 30)), lines: styled, reveal: t.reveal, end: t.end, duration: t.duration,
        move: spec.lyricMove, lead: spec.lyricLead, cardIntro: card, introShift: card ? 105 : styled.some((l) => l.t < t.reveal && l.rows.length > 1) ? 40 : 90,
      }).replace(/</g, '\\u003c'),
    }
    const template = await fs.readFile(path.join(TEMPLATE, 'index.html'), 'utf8')
    await fs.writeFile(path.join(dir, 'index.html'), template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
      if (!(key in fill)) throw new Error(`템플릿 값이 없습니다: ${key}`)
      return String(fill[key])
    }))
    const file = `${randomUUID()}.mp4`
    const made = path.join(dir, 'out.mp4')
    await run(process.execPath, [HYPERFRAMES, 'render', '--fps', '30', '--quality', 'high', '--video-bitrate', VIDEO_BITRATE, '--output', made], {
      label: '영상 렌더링', cwd: dir, timeout: 900_000,
      env: { HYPERFRAMES_NO_TELEMETRY: '1', DO_NOT_TRACK: '1', HYPERFRAMES_NO_UPDATE_CHECK: '1' },
    })
    await checkVideo(made, t.duration)
    await fs.copyFile(made, path.join(outDir, file))
    return { file, duration: t.duration, start: t.start, reveal: t.reveal, end: t.end }
  } finally {
    if (process.env.KEEP_REEL_DIR) console.log('작업 폴더', dir)
    else await fs.rm(dir, { recursive: true, force: true })
  }
}

renderReel.timeline = timeline
