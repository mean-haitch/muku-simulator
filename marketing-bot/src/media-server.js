import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { randomBytes } from 'node:crypto'

const TYPES = { '.jpg': 'image/jpeg', '.mp4': 'video/mp4' }

// 게시하는 동안에만 해당 파일을 추측할 수 없는 주소로 연다. 초안은 외부에 공개되지 않는다.
export class MediaServer {
  constructor({ baseUrl }) {
    this.baseUrl = baseUrl
    this.files = new Map()
    this.server = http.createServer((req, res) => {
      if (req.url === '/health') return res.end('ok')
      const file = this.files.get(req.url)
      if (!file || !['GET', 'HEAD'].includes(req.method)) return res.writeHead(404).end()
      fs.stat(file, (err, stat) => {
        if (err) return res.writeHead(404).end()
        res.writeHead(200, { 'content-type': TYPES[path.extname(file)], 'content-length': stat.size, 'cache-control': 'no-store' })
        if (req.method === 'HEAD') return res.end()
        fs.createReadStream(file).on('error', () => res.destroy()).pipe(res)
      })
    })
  }

  listen(port) {
    return new Promise((resolve, reject) => this.server.once('error', reject).listen(port, resolve))
  }

  async withPublic(files, fn, fetchFn = fetch) {
    if (!this.baseUrl.startsWith('https://')) throw new Error('PUBLIC_BASE_URL에 봇의 공개 https 주소를 설정해야 게시할 수 있습니다')
    const paths = files.map((file) => {
      const p = `/media/${randomBytes(24).toString('hex')}${path.extname(file)}`
      this.files.set(p, file)
      return p
    })
    try {
      const urls = paths.map((p) => this.baseUrl + p)
      const check = await fetchFn(urls[0], { method: 'HEAD', signal: AbortSignal.timeout(15000) }).catch(() => null)
      if (!check?.ok || !check.headers.get('content-type')?.includes(TYPES[path.extname(files[0])])) {
        throw new Error('PUBLIC_BASE_URL로 게시할 파일에 접근할 수 없습니다. 주소와 포트 연결을 확인해 주세요')
      }
      return await fn(urls)
    } finally {
      paths.forEach((p) => this.files.delete(p))
    }
  }
}
