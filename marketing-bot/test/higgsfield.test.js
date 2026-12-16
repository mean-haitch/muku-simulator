import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { Higgsfield, TRIGGER, videoRatio } from '../src/higgsfield.js'
import { Materials } from '../src/materials.js'

const memory = () => {
  const m = new Map()
  return { get: (k) => m.get(k), set: (k, v) => m.set(k, v) }
}

// 힉스필드 API 흉내: 업로드 주소 → PUT → 생성 요청 → 상태 두 번(queued, completed) → 결과 내려받기
const fakeApi = (calls) => async (url, init = {}) => {
  calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body })
  const json = (b) => new Response(JSON.stringify(b), { status: 200 })
  if (url.endsWith('/files/generate-upload-url')) return json({ upload_url: 'https://store.x/put', public_url: 'https://cdn.x/in.jpg', upload_headers: { 'Content-Type': 'image/jpeg' } })
  if (url === 'https://store.x/put') return new Response('', { status: 200 })
  if (url.startsWith('https://cdn.x/out')) return new Response(Buffer.from('media'), { status: 200 })
  if (url.includes('/status')) {
    const n = calls.filter((c) => c.url === url).length
    const id = url.split('/').at(-2)
    if (n < 2) return json({ status: 'in_progress', request_id: id })
    return json(id === 'img' ? { status: 'completed', images: [{ url: 'https://cdn.x/out.png' }] } : { status: 'completed', video: { url: 'https://cdn.x/out.mp4' } })
  }
  const id = url.includes('recraft') ? 'img' : 'vid'
  return json({ status: 'queued', request_id: id, status_url: `https://api.higgsfield.ai/requests/${id}/status` })
}

test('힉스필드: 부탁에 이름이 있을 때만 생성한다', async () => {
  assert.ok(TRIGGER.test('힉스필드로 배경 만들어줘'))
  assert.ok(TRIGGER.test('Higgsfield 써서 영상'))
  assert.ok(!TRIGGER.test('크리스마스 트리 아이콘'))
  assert.equal(videoRatio('4:5'), '9:16')
  assert.equal(videoRatio('3:2'), '16:9')

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hf-'))
  let planned = 0
  const materials = new Materials({ dir, higgsfield: { configured: true, generate: () => assert.fail('생성하면 안 된다') }, plan: async () => (planned++, { jobs: [] }) })
  const { items } = await materials.gather({ request: '크리스마스 트리 아이콘', spec: {} })
  assert.equal(planned, 0)
  assert.ok(!items.some((i) => i.key.startsWith('hf:')))

  const off = new Materials({ dir, higgsfield: new Higgsfield({}), plan: async () => ({ jobs: [] }) })
  await assert.rejects(off.gather({ request: '힉스필드로 그려줘' }), /HF_API_KEY_ID/)
})

test('힉스필드: 이미지와 사진→영상을 만들어 hf 소재로 넣고 하루 한도를 지킨다', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hf-'))
  const photo = path.join(dir, 'photo.png')
  await sharp({ create: { width: 40, height: 50, channels: 3, background: '#6000F0' } }).png().toFile(photo)
  const calls = []
  const store = memory()
  const hf = new Higgsfield({ keyId: 'kid', secret: 'sec', dir, store, today: () => '2026-12-15', dailyLimit: 2, fetch: fakeApi(calls), sleep: async () => {} })
  const jobs = [
    { kind: 'image', prompt: 'violet stage, no text', aspect_ratio: '4:5', from: '', duration: 5, colors: ['#6000F0', 'bad'] },
    { kind: 'video', prompt: 'slow push in', aspect_ratio: '9:16', from: 'file:1', duration: 20, colors: [] },
  ]
  const materials = new Materials({ dir, higgsfield: hf, plan: async () => ({ jobs }), probe: async () => 5 })
  const { items } = await materials.gather({ request: '힉스필드로 배경 이미지랑 이 사진 움직이는 영상', attachments: [{ name: 'p.png', mimetype: 'image/png', file: photo }], spec: {} })

  const made = items.filter((i) => i.key.startsWith('hf:'))
  assert.deepEqual(made.map((i) => [i.key, i.kind]), [['hf:1', 'image'], ['hf:2', 'video']])
  for (const i of made) assert.equal(await fs.readFile(i.file, 'utf8'), 'media')
  assert.match(made[1].desc, /file:1를 움직인 것/)

  const submit = (part) => calls.find((c) => c.method === 'POST' && c.url.includes(part))
  const image = submit('recraft/v4.1/text-to-image')
  assert.equal(image.headers.authorization, 'Key kid:sec')
  assert.ok(image.headers['idempotency-key'])
  assert.deepEqual(image.body, { prompt: 'violet stage, no text', resolution: '1k', aspect_ratio: '4:5', output_format: 'png', colors: [{ rgb: [96, 0, 240] }] })
  const video = submit('kling-video/v3.0/std/image-to-video')
  assert.deepEqual(video.body, { prompt: 'slow push in', duration: 15, sound: 'off', image_url: 'https://cdn.x/in.jpg' })
  // 저장소에 올리는 PUT에는 힉스필드 키를 보내지 않는다
  assert.ok(!calls.find((c) => c.url === 'https://store.x/put').headers.authorization)
  assert.equal(store.get('higgsfield:2026-12-15'), 2)

  await assert.rejects(hf.generate(jobs[0]), /한도\(2번\)/)
})

test('힉스필드 키: 나눠 넣어도, "키ID:시크릿" 한 줄로 넣어도 읽는다', async () => {
  const { hfKeys } = await import('../src/config.js')
  assert.deepEqual(hfKeys({ HF_API_KEY_ID: 'a', HF_API_KEY_SECRET: 'b' }), { hfKeyId: 'a', hfSecret: 'b' })
  assert.deepEqual(hfKeys({ HF_API_KEY_SECRET: 'a:b' }), { hfKeyId: 'a', hfSecret: 'b' })
  assert.deepEqual(hfKeys({ HF_CREDENTIALS: 'a:b' }), { hfKeyId: 'a', hfSecret: 'b' })
  assert.deepEqual(hfKeys({}), { hfKeyId: '', hfSecret: '' })
})
