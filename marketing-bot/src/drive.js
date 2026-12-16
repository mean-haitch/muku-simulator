import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createWriteStream } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const API = 'https://www.googleapis.com/drive/v3'
const SCOPE = 'https://www.googleapis.com/auth/drive.readonly'
const LIST_TTL = 10 * 60_000
const MAX_FILES = 400
// 맥이 만든 ._ 파일, 아이콘 폰트 묶음, 애프터이펙트 작업 폴더는 에셋이 아니다.
const JUNK_FILE = /^\._|^\.DS_Store$/
const JUNK_DIR = /fontawesome|^\(Footage\)$|^AC Footage$|Auto-Save|\.aep|_AME$/i
const IMAGE = /^image\/(jpeg|png|webp|gif|avif|tiff|svg\+xml)$/
const VIDEO = /^video\/(mp4|quicktime|webm|x-m4v)$/
const AUDIO = /^audio\/(mpeg|mp3|wav|x-wav|mp4|x-m4a|aac|flac|ogg)$/
const FOLDER = 'application/vnd.google-apps.folder'
const FOLDER_FILES = 80
export const MAX_FILE_BYTES = 2e9 // 이보다 큰 원본(수십 분짜리 4K 촬영본 등)은 받지 않는다
const FREE_MARGIN = 5e9 // 받은 뒤에도 디스크에 이만큼은 남긴다
const FIELDS = 'id,name,mimeType,description,modifiedTime,size,imageMediaMetadata(width,height),videoMediaMetadata(width,height,durationMillis)'
export const kindOfMime = (mime) => (IMAGE.test(mime) ? 'image' : VIDEO.test(mime) ? 'video' : AUDIO.test(mime) ? 'audio' : '')
// 폴더 이름을 부탁 글과 견줄 때 띄어쓰기, 밑줄, 하이픈, 대소문자 차이는 무시한다.
const squash = (s) => s.normalize('NFC').toLowerCase().replace(/[\s_\-–—·.,'"“”‘’()[\]]+/g, '')
// 영문·숫자로 끝나는 이름은 바로 옆에 영문·숫자가 붙으면 다른 말로 본다("super match"가 "supermatch8"에 걸리지 않게).
const appears = (text, name) => {
  const edge = /[a-z0-9]/
  for (let i = text.indexOf(name); i >= 0; i = text.indexOf(name, i + 1)) {
    const before = text[i - 1] ?? ''
    const after = text[i + name.length] ?? ''
    if (!(edge.test(name[0]) && edge.test(before)) && !(edge.test(name.at(-1)) && edge.test(after))) return true
  }
  return false
}
const entry = (f, dir) => {
  const meta = f.imageMediaMetadata || f.videoMediaMetadata || {}
  return {
    id: f.id, path: (dir + f.name).normalize('NFC'), kind: kindOfMime(f.mimeType), description: f.description || '', modified: f.modifiedTime, bytes: Number(f.size) || 0,
    width: meta.width, height: meta.height, ...(f.videoMediaMetadata?.durationMillis && { seconds: Math.round(f.videoMediaMetadata.durationMillis / 1000) }),
  }
}
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url')

// 폴더 링크를 붙여 넣어도 id만 꺼낸다.
export const folderIdOf = (value = '') => value.trim().match(/folders\/([\w-]+)/)?.[1] ?? value.trim()

// Claude에게 보여 줄 에셋 목록. 한 줄에 하나.
export const assetList = (files) => files.map((f) => [
  `drive:${f.id}`, f.kind && f.kind !== 'image' ? f.kind : '', f.path, f.width ? `${f.width}×${f.height}` : '', f.seconds ? `${f.seconds}초` : '', f.description.slice(0, 120),
].filter(Boolean).join(' | ')).join('\n')

// 서비스 계정에 공유된 구글 드라이브 폴더(하위 폴더 포함)에서 이미지, 영상, 소리 파일을 읽는다. 읽기 권한만 쓴다.
export class Drive {
  constructor({ keyFile, folderId, dir, fetch: f = globalThis.fetch }) {
    Object.assign(this, { keyFile, folderId, dir, fetch: f })
    this.seen = new Map() // 폴더를 직접 찾아 넣은 파일. 400개 목록 밖이어도 내려받을 수 있게 기억한다.
  }

  get configured() {
    return !!(this.keyFile && this.folderId)
  }

  async #token() {
    if (this.token?.expires > Date.now() + 60_000) return this.token.value
    const key = JSON.parse(await fs.readFile(this.keyFile, 'utf8'))
    const aud = key.token_uri || 'https://oauth2.googleapis.com/token'
    const now = Math.floor(Date.now() / 1000)
    const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: SCOPE, aud, iat: now, exp: now + 3600 })}`
    const signature = crypto.createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url')
    const res = await this.fetch(aud, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
    })
    const json = await res.json()
    if (!res.ok) throw new Error(`구글 드라이브 인증 실패: ${json.error_description || json.error || res.status}`)
    this.token = { value: json.access_token, expires: Date.now() + json.expires_in * 1000 }
    return this.token.value
  }

  async #get(url) {
    const res = await this.fetch(url, { headers: { authorization: `Bearer ${await this.#token()}` } })
    if (res.ok) return res
    const text = await res.text()
    if (res.status === 404) throw new Error('구글 드라이브 폴더를 찾을 수 없습니다. 폴더를 서비스 계정 이메일에 공유했는지 확인해 주세요')
    throw new Error(`구글 드라이브 요청 실패(${res.status}): ${text.slice(0, 200)}`)
  }

  // 이미지·영상·소리 파일 목록. 10분 동안 기억해 둔다.
  async list() {
    if (!this.configured) return []
    if (this.cache?.at > Date.now() - LIST_TTL) return this.cache.files
    const files = []
    const queue = [[this.folderId, '']]
    while (queue.length && files.length < MAX_FILES) {
      const [id, dir] = queue.shift()
      let pageToken = ''
      do {
        const q = new URLSearchParams({
          q: `'${id}' in parents and trashed = false`,
          fields: `nextPageToken,files(${FIELDS})`,
          pageSize: '200', orderBy: 'folder,name', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
        })
        if (pageToken) q.set('pageToken', pageToken)
        const page = await (await this.#get(`${API}/files?${q}`)).json()
        for (const f of page.files) {
          if (f.mimeType === FOLDER) {
            if (!JUNK_DIR.test(f.name.normalize('NFC'))) queue.push([f.id, `${dir}${f.name}/`])
          } else if (kindOfMime(f.mimeType) && !JUNK_FILE.test(f.name) && !(Number(f.size) > MAX_FILE_BYTES)) {
            files.push(entry(f, dir))
          }
        }
        pageToken = page.nextPageToken
      } while (pageToken && files.length < MAX_FILES)
    }
    this.cache = { at: Date.now(), files: files.slice(0, MAX_FILES) }
    return this.cache.files
  }

  // 에셋 폴더 아래의 모든 폴더 { id, name, path }. 10분 동안 기억해 둔다.
  async folders() {
    if (!this.configured) return []
    if (this.folderCache?.at > Date.now() - LIST_TTL) return this.folderCache.folders
    const all = new Map()
    let pageToken = ''
    do {
      const q = new URLSearchParams({
        q: `mimeType = '${FOLDER}' and trashed = false`, fields: 'nextPageToken,files(id,name,parents)',
        pageSize: '1000', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true', corpora: 'allDrives',
      })
      if (pageToken) q.set('pageToken', pageToken)
      const page = await (await this.#get(`${API}/files?${q}`)).json()
      for (const f of page.files) all.set(f.id, { id: f.id, name: f.name.normalize('NFC'), parent: f.parents?.[0] })
      pageToken = page.nextPageToken
    } while (pageToken)
    // 에셋 폴더까지 거슬러 올라가는 폴더만 남기고 경로를 붙인다.
    const pathOf = (id, seen = new Set()) => {
      if (id === this.folderId) return ''
      const f = all.get(id)
      if (!f || seen.has(id)) return null
      seen.add(id)
      const up = pathOf(f.parent, seen)
      return up === null ? null : `${up}${f.name}/`
    }
    const folders = [...all.values()].map((f) => ({ ...f, path: pathOf(f.id) })).filter((f) => f.path && !f.path.split('/').some((n) => JUNK_DIR.test(n)))
    this.folderCache = { at: Date.now(), folders }
    return folders
  }

  // 부탁 글에 이름이 나온 폴더. 위아래 폴더가 함께 걸리면 더 안쪽 폴더만 쓴다.
  async mentioned(request = '') {
    const text = squash(request)
    if (!text) return []
    const hits = (await this.folders()).filter((f) => squash(f.name).length >= 3 && appears(text, squash(f.name)))
    return hits.filter((f) => !hits.some((g) => g !== f && g.path.startsWith(f.path)))
  }

  // 한 폴더(하위 폴더 포함)의 파일. 400개 목록과 상관없이 직접 읽는다.
  async folderFiles(folder) {
    const files = []
    const queue = [[folder.id, folder.path]]
    while (queue.length && files.length < FOLDER_FILES) {
      const [id, dir] = queue.shift()
      let pageToken = ''
      do {
        const q = new URLSearchParams({
          q: `'${id}' in parents and trashed = false`, fields: `nextPageToken,files(${FIELDS})`,
          pageSize: '200', orderBy: 'folder,name', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
        })
        if (pageToken) q.set('pageToken', pageToken)
        const page = await (await this.#get(`${API}/files?${q}`)).json()
        for (const f of page.files) {
          if (f.mimeType === FOLDER) {
            if (!JUNK_DIR.test(f.name.normalize('NFC'))) queue.push([f.id, `${dir}${f.name}/`])
          } else if (kindOfMime(f.mimeType) && !JUNK_FILE.test(f.name) && !(Number(f.size) > MAX_FILE_BYTES)) {
            files.push(entry(f, dir))
          }
        }
        pageToken = page.nextPageToken
      } while (pageToken && files.length < FOLDER_FILES)
    }
    for (const f of files) this.seen.set(f.id, f)
    return files.slice(0, FOLDER_FILES)
  }

  async info(id) {
    return this.seen.get(id) ?? (await this.list()).find((x) => x.id === id)
  }

  // 에셋 폴더의 파일만 내려받는다. 바뀌지 않은 파일은 다시 받지 않는다. 영상은 커서 바로 디스크에 쓴다.
  async file(id) {
    const f = await this.info(id)
    if (!f) throw new Error(`드라이브 에셋 폴더에 없는 파일입니다: ${id}`)
    const out = path.join(this.dir, `${id}-${Date.parse(f.modified) || 0}${path.extname(f.path || '').toLowerCase()}`)
    try {
      await fs.access(out)
      return out
    } catch { /* 아직 받지 않았다 */ }
    if (f.bytes > MAX_FILE_BYTES) throw new Error(`드라이브 파일이 너무 커서 받지 않았습니다(${(f.bytes / 1e9).toFixed(1)}GB): ${f.path}`)
    await fs.mkdir(this.dir, { recursive: true })
    const { bavail, bsize } = await fs.statfs(this.dir)
    if (f.bytes && bavail * bsize - f.bytes < FREE_MARGIN) throw new Error(`디스크 공간이 모자라 드라이브 파일을 받지 않았습니다: ${f.path}`)
    const res = await this.#get(`${API}/files/${id}?alt=media&supportsAllDrives=true`)
    await pipeline(Readable.fromWeb(res.body), createWriteStream(`${out}.part`))
    await fs.rename(`${out}.part`, out)
    return out
  }
}
