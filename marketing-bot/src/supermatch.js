// muku.xyz 슈퍼매치 정보를 공개 API에서 읽는다. 사이트(https://muku.xyz/super-matches/<id>)가 쓰는 것과 같은 API다.
const API = 'https://api2.muku.xyz/api/v2'
const SITE = 'https://muku.xyz/super-matches'
const KEYWORD = /슈퍼\s*매치|super\s*-?\s*match/i
const LINK = /super-matches\/([\w-]{10,})/

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const kst = (iso) => (iso ? new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }) : '미정')
const PHASE = { scheduled: '예정', round1: '1라운드 진행 중', round2: '2라운드 진행 중', ended: '종료' }

export class SuperMatch {
  constructor({ api = API, fetch = globalThis.fetch } = {}) {
    Object.assign(this, { api, fetch })
    this.cache = null
  }

  async #get(path) {
    const res = await this.fetch(`${this.api}${path}`, { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) throw new Error(`슈퍼매치 정보를 읽지 못했습니다 (${res.status})`)
    return res.json()
  }

  async list() {
    if (this.cache && Date.now() - this.cache.at < 600_000) return this.cache.data
    const { data } = await this.#get('/super-matches?includeWebOnly=true&page=1&limit=50')
    this.cache = { at: Date.now(), data }
    return data
  }

  get(pId) {
    return this.#get(`/super-matches/${pId}?includeWebOnly=true&locale=ko`)
  }

  // 글에서 가리키는 슈퍼매치를 찾는다. 링크 > 제목·아티스트 이름 > "슈퍼매치"라는 말만 있으면 가장 최근 것.
  async find(text) {
    const link = String(text).match(LINK)
    if (link) return this.get(link[1])
    const all = await this.list()
    const t = norm(text)
    const named = all.find((m) => norm(m.title).length > 2 && t.includes(norm(m.title))) || all.find((m) => norm(m.artistName).length > 2 && t.includes(norm(m.artistName)))
    if (named) return this.get(named.pId)
    if (!KEYWORD.test(text)) return null
    const latest = [...all].sort((a, b) => new Date(b.round1StartsAt) - new Date(a.round1StartsAt))[0]
    return latest ? this.get(latest.pId) : null
  }

  // Claude에게 줄 사실 정리
  async facts(m) {
    const others = (await this.list().catch(() => [])).filter((x) => x.pId !== m.pId).map((x) => `${x.title} - ${x.artistName} (${PHASE[x.status] || x.status})`)
    return `슈퍼매치 "${m.title}" - ${m.artistName}
공식 페이지: ${SITE}/${m.pId}
상태: ${PHASE[m.status] || m.status}, 참가자 ${m.participantCount}명, 좋아요 ${m.likeCount}
일정(KST): 1라운드 ${kst(m.round1StartsAt)} 시작, 2라운드 ${kst(m.round2StartsAt)} 시작, ${kst(m.round2EndsAt)} 마감. 2라운드 진출 ${m.round2Size}명
참가 방법: 페이지에서 반주(MR)를 받아 커버를 녹음하고, MUKU에 영상으로 제출한다. 투표로 순위가 정해진다.
${m.tagline ? `태그라인: ${m.tagline}\n` : ''}${m.benefits && m.benefits !== '-' ? `혜택: ${m.benefits}\n` : ''}
소개:
${m.description || ''}

참가 가이드:
${m.guideline || ''}

가사:
${m.lyrics || ''}
${others.length ? `\n다른 슈퍼매치: ${others.join(', ')}` : ''}`
  }

  // 쓸 수 있는 공식 소재. 키는 HTML에 그대로 쓴다.
  materials(m) {
    const clip = (a) => (a?.clipStartTime != null ? `, 하이라이트 ${a.clipStartTime / 1000}~${a.clipEndTime / 1000}초` : '')
    const sec = (a) => (a?.duration ? `, 길이 ${Math.round(a.duration / 1000)}초` : '')
    return [
      ['sm:thumb', 'image', m.thumbnailAsset, '슈퍼매치 대표 이미지'],
      ['sm:host', 'image', m.host?.profileAsset, `${m.artistName} 프로필 사진`],
      ['sm:character', 'image', m.heroCharacterAsset, '히어로 캐릭터 이미지'],
      ['sm:hero', 'video', m.heroBgAsset, '페이지 히어로 배경 영상(가로)'],
      ['sm:hero-mobile', 'video', m.heroMobileBgAsset, '페이지 히어로 배경 영상(모바일 세로)'],
      ['sm:ar-female', 'audio', m.femaleArAsset, '가이드 보컬이 들어간 음원(여자 키)'],
      ['sm:ar-male', 'audio', m.maleArAsset, '가이드 보컬이 들어간 음원(남자 키)'],
      ['sm:mr-female', 'audio', m.femaleMrAsset, '반주(MR, 여자 키)'],
      ['sm:mr-male', 'audio', m.maleMrAsset, '반주(MR, 남자 키)'],
    ].filter(([, , a]) => a?.originalUrl || a?.url).map(([key, kind, a, desc]) => ({ key, kind, url: a.originalUrl || a.url, desc: `${desc}${sec(a)}${clip(a)}` }))
  }
}
