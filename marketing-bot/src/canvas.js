import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import puppeteer from 'puppeteer-core'
import sharp from 'sharp'
import { ROOT } from './config.js'

export const WIDTH = 1080
export const HEIGHT = 1350
const LOGO = { x: 72, y: HEIGHT - 68 - 38, width: 184, height: 38 }
const squash = (s) => s.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()

let browserPath
async function findBrowser() {
  if (process.env.HYPERFRAMES_BROWSER_PATH) return process.env.HYPERFRAMES_BROWSER_PATH
  const { stdout } = await promisify(execFile)(process.execPath, [path.join(ROOT, 'node_modules/hyperframes/bin/hyperframes.mjs'), 'browser', 'path'], { env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: '1', DO_NOT_TRACK: '1' } })
  const found = stdout.split('\n').map((l) => l.trim()).find((l) => path.isAbsolute(l) && existsSync(l))
  if (!found) throw new Error('이미지를 그릴 브라우저가 없습니다. npx hyperframes browser ensure 를 실행해 주세요')
  return found
}

const FONTS = [['Pretendard-Medium', 500], ['Pretendard-Bold', 700]]
let head
const fontFaces = () => (head ??= FONTS.map(([n, w]) => `@font-face{font-family:Pretendard;font-weight:${w};src:url(data:font/otf;base64,${readFileSync(path.join(ROOT, `assets/fonts/${n}.otf`)).toString('base64')})}`).join(''))
const styles = (W = WIDTH, H = HEIGHT) => `${fontFaces()}
*{margin:0;padding:0;box-sizing:border-box}html,body{width:${W}px;height:${H}px;overflow:hidden}
body{position:relative;font-family:Pretendard,sans-serif;font-weight:500;letter-spacing:-.015em;line-height:1.4;word-break:keep-all}svg{display:block}`
const logo = (ink) => readFileSync(path.join(ROOT, 'templates/track-reel/logo.svg'), 'utf8').replaceAll('"white"', `"${ink}"`).replace('width="116" height="24"', `width="${LOGO.width}" height="${LOGO.height}"`)

// 페이지 안에서 실행된다. 글자가 잘리거나 겹치거나 너무 작은 곳을 찾는다.
function inspect({ W, H, LOGO, minFont }) {
  const issues = []
  const lines = []
  const walker = document.createTreeWalker(document.getElementById('canvas'), NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.trim()
    if (!text || ['STYLE', 'SCRIPT', 'TITLE', 'DESC'].includes(node.parentElement.tagName.toUpperCase())) continue
    const size = parseFloat(getComputedStyle(node.parentElement).fontSize) * (node.parentElement.getScreenCTM?.()?.a ?? 1)
    if (size < minFont) issues.push(`"${text.slice(0, 20)}" 글자가 ${Math.round(size)}px로 너무 작다`)
    const range = document.createRange()
    range.selectNodeContents(node)
    for (const r of range.getClientRects()) {
      if (r.width < 2) continue
      const trim = r.height * 0.18 // 글자 위아래의 빈 공간은 빼고 잰다
      lines.push({ text: text.slice(0, 20), l: r.left, r: r.right, t: r.top + trim, b: r.bottom - trim })
    }
  }
  for (const a of lines) {
    const m = Math.min(40, W * 0.03)
    if (a.l < m || a.r > W - m || a.t < m * 0.75 || a.b > H - m * 0.75) issues.push(`"${a.text}" 글자가 화면 밖으로 나가거나 가장자리에 너무 붙었다 (왼쪽 ${Math.round(a.l)}, 오른쪽 ${Math.round(a.r)}, 위 ${Math.round(a.t)}, 아래 ${Math.round(a.b)})`)
    if (LOGO && a.l < LOGO.x + LOGO.width + 16 && a.r > LOGO.x - 16 && a.t < LOGO.y + LOGO.height + 8 && a.b > LOGO.y - 16) issues.push(`"${a.text}" 글자가 왼쪽 아래 로고 자리와 겹친다`)
  }
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const [a, b] = [lines[i], lines[j]]
      if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 4 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 4) issues.push(`"${a.text}"와 "${b.text}" 글자가 겹친다`)
    }
  }
  for (const img of document.images) if (!img.naturalWidth) issues.push('불러오지 못한 이미지가 있다')
  return { issues: [...new Set(issues)].slice(0, 12), text: document.getElementById('canvas').textContent }
}

// Claude가 쓴 HTML을 그린다. 스크립트를 끄고, 우리가 넣은 글꼴과 커버 말고는 아무것도 불러오지 못하게 한다.
// images: { 'cover:곡ID', 'photo:번호' 또는 'drive:파일ID': 파일 경로 }
// free: 인스타 틀 없이 그린다. 크기는 장마다(width, height), 로고와 제목 검사 없음, background가 transparent면 투명 PNG.
export async function renderSlides(slides, images, { free = false } = {}) {
  browserPath ??= await findBrowser()
  const used = [...new Set(slides.flatMap((s) => s.html.match(/(?:cover|photo|drive|sm|file|brand|hf):[\w-]+/g) || []))].filter((k) => images[k])
  const data = Object.fromEntries(await Promise.all(used.map(async (k) => [
    k, `data:image/jpeg;base64,${(await sharp(await fs.readFile(images[k])).rotate().resize(1200, 1200, { fit: 'inside', withoutEnlargement: true }).flatten().jpeg({ quality: 92 }).toBuffer()).toString('base64')}`,
  ])))
  const browser = await puppeteer.launch({ executablePath: browserPath, args: process.getuid?.() === 0 ? ['--no-sandbox'] : [] }) // 컨테이너의 root에서는 샌드박스를 쓸 수 없다
  try {
    return await Promise.all(slides.map(async (s) => {
      const tab = await browser.newPage()
      await tab.setJavaScriptEnabled(false)
      await tab.setRequestInterception(true)
      tab.on('request', (r) => (/^(data:|about:)/.test(r.url()) ? r.continue() : r.abort()))
      const W = s.width ?? WIDTH
      const H = s.height ?? HEIGHT
      const clear = s.background === 'transparent'
      await tab.setViewport({ width: W, height: H })
      const body = s.html.replace(/(?:cover|photo|drive|sm|file|brand|hf):[\w-]+/g, (k) => data[k] ?? 'data:,')
      await tab.setContent(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>${styles(W, H)}</style></head><body style="background:${s.background};color:${s.ink ?? '#000000'}"><div id="canvas">${body}</div>${free ? '' : `<div style="position:absolute;left:${LOGO.x}px;top:${LOGO.y}px">${logo(s.ink)}</div>`}</body></html>`)
      await tab.evaluate(() => document.fonts.ready.then(() => true))
      const { issues, text } = await tab.evaluate(inspect, { W, H, LOGO: free ? null : LOGO, minFont: free ? Math.round(Math.min(W, H) * 0.02) : 28 })
      if (!free && !squash(text).includes(squash(s.headline))) issues.push(`제목 "${s.headline}"이 화면에 그대로 들어 있지 않다`)
      const png = await tab.screenshot({ type: 'png', omitBackground: clear })
      const jpeg = await sharp(png).flatten({ background: '#ffffff' }).toColourspace('srgb').jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer()
      return { issues, jpeg, ...(clear && { png: await sharp(png).toColourspace('srgb').png().toBuffer() }) }
    }))
  } finally {
    await browser.close()
  }
}
