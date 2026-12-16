import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { SuperMatch } from '../src/supermatch.js'
import { Materials } from '../src/materials.js'
import { FreeVideo } from '../src/formats/free-video.js'

const list = [
  { pId: 'old1234567890', title: 'Stay By My Side', artistName: 'SANGYEON', status: 'ended', round1StartsAt: '2026-10-30T00:00:00Z' },
  { pId: 'new1234567890', title: 'Half Away', artistName: 'Kim Woojin', status: 'scheduled', round1StartsAt: '2026-12-24T00:00:00Z' },
]
const detail = (pId) => ({
  ...list.find((m) => m.pId === pId), description: '소개', guideline: '가이드', lyrics: '가사', participantCount: 9, likeCount: 1, round2Size: 20,
  thumbnailAsset: { url: 'https://cdn.x/thumb.png' }, heroMobileBgAsset: { originalUrl: 'https://cdn.x/hero.mp4' },
  femaleArAsset: { originalUrl: 'https://cdn.x/ar.wav', duration: 198000, clipStartTime: 97000, clipEndTime: 133000 },
})
const fakeFetch = (seen = []) => async (url) => {
  seen.push(url)
  const id = url.match(/super-matches\/([\w]+)\?/)?.[1]
  const body = url.includes('page=1') ? { data: list } : detail(id)
  return { ok: true, json: async () => body }
}

test('슈퍼매치: 링크, 제목, "슈퍼매치"라는 말로 찾고, 아무 말도 없으면 찾지 않는다', async () => {
  const sm = new SuperMatch({ fetch: fakeFetch() })
  assert.equal((await sm.find('https://muku.xyz/super-matches/old1234567890 참고해서')).title, 'Stay By My Side')
  assert.equal((await sm.find('half away 릴스 만들어줘')).title, 'Half Away')
  assert.equal((await sm.find('이번 슈퍼매치 홍보 이미지')).title, 'Half Away')
  assert.equal(await sm.find('크리스마스 트리 아이콘'), null)
  const m = await sm.find('Half Away')
  assert.match(await sm.facts(m), /muku\.xyz\/super-matches\/new1234567890[\s\S]*Stay By My Side/)
  const keys = sm.materials(m).map((i) => i.key)
  assert.deepEqual(keys, ['sm:thumb', 'sm:hero-mobile', 'sm:ar-female'])
  assert.match(sm.materials(m)[2].desc, /하이라이트 97~133초/)
})

test('자유 영상: 슈퍼매치 소재와 첨부 파일을 모아 만들고, 쓴 소재만 렌더러에 넘기며, 고칠 점을 한 번 반영한다', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fv-'))
  const mp3 = path.join(dir, 'song.mp3')
  await fs.writeFile(mp3, 'x')
  const materials = new Materials({ supermatch: new SuperMatch({ fetch: fakeFetch() }), dir, probe: async () => 30 })
  materials.resolve = async (i) => i.file || path.join(dir, i.key.replace(':', '-'))
  materials.preview = async () => []
  const clip = (html) => ({ name: 'ig', width: 1080, height: 1920, duration: 15, background: '#000000', html, script: '', alt: '릴스' })
  const log = { renders: [] }
  const ai = {
    freeVideo: async (a) => (log.asked = a, { title: 'Half Away 릴스', angle: '만들었어요', note: 'caption', videos: [clip('<video src="sm:hero-mobile"></video><audio src="file:1"></audio>')] }),
    checkFreeVideo: async (a) => (log.checked = a, [{ video: 1, ...clip('<video src="sm:hero-mobile"></video>') }]),
  }
  const render = async (v, { files }) => (log.renders.push(files), { file: `${log.renders.length}.mp4`, issues: [] })
  const video = new FreeVideo({ spec: { id: 'free-video', maxVideos: 3 }, ai, dir, fonts: { faces: [] }, materials, render, snapshot: async () => [Buffer.from('f')] })
  const { contents } = await video.create({ topic: 'Half Away 릴스', request: '슈퍼매치 15초 세로 릴스', attachments: [{ name: 'song.mp3', mimetype: 'audio/mpeg', file: mp3 }] })
  assert.match(log.asked.materials.facts, /Half Away/)
  assert.ok(log.asked.materials.items.some((i) => i.key === 'file:1' && i.kind === 'audio' && /길이 30초/.test(i.desc)))
  assert.deepEqual(Object.keys(log.renders[0]).sort(), ['file:1', 'sm:hero-mobile'])
  assert.deepEqual(Object.keys(log.renders[1]), ['sm:hero-mobile'])
  assert.equal(log.checked.videos[0].frames.length, 1)
  assert.equal(contents[0].videos[0].file, '2.mp4')
  assert.equal(contents[0].note, 'caption')
  assert.deepEqual(video.assets(contents[0]).map((a) => a.name), ['ig-1080x1920.mp4'])
})

test('디자인 시스템: 슈퍼매치 소재일 때만 supermatch.md를 붙이고, 공식 로고 파일을 소재로 준다', async () => {
  const { loadDesign } = await import('../src/design.js')
  const { AI } = await import('../src/ai.js')
  const { brand, persona, formats } = loadDesign(path.join(import.meta.dirname, '../content-design'))
  assert.match(brand.supermatch, /고정 시리즈/)
  assert.ok(!formats.some((f) => f.id === 'supermatch'))
  const post = formats.find((f) => f.id === 'image-post')
  assert.deepEqual(post.backgrounds, ['검정', '진보라', '바이올렛'])

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ds-'))
  const materials = new Materials({ supermatch: new SuperMatch({ fetch: fakeFetch() }), dir })
  const plain = await materials.gather({ request: '크리스마스 트리 아이콘' })
  const logos = plain.items.filter((i) => i.key.startsWith('brand:logo'))
  assert.equal(logos.length, 2)
  for (const l of logos) await fs.access(l.file)
  const sm = await materials.gather({ request: '슈퍼매치 포스터' })

  const seen = []
  const parse = async (a) => (seen.push(JSON.stringify(a.messages)), { parsed_output: { title: 't', angle: 'a', note: '', images: [] }, content: [], stop_reason: 'end_turn' })
  const ai = new AI({ brand, persona, model: 'm', client: { beta: { messages: { parse } } } })
  const spec = formats.find((f) => f.id === 'free-design')
  await ai.freeDesign({ spec, request: '아이콘', assets: [], materials: plain }).catch(() => {})
  await ai.freeDesign({ spec, request: '포스터', assets: [], materials: sm }).catch(() => {})
  assert.doesNotMatch(seen[0], /supermatch_design/)
  assert.match(seen[1], /supermatch_design/)
})
