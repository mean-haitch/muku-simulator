import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import { promisify } from 'node:util'

const exec = promisify(execFile)
// 하위 프로세스에는 토큰이 들어 있는 환경 변수를 넘기지 않는다.
const safeEnv = (extra = {}) => ({
  ...Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'LANG', 'HF_HOME', 'HYPERFRAMES_BROWSER_PATH', 'HYPERFRAMES_CHROME_SANDBOX']
    .flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : []))),
  ...extra,
})

export async function run(cmd, args, { label, timeout = 120_000, env, ...options } = {}) {
  try {
    return await exec(cmd, args, { timeout, maxBuffer: 64 * 1024 * 1024, env: safeEnv(env), ...options })
  } catch (err) {
    if (err.code === 'ENOENT') throw new Error(`${label || cmd}에 필요한 프로그램이 없습니다: ${cmd}`)
    console.error(`${label || cmd} 오류 출력`, String(err.stderr || err.stdout || err.message).slice(-2000))
    throw Object.assign(new Error(`${label || cmd}에 실패했습니다${err.killed ? ' (시간 초과)' : ''}`), { detail: String(err.stderr || err.stdout || '').slice(-1500) })
  }
}

const FPS = 30
const RATE = 24000

// 초당 30번의 음량(0~1). 먼지 효과와 구간 선택에 쓴다.
export async function loudnessEnvelope(file) {
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'],
    { label: '음원 읽기', encoding: 'buffer' })
  const size = RATE / FPS
  const out = []
  for (let i = 0; i + size * 2 <= stdout.length; i += size * 2) {
    let sum = 0
    for (let k = 0; k < size; k++) sum += stdout.readInt16LE(i + k * 2) ** 2
    out.push(Math.sqrt(sum / size) / 32768)
  }
  const top = [...out].sort((a, b) => a - b)[Math.floor(out.length * 0.98)] || 1
  return out.map((v) => +Math.min(1, v / top).toFixed(3))
}

export const meanLoudness = (envelope, from, to) => {
  const part = envelope.slice(Math.max(0, Math.round(from * FPS)), Math.max(1, Math.round(to * FPS)))
  return part.length ? +(part.reduce((a, b) => a + b, 0) / part.length).toFixed(2) : 0
}

export async function duration(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { label: '파일 확인' })
  return Number(stdout)
}

export async function cutClip(source, out, { start, length, loudness }) {
  const trim = ['-ss', String(start), '-t', String(length), '-i', source]
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostats', ...trim, '-af', 'ebur128', '-f', 'null', '-'], { label: '음량 측정' })
  const measured = Number(stderr.match(/I:\s+(-?[\d.]+) LUFS(?![\s\S]*I:\s+-?[\d.]+ LUFS)/)?.[1])
  const gain = Number.isFinite(measured) && measured > -60 ? Math.max(-20, Math.min(12, loudness - measured)) : 0
  await run('ffmpeg', ['-v', 'error', '-y', ...trim,
    '-af', `volume=${gain.toFixed(2)}dB,alimiter=limit=0.84:level=false,afade=t=in:d=0.15,afade=t=out:st=${(length - 1.2).toFixed(2)}:d=1.2`,
    '-ar', '48000', '-ac', '2', out], { label: '음원 자르기' })
}

export async function transcribe(file, { python, script, model, cacheDir, start = 0, length = 0, prompts = [''] }) {
  const { stdout } = await run(python, ['-I', script, file, model, cacheDir, String(start), String(length), JSON.stringify(prompts)], { label: '가사 음성 인식', timeout: 900_000 })
  return JSON.parse(stdout)
}

export async function frames(video, times) {
  return Promise.all(times.map(async (t) => (await run('ffmpeg',
    ['-v', 'error', '-ss', String(t), '-i', video, '-frames:v', '1', '-vf', 'scale=540:-1', '-c:v', 'mjpeg', '-q:v', '4', '-f', 'image2pipe', '-'],
    { label: '장면 추출', encoding: 'buffer' })).stdout))
}

// 인스타 릴스 규격을 게시 전에 확인한다.
export async function checkVideo(file, expected) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,codec_type,width,height,sample_rate:format=duration,size', '-of', 'json', file], { label: '영상 확인' })
  const info = JSON.parse(stdout)
  const video = info.streams.find((s) => s.codec_type === 'video')
  const audio = info.streams.find((s) => s.codec_type === 'audio')
  const ok = video?.codec_name === 'h264' && video.width === 1080 && video.height === 1920 && audio?.codec_name === 'aac'
    && Math.abs(info.format.duration - expected) < 0.3 && (await fs.stat(file)).size < 300e6
  if (!ok) throw new Error('만들어진 영상이 릴스 규격과 다릅니다')
}
