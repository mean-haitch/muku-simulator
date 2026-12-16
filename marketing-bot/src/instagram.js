const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const DAY = 86400_000

export class InstagramError extends Error {
  constructor(message, { status, uncertain = false } = {}) {
    super(message)
    this.status = status
    this.uncertain = uncertain // true면 실제로 게시됐을 수도 있다
  }
}

export class Instagram {
  constructor({ token, version, store, fetchFn = fetch, delays = [2, 5, 10, 20, 30, 60, 60, 60] }) {
    this.seed = token
    this.base = `https://graph.instagram.com/${version}`
    this.store = store
    this.fetch = fetchFn
    this.delays = delays
  }

  get configured() {
    return !!this.seed
  }

  // .env의 토큰을 새로 바꾸면 저장해 둔 갱신 토큰 대신 새 토큰을 쓴다.
  #tokenState() {
    const saved = this.store.get('ig_token')
    if (saved?.seed === this.seed) return saved
    const state = { seed: this.seed, token: this.seed, refreshedAt: null, addedAt: Date.now() }
    this.store.set('ig_token', state)
    return state
  }

  async #request(method, url, params) {
    const query = new URLSearchParams({ ...params, access_token: this.#tokenState().token })
    const res = await this.fetch(method === 'GET' ? `${url}?${query}` : url, {
      method, body: method === 'GET' ? undefined : query, signal: AbortSignal.timeout(60_000),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok || json.error) {
      const e = json.error || {}
      throw new InstagramError(e.error_user_msg || e.message || `Instagram API HTTP ${res.status}`, { status: res.status })
    }
    return json
  }

  #get = (p, params = {}) => this.#request('GET', `${this.base}/${p}`, params)
  #post = (p, params = {}) => this.#request('POST', `${this.base}/${p}`, params)

  // 장기 토큰은 60일 뒤 만료된다. 7일마다 갱신해 둔다.
  async refreshToken(now = Date.now()) {
    if (!this.configured) return false
    const state = this.#tokenState()
    if (state.refreshedAt && now - state.refreshedAt < 7 * DAY) return false
    if (!state.refreshedAt && now - state.addedAt < DAY) return false // 발급 24시간이 안 된 토큰은 갱신할 수 없다
    const { access_token: token } = await this.#request('GET', 'https://graph.instagram.com/refresh_access_token', { grant_type: 'ig_refresh_token' })
    this.store.set('ig_token', { ...state, token, refreshedAt: now })
    return true
  }

  account() {
    return this.#get('me', { fields: 'user_id,username' })
  }

  // 계정에 올라와 있는 게시물을 최신순으로. 직접 올린 것도 들어 있고 스토리는 빠진다.
  async posts(max = 1000) {
    const { user_id: user } = await this.account()
    const out = []
    let after
    do {
      const { data = [], paging } = await this.#get(`${user}/media`, { fields: 'id,caption,permalink,timestamp', limit: '100', ...(after && { after }) })
      out.push(...data)
      // 응답에 next 주소가 없을 수 있어 커서가 바뀌지 않거나 빈 페이지가 올 때까지 넘긴다.
      const next = paging?.cursors?.after
      after = data.length && next !== after ? next : undefined
    } while (after && out.length < max)
    return out.slice(0, max)
  }

  async containerStatus(id) {
    return (await this.#get(id, { fields: 'status_code' })).status_code
  }

  async #waitReady(id) {
    for (const seconds of this.delays) {
      const status = await this.containerStatus(id)
      if (status === 'FINISHED') return
      if (status !== 'IN_PROGRESS') throw new InstagramError(`인스타가 파일을 처리하지 못했습니다 (${status})`)
      await sleep(seconds * 1000)
    }
    throw new InstagramError('인스타의 파일 처리가 제한 시간 안에 끝나지 않았습니다')
  }

  async publish({ caption, images, video, aiGenerated = true, onContainer }) {
    const { user_id: user } = await this.account()
    let container
    if (video) {
      container = await this.#post(`${user}/media`, {
        media_type: 'REELS', video_url: video.url, caption, share_to_feed: 'true', thumb_offset: String(video.coverMs),
        ...(aiGenerated && { is_ai_generated: 'true' }),
      })
    } else if (images.length === 1) {
      container = await this.#post(`${user}/media`, { image_url: images[0].url, alt_text: images[0].alt, caption, is_ai_generated: 'true' })
    } else {
      const children = []
      for (const img of images) {
        const child = await this.#post(`${user}/media`, { image_url: img.url, alt_text: img.alt, is_carousel_item: 'true' })
        await this.#waitReady(child.id)
        children.push(child.id)
      }
      container = await this.#post(`${user}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption, is_ai_generated: 'true' })
    }
    await this.#waitReady(container.id)

    // 여기서부터는 응답을 못 받아도 게시됐을 수 있다.
    onContainer?.(container.id)
    let mediaId
    try {
      mediaId = (await this.#post(`${user}/media_publish`, { creation_id: container.id })).id
    } catch (err) {
      if (err.status >= 400 && err.status < 500) throw err
      const status = await this.containerStatus(container.id).catch(() => null)
      if (status !== 'PUBLISHED') throw new InstagramError(`게시 요청의 응답을 받지 못했습니다 (${err.message})`, { uncertain: true })
    }
    if (!mediaId) return { permalink: null }
    const media = await this.#get(mediaId, { fields: 'permalink' }).catch(() => ({})) // 링크 조회 실패는 게시 실패가 아니다
    return { permalink: media.permalink || null }
  }
}
