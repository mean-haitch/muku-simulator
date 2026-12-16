import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Drive, assetList } from '../src/drive.js'
import { Materials } from '../src/materials.js'

const FOLDER = 'application/vnd.google-apps.folder'
// root1 / MUKU_업로드모음 / KWJ, root1 / Supermatch_08 / 녹음현장 촬영, 그리고 에셋 폴더 밖의 폴더 하나
const folders = [
  { id: 'up', name: 'MUKU_업로드모음', parents: ['root1'] },
  { id: 'kwj', name: 'KWJ', parents: ['up'] },
  { id: 'sm8', name: 'Supermatch_08', parents: ['root1'] },
  { id: 'rec', name: '녹음현장 촬영'.normalize('NFD'), parents: ['sm8'] },
  { id: 'out', name: '녹음현장 촬영', parents: ['elsewhere'] },
  { id: 'qoo', name: 'Super match', parents: ['root1'] },
]
const children = {
  rec: [
    { id: 'v1', name: 'C0661.MP4', mimeType: 'video/mp4', modifiedTime: '2026-12-15T00:00:00Z', videoMediaMetadata: { width: 3840, height: 2160, durationMillis: 12500 } },
    { id: 'p1', name: 'still.jpg', mimeType: 'image/jpeg', modifiedTime: '2026-12-15T00:00:00Z', imageMediaMetadata: { width: 6000, height: 4000 } },
    { id: 'junk', name: '._still.jpg', mimeType: 'image/jpeg' },
  ],
  kwj: [{ id: 'k1', name: 'post.png', mimeType: 'image/png', modifiedTime: '2026-12-15T00:00:00Z' }],
  root1: [{ id: 'up', name: 'MUKU_업로드모음', mimeType: FOLDER }, { id: 'sm8', name: 'Supermatch_08', mimeType: FOLDER }],
  up: [{ id: 'kwj', name: 'KWJ', mimeType: FOLDER }],
  sm8: [{ id: 'rec', name: '녹음현장 촬영', mimeType: FOLDER }],
}

async function fakeDrive() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'drivef-'))
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  const keyFile = path.join(dir, 'key.json')
  await fs.writeFile(keyFile, JSON.stringify({ client_email: 'bot@p.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }))
  const json = (v) => new Response(JSON.stringify(v))
  const fetch = async (url) => {
    if (String(url).includes('oauth2')) return json({ access_token: 't', expires_in: 3600 })
    const u = new URL(url)
    const id = u.pathname.split('/').at(-1)
    if (id !== 'files') return new Response(`DATA-${id}`)
    const q = u.searchParams.get('q')
    if (q.startsWith('mimeType')) return json({ files: folders })
    return json({ files: children[q.match(/'(.+?)'/)[1]] || [] })
  }
  return { drive: new Drive({ keyFile, folderId: 'root1', dir, fetch }), dir }
}

test('드라이브: 목록에 영상도 넣고, 부탁에 나온 폴더를 직접 찾는다', async () => {
  const { drive } = await fakeDrive()
  const list = await drive.list()
  assert.deepEqual(list.map((f) => [f.path, f.kind]), [['MUKU_업로드모음/KWJ/post.png', 'image'], ['Supermatch_08/녹음현장 촬영/C0661.MP4', 'video'], ['Supermatch_08/녹음현장 촬영/still.jpg', 'image']])
  assert.match(assetList(list), /drive:v1 \| video \| .*C0661\.MP4 \| 3840×2160 \| 13초/)

  // 띄어쓰기·하이픈·NFD 차이는 무시하고, 에셋 폴더 밖 폴더와 위쪽 폴더는 빼고 안쪽 폴더만 쓴다
  const hit = await drive.mentioned('brand hub - Supermatch 8 - 녹음현장촬영 안의 영상으로, 톤은 "MUKU_업로드모음 - KWJ"처럼')
  assert.deepEqual(hit.map((f) => f.path).sort(), ['MUKU_업로드모음/KWJ/', 'Supermatch_08/녹음현장 촬영/'])
  assert.deepEqual(await drive.mentioned('크리스마스 트리 아이콘'), [])
  assert.deepEqual((await drive.mentioned('Super match 폴더 영상')).map((f) => f.path), ['Super match/'])
})

test('드라이브: 지정한 폴더 파일을 소재로 넣고, 수정 댓글의 폴더도 더하고, 목록 밖이어도 받는다', async () => {
  const { drive, dir } = await fakeDrive()
  const materials = new Materials({ dir, drive, probe: async () => 12 })
  materials.preview = async () => [Buffer.from('jpg')]
  const { items } = await materials.gather({ request: '녹음현장 촬영 폴더 영상으로 릴스' })
  const picked = items.filter((i) => i.picked)
  assert.deepEqual(picked.map((i) => [i.key, i.kind]), [['drive:v1', 'video'], ['drive:p1', 'image']])
  assert.match(picked[0].desc, /팀이 지정한 드라이브 폴더 "Supermatch_08\/녹음현장 촬영\/"/)

  const p1 = await materials.resolve(picked[1])
  assert.equal(path.extname(p1), '.jpg')
  assert.equal(await fs.readFile(p1, 'utf8'), 'DATA-p1')

  // 드라이브 목록에서 고른 키도 소재 목록 없이 받는다
  const files = await materials.files('<img src="drive:k1">', [])
  assert.equal(await fs.readFile(files['drive:k1'], 'utf8'), 'DATA-k1')

  const before = { facts: '', items: [{ key: 'sm:thumb', kind: 'image', desc: 'x' }] }
  const same = await materials.more(before, '좀 더 밝게')
  assert.equal(same.materials, before)
  const more = await materials.more(before, 'KWJ 폴더 사진으로 바꿔줘')
  assert.deepEqual(more.materials.items.map((i) => i.key), ['sm:thumb', 'drive:k1'])
  assert.deepEqual(more.previews.map((p) => p.key), ['drive:k1'])
})
