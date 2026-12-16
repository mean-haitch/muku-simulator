import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import sharp from 'sharp'
import { AI } from '../src/ai.js'
import { Bot } from '../src/bot.js'
import { ROOT } from '../src/config.js'
import { finalCaption } from '../src/content.js'
import { loadDesign } from '../src/design.js'
import { renderSlides } from '../src/canvas.js'
import { DesignPost } from '../src/formats/design-post.js'
import { FreeDesign } from '../src/formats/free-design.js'
import { assetList, Drive, folderIdOf } from '../src/drive.js'
import { ImagePost } from '../src/formats/image-post.js'
import { TrackReel } from '../src/formats/track-reel.js'
import { Images } from '../src/images.js'
import { Instagram, InstagramError } from '../src/instagram.js'
import { alignLyrics, lyricLines } from '../src/lyrics.js'
import { MediaServer } from '../src/media-server.js'
import { contrast, fitLine, fontSet, palette, timeline } from '../src/reel.js'
import { Review } from '../src/review.js'
import { parseFeed } from '../src/sources.js'
import { Store } from '../src/store.js'
import { Tracks } from '../src/tracks.js'

const { brand, persona, review: reviewSpec, formats: specs } = loadDesign(path.join(ROOT, 'content-design'))
const designSpec = specs.find((s) => s.id === 'image-post')
const imageSpec = { ...designSpec, kind: 'image', daily: 3, accent: '#a78bfa', visualStyle: 'studio' }
const reelSpec = specs.find((s) => s.id === 'track-reel')

const slide = (headline = '제목') => ({ headline, subtext: '보조', alt: '설명', image_prompt: 'studio' })
const draft = (title) => ({ title, angle: '이유', sources: ['https://a.com/1'], caption: '본문', hashtags: ['송캠프'], slides: [slide(title)] })

const allClear = async ({ drafts }) => drafts.map((d) => ({ draft: d.id, verdict: 'clear', match_ids: [], reason: '' }))

async function setup({ publish, approvers = [], revise, statuses = {}, reel, posts = async () => [], judge = allClear, propose, converse, explainError = async ({ message }) => ({ text: `설명: ${message}`, unsure: false }) } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bot-'))
  const store = new Store(path.join(dir, 'bot.db'))
  const png = await sharp({ create: { width: 400, height: 500, channels: 3, background: '#402080' } }).png().toBuffer()
  const prompts = []
  const images = new Images({
    brand, dir, model: 'x',
    client: { interactions: { create: async (p) => (prompts.push(p), { output_image: { data: png.toString('base64') } }) } },
  })
  const calls = []
  let n = 0
  const record = (name) => async (a) => {
    const sent = `${++n}.0`
    calls.push({ ...a, name, emoji: a.name, sent })
    return { ts: sent }
  }
  const slack = {
    chat: { postMessage: record('post'), update: record('update'), postEphemeral: record('ephemeral'), getPermalink: async ({ message_ts }) => ({ permalink: `https://slack/${message_ts}` }) },
    files: {
      uploadV2: async (a) => (calls.push({ ...a, name: 'upload' }), { files: [{ files: a.file_uploads.map((f) => ({ id: f.filename })) }] }),
      info: async () => ({ file: { shares: { public: { C1: [{}] } } } }),
    }, reactions: { add: record('react'), remove: record('unreact') },
  }
  const published = []
  const instagram = {
    configured: true, posts, containerStatus: async (c) => statuses[c],
    publish: publish || (async (p) => (published.push(p), { permalink: 'https://instagram.com/p/x' })),
  }
  const reviews = []
  const review = new Review({ spec: reviewSpec, store, instagram, ai: { review: async (a) => (reviews.push(a), judge(a)) } })
  const image = new ImagePost({
    spec: imageSpec, brand, images, review, collect: async () => [],
    ai: { propose: propose || (async ({ count }) => Array.from({ length: count }, (_, i) => draft(`소재${i + 1}`))), revise },
  })
  const formats = [...(reel ? [reel({ store, dir, review })] : []), image]
  const bot = new Bot({
    config: { channel: 'C1', approvers, helpUser: 'UMIN' }, persona: { ...persona, readEmojis: ['eyes'] }, ai: { converse, explainError }, formats, review, slack, store, instagram, mediaDir: dir,
    media: { withPublic: (files, fn) => fn(files.map((f) => `https://x/${path.basename(f)}`)) }, download: async () => png,
  })
  bot.wait = async () => {}
  return { bot, store, calls, published, prompts, dir, images, image, review, reviews }
}
const press = (bot, action, value, user = 'U1') => bot.onButton({ action, value, user })
const revision = (over = {}, s = {}) => async () => ({
  action: 'revise', reply: '바꿨어요', restore_version: 0, caption: '새 본문', hashtags: ['새태그'],
  slides: [{ source_slide: 1, headline: '새 제목', subtext: '', alt: 'a', image_action: 'keep', image_instruction: '', ...s }], ...over,
})
const comment = (post, ts, text = '고쳐줘', files) => ({ channel: 'C1', threadTs: post.thread_ts, ts, text, files })

test('하루에 한 번, 서로 다른 스레드 3개를 만든다', async () => {
  const { bot, store, calls } = await setup()
  await Promise.all([bot.runDaily('2026-12-14'), bot.runDaily('2026-12-14')])
  const posts = store.postsByStatus('draft')
  assert.equal(posts.length, 3)
  assert.equal(new Set(posts.map((p) => p.thread_ts)).size, 3)
  assert.equal(calls.filter((c) => c.name === 'upload').length, 3)
})

test('글만 고치면 배경을 다시 만들지 않고, 옛 버전 버튼으로는 게시되지 않는다', async () => {
  const { bot, store, published, prompts, calls } = await setup({ revise: revision() })
  await bot.runDaily('2026-12-14')
  const [post] = store.postsByStatus('draft')
  const before = prompts.length
  await bot.onReply(comment(post, '50.1'))
  await bot.onReply(comment(post, '50.1')) // Slack 재전송
  assert.equal(store.getPost(post.id).version, 2)
  assert.equal(prompts.length, before)
  await press(bot, 'approve', `${post.id}:1`)
  assert.equal(published.length, 0)
  assert.match(calls.at(-1).text, /v2/)
  await press(bot, 'approve', `${post.id}:2`)
  assert.equal(published[0].caption, '새 본문\n\n#새태그')
})

test('이미지 수정은 현재 배경과 첨부 이미지를 함께 보낸다', async () => {
  const { bot, store, prompts } = await setup({ revise: revision({}, { image_action: 'edit', image_instruction: 'make it blue' }) })
  await bot.runDaily('2026-12-14')
  const [post] = store.postsByStatus('draft')
  await bot.onReply(comment(post, '50.1', '파랗게', [{ mimetype: 'image/png', url_private: 'https://files.slack.com/a' }]))
  const { input } = prompts.at(-1)
  assert.match(input[0].text, /make it blue/)
  assert.equal(input.filter((i) => i.type === 'image').length, 2)
  assert.notEqual(store.getPost(post.id).content.slides[0].background, post.content.slides[0].background)
})

test('이전 버전으로 되돌린다', async () => {
  const answers = [revision(), revision({ action: 'restore', restore_version: 1 })]
  const { bot, store } = await setup({ revise: () => answers.shift()() })
  await bot.runDaily('2026-12-14')
  const [post] = store.postsByStatus('draft')
  await bot.onReply(comment(post, '50.1'))
  await bot.onReply(comment(post, '50.2', 'v1로'))
  const now = store.getPost(post.id)
  assert.equal(now.version, 3)
  assert.equal(now.content.caption, '본문')
})

test('연속으로 눌러도 한 번만 게시한다', async () => {
  const { bot, store, published } = await setup()
  await bot.runDaily('2026-12-14')
  const [post] = store.postsByStatus('draft')
  await Promise.all([1, 2, 3].map(() => press(bot, 'approve', `${post.id}:1`)))
  assert.equal(published.length, 1)
  assert.equal(store.getPost(post.id).status, 'published')
})

test('승인자가 아니면 게시할 수 없다', async () => {
  const { bot, store, published } = await setup({ approvers: ['BOSS'] })
  await bot.runDaily('2026-12-14')
  const [post] = store.postsByStatus('draft')
  await press(bot, 'approve', `${post.id}:1`, 'U1')
  assert.equal(published.length, 0)
  await press(bot, 'approve', `${post.id}:1`, 'BOSS')
  assert.equal(published.length, 1)
})

test('확실한 실패는 다시 승인할 수 있고, 불확실하면 사람에게 확인받는다', async () => {
  let err = new InstagramError('bad', { status: 400 })
  const { bot, store } = await setup({ publish: async () => { throw err } })
  await bot.runDaily('2026-12-14')
  const [post] = store.postsByStatus('draft')
  await press(bot, 'approve', `${post.id}:1`)
  assert.equal(store.getPost(post.id).status, 'draft')
  err = new InstagramError('timeout', { uncertain: true })
  await press(bot, 'approve', `${post.id}:1`)
  assert.equal(store.getPost(post.id).status, 'uncertain')
  await press(bot, 'approve', `${post.id}:1`)
  assert.equal(store.getPost(post.id).status, 'uncertain')
  await press(bot, 'reopen', `${post.id}:1`)
  assert.equal(store.getPost(post.id).status, 'draft')
})

test('게시 중 재시작되면 실제 상태를 확인해 복구한다', async () => {
  const { bot, store } = await setup({ statuses: { c1: 'PUBLISHED', c2: 'FINISHED' } })
  await bot.runDaily('2026-12-14')
  const posts = store.postsByStatus('draft')
  posts.forEach((p) => store.transition(p.id, 'draft', 'publishing', 1))
  store.setContainer(posts[0].id, 'c1')
  store.setContainer(posts[1].id, 'c2')
  await bot.recover()
  assert.deepEqual(posts.map((p) => store.getPost(p.id).status), ['published', 'uncertain', 'draft'])
})

test('최종 이미지는 인스타 규격의 JPEG이다', async () => {
  const { images } = await setup()
  const built = await images.buildNew(draft('혼자 만들던 비트에 첫 탑라인이 붙는 순간 🎧'), imageSpec)
  const meta = await sharp(await images.read(built.slides[0].file)).metadata()
  assert.deepEqual([meta.format, meta.width, meta.height, meta.space], ['jpeg', 1080, 1350, 'srgb'])
})

test('Instagram: 캐러셀 생성, 게시, 토큰 갱신', async () => {
  const { store } = await setup()
  const log = []
  let id = 0
  const fetchFn = async (url, { method, body }) => {
    log.push({ method, url, body: body && Object.fromEntries(body) })
    const json = url.includes('/me?') ? { user_id: '9' } : url.includes('status_code') ? { status_code: 'FINISHED' }
      : url.includes('permalink') ? { permalink: 'https://p' } : url.includes('refresh_access_token') ? { access_token: 'NEW' } : { id: `m${++id}` }
    return new Response(JSON.stringify(json))
  }
  const ig = new Instagram({ token: 'OLD', version: 'v27.0', store, fetchFn, delays: [0] })
  const out = await ig.publish({ caption: 'c', images: [{ url: 'https://1', alt: 'a' }, { url: 'https://2', alt: 'b' }] })
  assert.equal(out.permalink, 'https://p')
  const posts = log.filter((l) => l.method === 'POST')
  assert.equal(posts[2].body.children, 'm1,m2')
  assert.ok(!('is_ai_generated' in posts[0].body) && posts[2].body.is_ai_generated === 'true')
  assert.equal(posts[3].body.creation_id, 'm3')
  assert.equal(await ig.refreshToken(), false)
  assert.equal(await ig.refreshToken(Date.now() + 2 * 86400_000), true)
  await ig.account()
  assert.match(log.at(-1).url, /access_token=NEW/)
})

test('Instagram: 게시 응답을 잃으면 uncertain으로 알린다', async () => {
  const { store } = await setup()
  const fetchFn = async (url) => {
    if (url.includes('media_publish')) throw new TypeError('socket closed')
    return new Response(JSON.stringify(url.includes('status_code') ? { status_code: 'FINISHED' } : { id: '1', user_id: '9' }))
  }
  const ig = new Instagram({ token: 'T', version: 'v27.0', store, fetchFn, delays: [0] })
  await assert.rejects(ig.publish({ caption: 'c', images: [{ url: 'https://1', alt: 'a' }] }), (e) => e.uncertain === true)
})

test('이미지는 게시하는 동안에만 공개된다', async () => {
  const { dir } = await setup()
  const file = path.join(dir, 'a.jpg')
  await fs.writeFile(file, 'jpeg')
  const media = new MediaServer({ baseUrl: 'https://bot.example' })
  await media.listen(0)
  const local = (u, o) => fetch(u.replace('https://bot.example', `http://127.0.0.1:${media.server.address().port}`), o)
  let url
  await media.withPublic([file], async ([u]) => { url = u; assert.equal(await (await local(u)).text(), 'jpeg') }, local)
  assert.equal((await local(url)).status, 404)
  media.server.close()
})

test('Claude: 웹 조사를 이어가고, 본 적 없는 출처는 버린다', async () => {
  const requests = []
  const search = { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://real.com' }] }
  const replies = [
    { stop_reason: 'pause_turn', content: [search], container: { id: 'k' } },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: '자료' }] },
    { stop_reason: 'end_turn', content: [], parsed_output: { posts: [{ ...draft('A'), sources: undefined, source_urls: ['https://real.com', 'https://fake.com'] }] } },
  ]
  const call = async (p) => (requests.push(p), replies.shift())
  const ai = new AI({ persona, brand, model: 'claude-opus-5-5', client: { beta: { messages: { create: call, parse: call } } } })
  const [post] = await ai.propose({ spec: imageSpec, count: 1, headlines: [], recentTitles: [], date: '2026-12-14' })
  assert.deepEqual(post.sources, ['https://real.com'])
  assert.equal(requests[1].container, 'k')
  assert.equal(requests[1].messages.length, 2)
  assert.equal(requests[2].output_config.format.type, 'json_schema')
})

test('인스타 제한을 초안 단계에서 잡는다', async () => {
  const { image } = await setup()
  const checkContent = (c) => image.check(c)
  assert.throws(() => checkContent({ ...draft('a'), caption: '가'.repeat(2300) }), /2,200/)
  assert.equal(finalCaption(checkContent({ ...draft('a'), hashtags: ['#송 캠프', '송캠프'] })), '본문\n\n#송캠프')
})

test('RSS와 Atom을 읽는다', () => {
  const [a] = parseFeed('<rss><channel><title>S</title><item><title><![CDATA[A & B]]></title><link>https://a.com</link><pubDate>Mon, 14 Dec 2026 00:00:00 GMT</pubDate></item></channel></rss>')
  assert.equal(a.title, 'A & B')
  const [b] = parseFeed('<feed><title>S</title><entry><title>T</title><link rel="alternate" href="https://b.com"/><updated>2026-12-14T00:00:00Z</updated></entry></feed>')
  assert.equal(b.url, 'https://b.com')
})

// ── 트랙 릴스 ──────────────────────────────────────────────

const song = (pId, title = pId) => ({ pId, title, artistName: 'A', description: '', genres: [], lyrics: '', audioDuration: 180000 })
const analysis = {
  seconds: 180, envelope: Array(5400).fill(0.5), audio: 'a', cover: 'c',
  lines: Array.from({ length: 20 }, (_, i) => ({ text: `line ${i}`, start: 20 + i * 1.5, end: 21.2 + i * 1.5, confidence: 1, loudness: 0.5 })),
}
const reelPlan = (over = {}) => ({
  show_lyrics: true, first_line: 2, reveal_line: 5, last_line: 10, clip_start: 0, lyric_offset: 0, line_edits: [], hook: 'Ever?', credits: ['A'],
  cover_text: 'center', tone: 'auto', swap_song: '', swap_request: '', caption: 'cap', hashtags: [], ai_generated: false, note: '', ...over,
})
function reelSetup({ plans = [reelPlan()], revisions = [], songs = [song('s1'), song('s2')], picks = ['s1', 's2'] } = {}) {
  const log = { renders: [], problems: [], refines: 0 }
  const render = async (a) => {
    log.renders.push(a)
    const file = `${log.renders.length}.mp4`
    await fs.writeFile(path.join(a.outDir, file), 'mp4')
    return { file, ...timeline({ lines: a.lines, reveal: a.plan.reveal, clipStart: a.plan.clip_start, clipFrom: a.clipFrom, seconds: a.analysis.seconds, spec: a.spec }), lines: undefined }
  }
  render.timeline = timeline
  const reel = ({ store, dir, review }) => new TrackReel({
    spec: reelSpec, store, review, dir, render, snapshot: async () => [],
    tracks: {
      list: async () => songs, prepare: async () => analysis, saved: async () => analysis,
      refine: async (a, from, to) => (log.refines++, a.lines.slice(from, to + 1).map((l, i) => ({ ...l, sure: i !== 1 }))),
    },
    ai: {
      pickTracks: async ({ tracks, request }) => (log.request = request, log.offered = tracks.map((t) => t.pId), picks.map((id) => ({ id, reason: '좋아서' }))),
      planReel: async ({ problem }) => (log.problems.push(problem), plans.length > 1 ? plans.shift() : plans[0]),
      reviseReel: async () => ({ action: 'revise', reply: '바꿨어요', restore_version: 0, ...revisions.shift() }),
    },
  })
  return { reel, log }
}

test('트랙 릴스: 매일 이미지와 함께 만들고, 소개한 곡은 다시 고르지 않고, 릴스로 게시한다', async () => {
  const { reel, log } = reelSetup()
  const { bot, store, calls, published } = await setup({ reel })
  await bot.runDaily('2026-12-14')
  const posts = store.postsByStatus('draft')
  assert.deepEqual(posts.map((p) => p.content.format), ['track-reel', 'image-post', 'image-post', 'image-post'])
  assert.match(posts[0].label, /1\/4 트랙 소개/)
  const upload = calls.find((c) => c.name === 'upload')
  assert.equal(upload.file_uploads[0].filename, 'v1-reel.mp4')
  assert.ok(!('alt_txt' in upload.file_uploads[0])) // 있으면 Slack에 영상이 보이지 않는다
  assert.match(upload.initial_comment, /타이밍을 확인해 주세요: 0:01 "line 3"/)
  await press(bot, 'approve', `${posts[0].id}:1`)
  assert.equal(published[0].video.url, 'https://x/1.mp4')
  assert.equal(published[0].aiGenerated, false)
  await bot.onMention('<@B> 트랙')
  assert.deepEqual(log.offered, ['s2'])
})

test('트랙 릴스: 한 종류가 실패해도 나머지는 올린다', async () => {
  const { reel } = reelSetup({ songs: [] })
  const { bot, store, calls } = await setup({ reel })
  await bot.runDaily('2026-12-14')
  assert.equal(store.postsByStatus('draft').length, 3)
  assert.match(calls.at(-1).text, /소개하지 않은 곡이 없습니다/)
})

test('트랙 릴스: 길이가 맞지 않으면 이유를 알려 주고 구간을 다시 고른다', async () => {
  const { reel, log } = reelSetup({ plans: [reelPlan({ last_line: 6 }), reelPlan()] })
  const { bot, store } = await setup({ reel })
  await bot.onMention('<@B> 트랙 s1')
  assert.equal(store.postsByStatus('draft').length, 1)
  assert.match(log.problems[1], /늘려/)
  assert.equal(log.renders.length, 1)
})

test('트랙 릴스: 캡션만 바꾸면 다시 렌더링하지 않고, 타이밍을 바꾸면 음원은 그대로 두고 가사만 움직인다', async () => {
  const { reel, log } = reelSetup({ revisions: [reelPlan({ caption: 'new' }), reelPlan({ lyric_offset: 0.3, line_edits: [{ line: 4, text: 'Changed', shift: 0 }] })] })
  const { bot, store } = await setup({ reel })
  await bot.onMention('<@B> 트랙 s1')
  const [post] = store.postsByStatus('draft')
  await bot.onReply(comment(post, '60.1', '캡션'))
  assert.equal(store.getPost(post.id).content.caption, 'new')
  assert.equal(log.renders.length, 1)
  await bot.onReply(comment(post, '60.2', '가사가 빨라'))
  assert.equal(log.renders.length, 2)
  assert.equal(log.refines, 1)
  assert.equal(log.renders[1].lines[2].text, 'Changed')
  const now = store.getPost(post.id).content
  assert.equal(now.video.start, post.content.video.start)
  assert.equal(+(now.video.reveal - post.content.video.reveal).toFixed(2), 0.3)
})

test('트랙 릴스: 쓸 수 있는 가사가 없으면 가사 없이 만든다', async () => {
  const { reel, log } = reelSetup({ plans: [reelPlan({ show_lyrics: false, clip_start: 170 })] })
  const { bot, store } = await setup({ reel })
  await bot.onMention('<@B> 트랙 s1')
  const [post] = store.postsByStatus('draft')
  assert.deepEqual(log.renders[0].lines, [])
  assert.ok(post.content.video.start + post.content.video.duration <= 180)
})

test('가사 맞춤: 잘못 들은 단어, 반복되는 줄, 빠진 줄을 처리한다', () => {
  const say = (text, from) => text.split(' ').map((w, i) => ({ w, s: from + i * 0.4, e: from + i * 0.4 + 0.3 }))
  const out = alignLyrics(['Echo dust', 'Floating through', 'Missing words', 'Echo dust'], [...say('gold dust', 5), ...say('floating threw', 7), ...say('Echo dust', 12)])
  assert.ok(Math.abs(out[0].start - 5.1) < 0.2)
  assert.deepEqual(out.map((l) => l.start === null), [false, false, true, false])
  assert.equal(out[3].start, 12)
  const ko = alignLyrics(['너를 기다려'], [{ w: '너를기다려', s: 3, e: 4 }])
  assert.deepEqual([ko[0].start, ko[0].confidence], [3, 1])
})

test('가사에서 구간 이름과 크레딧을 뺀다', () => {
  assert.deepEqual(lyricLines('[Chorus]\nVerse 1:\nHold me\n\nCREDIT\nLyrics by oddbob\n작곡: 홍길동\nBreak my heart'), ['Hold me', 'Break my heart'])
})

test('두 번 이상 비슷하게 들리지 않은 줄만 확인 대상으로 표시한다', async () => {
  const word = (w, s) => ({ w, s, e: s + 0.4 })
  const tracks = new Tracks({ dir: '.', transcribeFn: async () => [[word('alpha', 10), word('bravo', 14)], [word('alpha', 10.1), word('bravo', 16)]] })
  const full = { audio: 'a', lines: [{ text: 'alpha', start: 10, end: 11, confidence: 1 }, { text: 'bravo', start: 12, end: 13, confidence: 1 }, { text: 'zulu', start: null, end: null, confidence: 0 }] }
  const out = await tracks.refine({ ...full, lines: full.lines.slice(0, 2) }, 0, 1)
  assert.deepEqual(out.map((l) => l.sure), [true, false])
  assert.equal(out[1].start, 14)
})

test('긴 가사는 화면 폭 안에서 두 줄로 나눈다', () => {
  const fonts = fontSet([path.join(ROOT, 'assets/fonts')])
  for (const text of ['Echo dust', 'Will we outburn all the dark and leave this hell behind?', '너를 처음 만났던 그 겨울의 하얀 거리에서']) {
    const { rows, size } = fitLine(text, fonts)
    assert.equal(rows.join(' '), text)
    assert.ok(rows.length <= 2 && rows.every((r) => fonts.width(r, size) <= 941), text)
  }
})

test('커버가 밝거나 어두워도 글씨와 바탕의 대비를 지킨다', async () => {
  for (const background of ['#ffffff', '#000000', '#ff2060', '#f5e400']) {
    const cover = await sharp({ create: { width: 200, height: 200, channels: 3, background } }).png().toBuffer()
    const { ink, dark } = await palette(cover)
    assert.ok(contrast(ink, dark) > 7, background)
  }
})

test('Instagram: 영상은 릴스로 올린다', async () => {
  const { store } = await setup()
  const posts = []
  const fetchFn = async (url, { method, body }) => {
    if (method === 'POST') posts.push(Object.fromEntries(body))
    return new Response(JSON.stringify(url.includes('status_code') ? { status_code: 'FINISHED' } : { id: '1', user_id: '9' }))
  }
  const ig = new Instagram({ token: 'T', version: 'v27.0', store, fetchFn, delays: [0] })
  await ig.publish({ caption: 'c', video: { url: 'https://v', coverMs: 9000 }, aiGenerated: false })
  assert.deepEqual([posts[0].media_type, posts[0].video_url, posts[0].thumb_offset, posts[0].is_ai_generated], ['REELS', 'https://v', '9000', undefined])
})

test('디자인 문서의 잘못된 값은 문서 이름과 함께 알려 준다', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'design-'))
  await fs.cp(path.join(ROOT, 'content-design'), dir, { recursive: true })
  const file = path.join(dir, 'track-reel.md')
  await fs.writeFile(file, (await fs.readFile(file, 'utf8')).replace('daily: 1', 'daily: 많이'))
  assert.throws(() => loadDesign(dir), /track-reel\.md: daily/)
})

// ── 중복 검수 ──────────────────────────────────────────────

const igPost = (id, caption) => ({ id, caption, permalink: `https://instagram.com/p/${id}`, timestamp: '2026-11-02T01:00:00+0000' })
const judgeBy = (title, verdict, match = 'P1') => async ({ drafts }) => drafts.map((d) => (d.title === title
  ? { draft: d.id, verdict, match_ids: [match], reason: '같은 뉴스' } : { draft: d.id, verdict: 'clear', match_ids: [], reason: '' }))
const controls = (calls) => calls.filter((c) => c.name === 'post' && c.blocks).at(-1)

test('검수: 봇이 고른 소재가 중복이면 이미지를 만들기 전에 다른 소재로 바꾼다', async () => {
  const asked = []
  const propose = async ({ count, recentTitles }) => (asked.push({ count, recentTitles }), asked.length === 1 ? [draft('A'), draft('B'), draft('C')] : [draft('D')])
  const { bot, store, prompts } = await setup({ propose, posts: async () => [igPost('1', '예전에 손으로 올린 글')], judge: judgeBy('B', 'duplicate') })
  await bot.runDaily('2026-12-14')
  assert.deepEqual(store.postsByStatus('draft').map((p) => p.content.title), ['A', 'C', 'D'])
  assert.equal(prompts.length, 3)
  assert.ok(asked[0].recentTitles.includes('예전에 손으로 올린 글'))
  assert.equal(asked[1].count, 1)
  assert.ok(asked[1].recentTitles.includes('B'))
})

test('검수: 다시 찾아도 중복이면 만들지 않고 이유를 알린다', async () => {
  const propose = async ({ count }) => ['A', 'B', 'B'].slice(-count).map(draft)
  const { bot, store, calls } = await setup({ propose, posts: async () => [igPost('1', '옛글')], judge: judgeBy('B', 'duplicate') })
  await bot.runDaily('2026-12-14')
  assert.equal(store.postsByStatus('draft').length, 1)
  assert.match(calls.at(-1).text, /2개를 만들지 않았습니다: B ↔ 옛글/)
})

test('검수: 사람이 요청한 주제는 만들되 비슷한 게시물의 링크를 보여 준다', async () => {
  const { bot, store, calls } = await setup({ posts: async () => [igPost('1', '옛글')], judge: judgeBy('소재1', 'duplicate') })
  await bot.onMention('<@B> 이미지 옛글 이야기')
  assert.equal(store.postsByStatus('draft').length, 1)
  const shown = JSON.stringify(controls(calls).blocks)
  assert.match(shown, /이미 다룬 내용이에요/)
  assert.match(shown, /instagram\.com\/p\/1\|옛글/)
  assert.match(shown, /위 검수 결과를 확인하셨나요/)
})

test('검수: 승인할 때 그사이 올라온 중복 게시물을 찾으면 멈추고, 그래도 게시를 누르면 올린다', async () => {
  const live = []
  let verdict = 'clear'
  const judge = async ({ drafts }) => drafts.map((d) => ({ draft: d.id, verdict, match_ids: verdict === 'clear' ? [] : ['P1'], reason: '같은 내용' }))
  const { bot, store, calls, published, reviews } = await setup({ posts: async () => live, judge })
  await bot.onMention('<@B> 이미지 주제')
  const [post] = store.postsByStatus('draft')
  live.push(igPost('9', '방금 손으로 올림'))
  verdict = 'duplicate'
  await press(bot, 'approve', `${post.id}:1`)
  assert.equal(published.length, 0)
  assert.equal(store.getPost(post.id).status, 'draft')
  assert.deepEqual(reviews.at(-1).entries.map((e) => e.title), ['방금 손으로 올림'])
  assert.match(JSON.stringify(controls(calls).blocks), /approveAnyway/)
  await press(bot, 'approveAnyway', `${post.id}:1`)
  assert.equal(published.length, 1)
})

test('검수: 새로 올라온 게시물이 없으면 승인할 때 다시 묻지 않는다', async () => {
  const { bot, store, published, reviews } = await setup({ posts: async () => [igPost('1', '옛글')] })
  await bot.onMention('<@B> 이미지 주제')
  const before = reviews.length
  await press(bot, 'approve', `${store.postsByStatus('draft')[0].id}:1`)
  assert.equal(published.length, 1)
  assert.equal(reviews.length, before)
})

test('검수: 인스타나 Claude를 확인하지 못하면 초안은 만들고 게시는 멈춘다', async () => {
  for (const broken of [{ posts: async () => { throw new Error('token') } }, { posts: async () => [igPost('1', '옛글')], judge: async () => { throw new Error('down') } }]) {
    const { bot, store, calls, published } = await setup(broken)
    await bot.onMention('<@B> 이미지 주제')
    const [post] = store.postsByStatus('draft')
    assert.match(JSON.stringify(controls(calls).blocks), /token|down/)
    await press(bot, 'approve', `${post.id}:1`)
    assert.equal(published.length, 0)
    assert.equal(store.getPost(post.id).status, 'draft')
  }
})

test('검수: 동시에 승인한 비슷한 초안은 뒤의 것만 멈춘다', async () => {
  let verdict = 'clear'
  const judge = async ({ drafts }) => drafts.map((d) => ({ draft: d.id, verdict, match_ids: verdict === 'clear' ? [] : ['P1'], reason: '같은 내용' }))
  const { bot, store, published } = await setup({ judge })
  await bot.runDaily('2026-12-14')
  const [a, b] = store.postsByStatus('draft')
  verdict = 'duplicate'
  await Promise.all([press(bot, 'approve', `${a.id}:1`), press(bot, 'approve', `${b.id}:1`)])
  assert.equal(published.length, 1)
  assert.equal(store.getPost(b.id).status, 'draft')
})

test('검수: 글을 고치면 다시 검수한다', async () => {
  const { bot, store, reviews } = await setup({ revise: revision(), posts: async () => [igPost('1', '옛글')] })
  await bot.onMention('<@B> 이미지 주제')
  const before = reviews.length
  const [post] = store.postsByStatus('draft')
  await bot.onReply(comment(post, '70.1'))
  assert.equal(reviews.length, before + 1)
  assert.match(reviews.at(-1).drafts[0].caption, /새 본문/)
  assert.ok(!reviews.at(-1).entries.some((e) => e.title === post.content.title)) // 자기 자신과는 비교하지 않는다
})

test('검수: 똑같은 캡션과 함께 만든 초안의 겹침', async () => {
  const caption = '첫 탑라인이 붙는 순간을 이야기하는 조금 긴 캡션입니다 🎧'
  const { review } = await setup({ posts: async () => [igPost('1', `${caption}\n\n#송캠프`)] })
  const [same] = await review.check([{ ...draft('X'), caption }], await review.history())
  assert.equal(same.verdict, 'duplicate')
  review.ai = { review: async () => [{ draft: 'N1', verdict: 'similar', match_ids: ['N2'], reason: 'x' }, { draft: 'N2', verdict: 'similar', match_ids: ['N1'], reason: 'x' }] }
  const pair = await review.check([draft('X'), draft('Y')], await review.history())
  assert.deepEqual(pair.map((r) => r.verdict), ['clear', 'similar'])
  assert.equal(pair[1].matches[0].title, 'X')
})

test('검수: 인스타에 직접 올린 곡은 고르지 않고, 요청하면 경고한다', async () => {
  const songs = [{ ...song('s1', 'Echo Dust'), artistName: 'SABINA' }, { ...song('s2', 'Dust'), artistName: 'LUNE' }]
  const { reel, log } = reelSetup({ songs, picks: ['s2'] })
  const { bot, store } = await setup({ reel, posts: async () => [igPost('1', 'New on MUKU: "Echo Dust" by Sabina 🎧')] })
  await bot.onMention('<@B> 트랙')
  assert.deepEqual(log.offered, ['s2'])
  await bot.onMention('<@B> 트랙 Echo Dust')
  const asked = store.postsByStatus('draft').at(-1).content
  assert.deepEqual([asked.review.verdict, asked.review.matches[0].link], ['duplicate', 'https://instagram.com/p/1'])
})

test('검수: 카피가 이미 올린 내용과 같으면 렌더링하지 않고 다음 곡으로 넘어간다', async () => {
  const { reel, log } = reelSetup()
  const { bot, store } = await setup({ reel, posts: async () => [igPost('1', '옛글')], judge: judgeBy('s1 - A', 'duplicate') })
  await bot.onMention('<@B> 트랙')
  assert.equal(store.postsByStatus('draft')[0].content.track.pId, 's2')
  assert.equal(log.renders.length, 1)
})

test('Instagram: 게시 기록을 끝까지 넘겨 읽는다', async () => {
  const { store } = await setup()
  const urls = []
  const fetchFn = async (url) => {
    urls.push(new URL(url))
    if (url.includes('/me?')) return new Response(JSON.stringify({ user_id: '9' }))
    const page = { null: ['1', 'c1'], c1: ['2', 'c2'] }[new URL(url).searchParams.get('after')]
    return new Response(JSON.stringify(page ? { data: [igPost(page[0], 'x')], paging: { cursors: { after: page[1] } } } : { data: [] }))
  }
  const posts = await new Instagram({ token: 'T', version: 'v27.0', store, fetchFn }).posts()
  assert.deepEqual(posts.map((p) => p.id), ['1', '2'])
  assert.ok(urls.slice(1).every((u) => u.pathname === '/v27.0/9/media'))
})

test('이름: 부르면 김석봉으로 인사하고, 말투는 Slack 답에만 쓰도록 전달한다', async () => {
  const { bot, calls } = await setup()
  await bot.onMention('<@B>')
  assert.match(calls.at(-1).text, /신입 마케터 김석봉입니다/)
  assert.match(calls.at(-1).text, /`@김석봉 이미지 <주제>`/)
  const sent = []
  const parse = async (p) => (sent.push(p), { stop_reason: 'end_turn', content: [], parsed_output: { reviews: [] } })
  await new AI({ brand, persona, model: 'm', client: { beta: { messages: { parse } } } }).review({ spec: reviewSpec, drafts: [], entries: [] })
  assert.match(sent[0].system, /김석봉[\s\S]*캡션, 이미지와 영상 속 글, 선정 이유에는 쓰지 않는다/)
  const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'slack-manifest.json'), 'utf8'))
  assert.equal(manifest.features.bot_user.display_name, `${persona.title} ${persona.name}`)
})

test('대화: 부른 메시지의 스레드에 답하고, 결과물도 거기에 올린다', async () => {
  const { bot, store, calls, published } = await setup({ revise: revision() })
  await bot.onMention('<@B>', { ts: '500.1' })
  assert.equal(calls.filter((c) => c.name === 'post').at(-1).thread_ts, '500.1')
  await bot.onMention('<@B> 이미지 주제', { ts: '600.1' })
  assert.ok(calls.filter((c) => c.name === 'post').every((c) => ['500.1', '600.1'].includes(c.thread_ts)))
  const post = store.findByThread('C1', '600.1')
  assert.notEqual(post.headline_ts, '600.1')
  await press(bot, 'approve', `${post.id}:1`)
  assert.equal(published.length, 1)
  assert.ok(!calls.some((c) => c.name === 'update' && c.ts === '600.1')) // 사람의 메시지는 고칠 수 없다
})

test('대화: 오늘 분량은 각각 새 스레드에, 안내는 부른 스레드에 올린다', async () => {
  const { bot, store, calls } = await setup()
  await bot.onMention('<@B> 오늘', { ts: '500.1' })
  assert.equal(calls.find((c) => c.name === 'post').thread_ts, '500.1')
  assert.equal(new Set(store.postsByStatus('draft').map((p) => p.thread_ts)).size, 3)
  assert.equal(store.findByThread('C1', '500.1'), null)
})

const reactions = (calls) => calls.filter((c) => /react/.test(c.name)).map((c) => [c.name, c.emoji, c.timestamp])

test('이모지: 읽은 글에는 👀를 남기고, 작업 중에는 봇의 글에 로딩을 달았다가 실패해도 뗀다', async () => {
  const { bot, store, calls } = await setup({ propose: async () => { throw new Error('x') } })
  await bot.onMention('<@B> 이미지 주제', { ts: '500.1' })
  const own = calls.find((c) => c.name === 'post').sent
  assert.deepEqual(reactions(calls), [['react', 'eyes', '500.1'], ['react', 'loading', own], ['unreact', 'loading', own]])
  assert.deepEqual(store.entries('loading:'), [])
  await bot.onMention('<@B>', { ts: '500.2' }) // 대답만 하면 로딩은 없다
  assert.deepEqual(reactions(calls).slice(3), [['react', 'eyes', '500.2']])
})

test('이모지: 수정과 게시도 봇의 글에 표시하고, 도중에 꺼졌으면 다시 켤 때 뗀다', async () => {
  const { bot, store, calls } = await setup({ revise: revision() })
  await bot.onMention('<@B> 이미지 주제', { ts: '500.1' })
  const [post] = store.postsByStatus('draft')
  let from = calls.length
  await bot.onMention('짧게', { ts: '500.2', threadTs: '500.1', mentioned: false })
  const ack = calls.slice(from).find((c) => persona.acks.includes(c.text))
  // 태그 없이 단 댓글에는 이모지를 달지 않고, 봇 자신의 글에만 작업 중 표시를 한다
  assert.deepEqual(reactions(calls.slice(from)), [['react', 'loading', ack.sent], ['unreact', 'loading', ack.sent]])
  assert.equal(calls.at(-1).emoji, 'loading') // 버튼까지 올린 다음에 뗀다
  from = calls.length
  const { control_ts } = store.getPost(post.id)
  await press(bot, 'approve', `${post.id}:2`)
  assert.deepEqual(reactions(calls.slice(from)), [['react', 'loading', control_ts], ['unreact', 'loading', control_ts]])
  store.set('loading:9.9', { channel: 'C1', timestamp: '9.9', name: 'loading' })
  await bot.recover()
  assert.deepEqual(reactions(calls).at(-1), ['unreact', 'loading', '9.9'])
  assert.deepEqual(store.entries('loading:'), [])
  // 태그해서 부른 글에는 읽음 이모지를 단다
  from = calls.length
  await bot.onMention('<@B> 조금 더 짧게', { ts: '500.3', threadTs: '500.1' })
  assert.deepEqual(reactions(calls.slice(from))[0], ['react', 'eyes', '500.3'])
})

test('대화: 수정 요청에는 먼저 대답하고, 질문이나 잡담에는 하지 않는다', async () => {
  const answers = [revision(), revision({ action: 'answer', reply: '답' }), revision({ action: 'ignore' })]
  const { bot, store, calls } = await setup({ revise: () => answers.shift()() })
  await bot.onMention('<@B> 이미지 주제', { ts: '500.1' })
  const [post] = store.postsByStatus('draft')
  const texts = async (ts) => {
    const from = calls.length
    await bot.onReply(comment(post, ts))
    return calls.slice(from).filter((c) => c.name === 'post' && !c.blocks).map((c) => c.text)
  }
  const [ack, reply] = await texts('510.1')
  assert.ok(persona.acks.includes(ack))
  assert.equal(reply, '바꿨어요')
  assert.deepEqual(await texts('510.2'), ['답'])
  assert.deepEqual(await texts('510.3'), [])
})

test('대화: 말만 걸면 답만 하고, 종류를 말하지 않은 요청은 판단한 종류로 만든다', async () => {
  const { reel, log } = reelSetup()
  const heard = [{ action: 'chat', format: '', topic: '', reply: '넵! 김석봉입니다!' }, { action: 'create', format: 'track-reel', topic: '', reply: '릴스 만들겠습니다!' }]
  const { bot, store, calls, prompts } = await setup({ reel, converse: async () => heard.shift() })
  await bot.onMention('<@B> 야 김석봉 대답해', { ts: '500.1' })
  assert.equal(calls.find((c) => c.name === 'post').text, '넵! 김석봉입니다!')
  assert.equal(store.postsByStatus('draft').length, 0)
  await bot.onMention('<@B> 콘텐츠 하나 만들어줘', { ts: '500.2' })
  assert.equal(store.findByThread('C1', '500.2').content.format, 'track-reel')
  assert.deepEqual([prompts.length, log.renders.length], [0, 1])
})

test('오류: 설명하고, 애매할 때만 민님을 태그하며, 토큰은 가린다', async () => {
  const seen = []
  let unsure = false
  const explainError = async (a) => (seen.push(a), { text: '한도에 걸린 것 같은데요? <!channel>', unsure })
  const { bot, calls } = await setup({ explainError, propose: async () => { throw new Error('bad access_token=SECRET123 sk-ant-abcdefghijk') } })
  await bot.onMention('<@B> 이미지 주제', { ts: '500.1' })
  const said = calls.filter((c) => c.name === 'post' && c.channel === 'C1').at(-1)
  assert.equal(said.thread_ts, '500.1')
  assert.doesNotMatch(said.text + seen[0].message, /SECRET123|abcdefghijk|<!channel>|UMIN/)
  unsure = true
  await bot.onMention('<@B> 이미지 주제', { ts: '500.2' })
  assert.match(calls.filter((c) => c.name === 'post' && c.channel === 'C1').at(-1).text, /<@UMIN> 민님한테 물어볼까요\?!/)
})

test('오류: Claude를 부를 수 없어도 설명한다', async () => {
  const errors = ['Your credit balance is too low', 'weird']
  const { bot, calls } = await setup({ explainError: async () => { throw new Error('x') }, propose: async () => { throw new Error(errors.shift()) } })
  await bot.onMention('<@B> 이미지 주제', { ts: '500.1' })
  const last = () => calls.filter((c) => c.name === 'post' && c.channel === 'C1').at(-1).text
  assert.match(last(), /크레딧이 떨어진 것 같은데요\?/)
  assert.doesNotMatch(last(), /UMIN/)
  await bot.onMention('<@B> 이미지 주제', { ts: '500.2' })
  assert.match(last(), /<@UMIN> 민님한테/)
})

test('스레드: 봇이 들어간 스레드는 태그 없이 듣고, 모르는 스레드와 남의 대화는 지나친다', async () => {
  const heard = []
  const answers = [{ action: 'chat', reply: '넵!' }, { action: 'ignore', reply: '' }, { action: 'create', format: 'image-post', topic: '팁', brief: '팁 카드뉴스', reply: '만들겠습니다!' }]
  const { bot, store, calls } = await setup({ converse: async (a) => (heard.push(a), answers.shift()) })
  bot.userId = 'UBOT'
  bot.slack.conversations = { replies: async () => ({ messages: [{ ts: '500.1', user: 'U1', text: '야' }, { ts: '500.15', user: 'UBOT', text: '넵!' }, { ts: '500.2', user: 'U1', text: '오늘 점심 뭐' }] }) }
  const reply = (ts, text, threadTs = '500.1') => bot.onMention(text, { ts, threadTs, mentioned: false })
  await reply('499.2', '상관없는 말', '499.1')
  assert.equal(heard.length + calls.length, 0)
  await bot.onMention('<@UBOT> 야', { ts: '500.1' })
  await reply('500.2', '오늘 점심 뭐')
  assert.deepEqual(heard[1].conversation.map((m) => m.from), ['팀', '너'])
  assert.equal(heard[1].mentioned, false)
  assert.equal(calls.filter((c) => c.name === 'post').length, 1)
  await reply('500.3', '트랙 말고 팁으로 해줘') // 태그가 없으면 첫 단어를 명령으로 보지 않는다
  await reply('500.3', '트랙 말고 팁으로 해줘') // Slack 재전송
  assert.equal(heard.length, 3)
  assert.equal(store.findByThread('C1', '500.1').content.format, 'image-post')
})

test('스레드: 만드는 동안 달린 답글은 기다렸다가 그 초안의 수정으로 처리한다', async () => {
  let release
  const gate = new Promise((r) => { release = r })
  const { bot, store } = await setup({ revise: revision(), propose: async () => (await gate, [draft('소재')]) })
  const making = bot.onMention('<@B> 이미지 주제', { ts: '500.1' })
  await new Promise((r) => setTimeout(r, 20))
  const edit = bot.onMention('캡션 짧게', { ts: '500.2', threadTs: '500.1', mentioned: false })
  release()
  await Promise.all([making, edit])
  const post = store.findByThread('C1', '500.1')
  assert.deepEqual([post.version, post.content.caption], [2, '새 본문'])
})

test('Slack 파일: 스레드에 보일 때까지 기다리고, 끝내 안 보이면 오류로 알린다', async () => {
  const { bot } = await setup()
  const states = [{}, { shares: { private: { C1: [{}] } } }]
  bot.slack.files.info = async () => ({ file: states.length > 1 ? states.shift() : states[0] })
  await bot.waitShared(['F1'], 'C1', { tries: 3, pause: 1 })
  await assert.rejects(bot.waitShared(['F1'], 'C2', { tries: 2, pause: 1 }), /스레드에 나타나지 않았습니다/)
})

test('캡션: 결과물 아래에 따로 올리고, 새 버전이 나와도 지우지 않는다', async () => {
  const { bot, store, calls } = await setup({ revise: revision() })
  await bot.onMention('<@B> 이미지 주제', { ts: '500.1' })
  const order = calls.map((c) => (c.name === 'upload' ? '파일' : /인스타 캡션/.test(c.text) ? '캡션' : c.blocks?.some((b) => b.type === 'actions') ? '버튼' : '')).filter(Boolean)
  assert.deepEqual(order, ['파일', '캡션', '버튼'])
  await bot.onReply(comment(store.postsByStatus('draft')[0], '500.2'))
  const captions = calls.filter((c) => c.name === 'post' && /인스타 캡션/.test(c.text))
  assert.deepEqual(captions.map((c) => c.blocks[1].elements[0].elements[0].text), ['본문\n\n#송캠프', '새 본문\n\n#새태그'])
  assert.equal(calls.filter((c) => c.name === 'update' && c.blocks).length, 1) // 닫은 것은 옛 버튼 하나뿐
})

test('트랙 릴스: 스레드에서 다른 곡으로 바꾸고, 버린 곡은 다시 고르지 않는다', async () => {
  const { reel, log } = reelSetup({ songs: [song('s1'), song('s2'), song('s3')], picks: ['s2', 's3'], revisions: [reelPlan({ action: 'swap', reply: '찾아오겠습니다!', swap_request: '연말 분위기' }), reelPlan({ action: 'swap', swap_song: 's1' })] })
  const { bot, store, calls } = await setup({ reel })
  await bot.onMention('<@B> 트랙 s1', { ts: '500.1' })
  const edit = (ts) => bot.onMention('바꿔줘', { ts, threadTs: '500.1', mentioned: false })
  await edit('500.2')
  const post = store.findByThread('C1', '500.1')
  assert.deepEqual([post.version, post.content.track.pId, log.request], [2, 's2', '연말 분위기'])
  assert.deepEqual(log.offered, ['s2', 's3'])
  assert.ok(calls.some((c) => c.text === '찾아오겠습니다!'))
  assert.match(calls.filter((c) => c.name === 'update').at(-1).text, /s2 - A/) // 머리글의 곡 이름도 바뀐다
  assert.deepEqual(store.usedTracks().sort(), ['s1', 's2'])
  await edit('500.3')
  assert.equal(store.findByThread('C1', '500.1').content.track.pId, 's1')
})

test('색: 같은 계열이면 글씨를 희게, muted면 배경 색을 뺀다', async () => {
  const cover = await sharp({ create: { width: 200, height: 200, channels: 3, background: '#6a3fd0' } }).png().toBuffer()
  const auto = await palette(cover)
  assert.equal(auto.mono, true)
  assert.ok(Math.min(...auto.ink) > 235 && auto.saturation < 1)
  const muted = await palette(cover, 'muted')
  assert.ok(muted.saturation < auto.saturation && Math.max(...muted.dark) - Math.min(...muted.dark) < 5)
})

test('DM: 오류와 게시 여부 확인은 그 자리의 링크와 함께 담당자에게 보내고, DM이 실패해도 이어서 한다', async () => {
  const uncertain = Object.assign(new Error('응답 없음'), { uncertain: true })
  const { bot, store, calls } = await setup({ revise: async () => { throw new Error('수정 실패') }, publish: async () => { throw uncertain } })
  const dms = () => calls.filter((c) => c.name === 'post' && c.channel === 'UMIN')
  await bot.onMention('<@B> 이미지 주제', { ts: '500.1' })
  assert.equal(dms().length, 0)
  const [post] = store.postsByStatus('draft')
  await bot.onReply(comment(post, '500.2'))
  const said = calls.find((c) => c.channel === 'C1' && /오류 원문/.test(c.text ?? ''))
  assert.match(dms()[0].text, /수정 실패/)
  assert.ok(dms()[0].text.includes(`https://slack/${said.sent}|`))
  await press(bot, 'approve', `${post.id}:1`)
  assert.equal(dms().length, 2)
  assert.ok(dms()[1].text.includes(`https://slack/${store.getPost(post.id).control_ts}|`))
  const postMessage = bot.slack.chat.postMessage
  bot.slack.chat.postMessage = async (a) => { if (a.channel === 'UMIN') throw new Error('x'); return postMessage(a) }
  await bot.onReply(comment(post, '500.3'))
  assert.equal(dms().length, 2)
})

const canvasSlide = (html, extra) => ({ headline: '제목', subtext: '', alt: '설명', background: '#2733C4', ink: '#FFFFFF', html, ...extra })
const title = '<h1 style="position:absolute;left:72px;top:60px;font-size:120px">제목</h1>'

test('디자인: 커버를 넣어 그리고, 잘림·겹침·빠진 제목을 찾고, 외부 주소와 스크립트는 막는다', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-'))
  const cover = path.join(dir, 'cover')
  await sharp({ create: { width: 300, height: 300, channels: 3, background: '#00ff00' } }).png().toFile(cover)
  const at = (x, y, text, size = 40) => `<p style="position:absolute;left:${x}px;top:${y}px;font-size:${size}px;white-space:nowrap">${text}</p>`
  const [good, bad, hostile] = await renderSlides([
    canvasSlide(`${title}<img src="cover:s1" width="500" height="500" style="position:absolute;left:72px;top:400px">`),
    canvasSlide(at(900, 300, '화면 밖으로 나가는 긴 글자') + at(80, 600, '겹치는 글') + at(90, 610, '또 겹침') + at(80, 800, '작다', 18) + at(80, 1240, '로고')),
    canvasSlide(`${title}<script>document.body.innerHTML=''</script><img src="file:///etc/hosts"><img src="https://example.com/x.png">`),
  ], { 'cover:s1': cover })
  assert.deepEqual(good.issues, [])
  const { data, info } = await sharp(good.jpeg).raw().toBuffer({ resolveWithObject: true })
  assert.deepEqual([info.width, info.height], [1080, 1350])
  const px = (600 * 1080 + 300) * 3
  assert.ok(data[px] < 40 && data[px + 1] > 220)
  for (const word of ['밖으로', '겹친다', '너무 작다', '로고', '제목 "제목"']) assert.ok(bad.issues.some((i) => i.includes(word)), word)
  assert.deepEqual(hostile.issues, ['불러오지 못한 이미지가 있다'])
})

function designSetup({ fixes = [], revision: edit } = {}) {
  const log = { rendered: [] }
  const catalog = [{ pId: 's1', title: '곡', artistName: 'A', coverImageUrl: 'https://cdn.muku.xyz/a.jpg' }]
  const ai = {
    planPosts: async (a) => (log.plan = a, Array.from({ length: a.count }, (_, i) => ({ title: `신곡 ${i}`, angle: '이유', note: '확인', sources: [], track_ids: ['s1', '없는 곡'], caption: `본문 ${i}`, hashtags: ['무쿠'], slides: [{ headline: '제목', subtext: '', alt: '설명', visual: '커버' }] }))),
    designSlides: async (a) => (log.images = a.images, [{ background: '#2733C4', ink: '#FFFFFF', html: '처음' }]),
    checkSlides: async () => fixes.shift() ?? [],
    reviseSlides: async () => edit,
  }
  const reel = ({ dir, review, store }) => new DesignPost({
    spec: designSpec, brand, ai, review, dir, store, collect: async () => (log.news = true, []),
    tracks: { list: async () => catalog, cover: async () => '/cover' },
    render: async (slides) => (log.rendered.push(slides.map((s) => s.html)), slides.map((s) => ({ jpeg: Buffer.from(s.html), issues: s.html === '처음' ? ['글자가 겹친다'] : [] }))),
  })
  return { reel, log }
}

test('이미지 디자인: MUKU 곡으로 만들고, 화면을 보고 고친 것만 다시 그린다', async () => {
  const { reel, log } = designSetup({ fixes: [[{ slide: 1, background: '#000000', ink: '#FFFFFF', html: '고침' }]] })
  const { bot, store } = await setup({ reel })
  await bot.generate([{ format: bot.formats[0], count: 1 }], { runDate: '2026-12-15' })
  const { content } = store.postsByStatus('draft')[0]
  assert.equal(log.news, undefined) // 주제가 없으면 뉴스를 찾지 않는다
  assert.deepEqual(log.images, { 'cover:s1': '/cover' })
  assert.deepEqual(log.rendered, [['처음'], ['고침']])
  assert.deepEqual([content.slides[0].html, content.slides[0].issues, content.sources], ['고침', [], ['https://muku.xyz/music/s1']])
  assert.match(content.angle, /확인할 점: 확인/)
})

test('이미지 디자인: 끝내 못 고친 문제는 알리고, 캡션만 바꾸면 다시 그리지 않으며, 첨부 사진을 쓴다', async () => {
  const same = { source_slide: 1, headline: '제목', subtext: '', alt: '설명', background: '#000000', ink: '#FFFFFF', html: '' }
  const edit = { action: 'revise', reply: '네', restore_version: 0, track_ids: [], caption: '새 본문', hashtags: [], slides: [same] }
  const { reel, log } = designSetup({ revision: edit })
  const { bot, store, calls } = await setup({ reel })
  await bot.onMention('<@B> 이미지 연말', { ts: '500.1' })
  assert.equal(log.plan.topic, '연말')
  assert.ok(calls.some((c) => /글자가 겹친다/.test(c.initial_comment ?? '')))
  const [post] = store.postsByStatus('draft')
  await bot.onReply(comment(post, '500.2'))
  assert.equal(log.rendered.length, 1)
  assert.equal(store.getPost(post.id).content.caption, '새 본문')
  edit.slides = [{ ...same, html: '사진' }]
  await bot.onReply({ ...comment(post, '500.3'), files: [{ mimetype: 'image/png', url_private: 'x' }] })
  const { content } = store.getPost(post.id)
  assert.equal(content.photos.length, 1)
  assert.deepEqual([content.slides[0].html, content.slides[0].background], ['사진', '#000000'])
})

test('구글 드라이브: 서비스 계정으로 폴더를 훑고, 목록에 있는 이미지만 받는다', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'drive-'))
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  const keyFile = path.join(dir, 'key.json')
  await fs.writeFile(keyFile, JSON.stringify({ client_email: 'bot@p.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }))
  const seen = []
  const json = (v, status = 200) => new Response(JSON.stringify(v), { status })
  const fetch = async (url, opt = {}) => {
    seen.push(String(url))
    if (String(url).includes('oauth2')) return json({ access_token: 't', expires_in: 3600 })
    assert.equal(opt.headers.authorization, 'Bearer t')
    const u = new URL(url)
    if (u.pathname.endsWith('/files/img1')) return new Response('JPEG')
    const parent = u.searchParams.get('q').match(/'(.+?)'/)[1]
    return json({ files: parent === 'root1'
      ? [{ id: 'sub', name: '아티스트', mimeType: 'application/vnd.google-apps.folder' }, { id: 'doc', name: '메모', mimeType: 'application/vnd.google-apps.document' }]
      : [{ id: 'img1', name: 'leon.jpg', mimeType: 'image/jpeg', modifiedTime: '2026-12-01T00:00:00Z', description: '프로필', imageMediaMetadata: { width: 800, height: 1000 } }] })
  }
  const drive = new Drive({ keyFile, folderId: folderIdOf('https://drive.google.com/drive/folders/root1?usp=sharing'), dir, fetch })
  const files = await drive.list()
  assert.deepEqual(files.map((f) => f.path), ['아티스트/leon.jpg'])
  assert.equal(assetList(files), 'drive:img1 | 아티스트/leon.jpg | 800×1000 | 프로필')
  const file = await drive.file('img1')
  assert.equal(await fs.readFile(file, 'utf8'), 'JPEG')
  await drive.file('img1')
  assert.equal(seen.filter((u) => u.includes('alt=media')).length, 1) // 두 번째는 받아 둔 파일을 쓴다
  await assert.rejects(drive.file('other'), /없는 파일/)
  assert.equal(seen.filter((u) => u.includes('oauth2')).length, 1)
})

test('이미지 디자인: 고른 드라이브 에셋을 그림에 넣고, 목록에 없는 id는 버린다', async () => {
  const { reel, log } = designSetup({ fixes: [] })
  const drive = { configured: true, list: async () => [{ id: 'img1', path: '무드/밤.jpg', description: '' }], file: async (id) => `/drive/${id}` }
  const post = reel({ dir: os.tmpdir(), review: { history: async () => ({}), recent: () => [], check: async (c) => c.map(() => ({ verdict: 'clear', matches: [] })) }, store: { records: () => [] } })
  post.drive = drive
  const plan = post.ai.planPosts
  post.ai.planPosts = async (a) => (await plan(a)).map((p) => ({ ...p, asset_ids: ['drive:img1', 'nope'] }))
  const { contents } = await post.create({ count: 1, date: '2026-12-15' })
  assert.deepEqual(log.plan.assets.map((a) => a.id), ['img1'])
  assert.deepEqual(contents[0].assets, [{ id: 'img1', path: '무드/밤.jpg', description: '' }])
  assert.equal(log.images['drive:img1'], '/drive/img1')
  assert.match(contents[0].angle, /쓴 드라이브 에셋: 무드\/밤.jpg/)
})

test('대화: 할 일이 없는 말에는 이모지만 달거나 짧게 답한다', async () => {
  const answers = [revision({ action: 'answer', reply: '', reaction: ':pray:' }), revision({ action: 'ignore', reaction: 'clap' })]
  const heard = [{ action: 'chat', reply: '', reaction: 'raised_hands' }, { action: 'chat', reply: '넵!', reaction: '나쁜 이름' }]
  const { bot, store, calls } = await setup({ revise: () => answers.shift()(), converse: async () => heard.shift() })
  await bot.onMention('<@B> 이미지 주제', { ts: '500.1' })
  const [post] = store.postsByStatus('draft')
  const from = calls.length
  await bot.onReply(comment(post, '510.1'))
  await bot.onReply(comment(post, '510.2'))
  await bot.onMention('<@B> 고마워', { ts: '600.1' })
  await bot.onMention('<@B> 수고', { ts: '600.2' })
  const after = calls.slice(from)
  assert.deepEqual(after.filter((c) => c.name === 'react' && c.emoji !== 'eyes').map((c) => [c.timestamp, c.emoji]), [['510.1', 'pray'], ['510.2', 'clap'], ['600.1', 'raised_hands']])
  assert.deepEqual(after.filter((c) => c.name === 'post').map((c) => c.text), ['넵!'])
  assert.equal(store.getPost(post.id).version, 1)
})

test('기억: 기억하라고 한 것은 적어 두고 다음 호출에 보이며, 잊으라고 하면 지운다', async () => {
  const heard = [
    { action: 'chat', reply: '넵! 기억하겠습니다!', reaction: '', remember: '캡션에 느낌표를 줄인다', forget: [] },
    { action: 'chat', reply: '넵!', reaction: '', remember: '금요일에는 공감 콘텐츠를 낸다', forget: [] },
    { action: 'chat', reply: '잊었습니다!', reaction: '', remember: '', forget: [1] },
  ]
  const { bot, store } = await setup({ converse: async () => heard.shift() })
  await bot.onMention('<@B> 앞으로 캡션에 느낌표 줄여, 기억해', { ts: '700.1' })
  await bot.onMention('<@B> 금요일엔 공감 콘텐츠, 메모해 둬', { ts: '700.2' })
  assert.deepEqual(bot.memories().map((m) => m.text), ['캡션에 느낌표를 줄인다', '금요일에는 공감 콘텐츠를 낸다'])
  await bot.onMention('<@B> 1번은 잊어', { ts: '700.3' })
  assert.deepEqual(store.get('memory').map((m) => m.text), ['금요일에는 공감 콘텐츠를 낸다'])
  const seen = []
  const ai = new AI({ brand, persona, model: 'm', memory: () => store.get('memory'), client: { beta: { messages: { parse: async (a) => (seen.push(a.system), { parsed_output: { action: 'chat', format: '', topic: '', brief: '', reply: '네', reaction: '', remember: '', forget: [] }, content: [], stop_reason: 'end_turn' }) } } } })
  await ai.converse({ request: '뭐 기억해?', formats: [], help: '', conversation: [] })
  assert.match(seen[0], /<team_memory>\n1\. 금요일에는 공감 콘텐츠를 낸다/)
})

test('답하는 시간: 글이 올라온 때부터 정한 범위 안에서 기다리고, 이미 지났으면 바로 한다', async () => {
  const { bot } = await setup({})
  const waited = []
  bot.wait = async (ms) => waited.push(ms)
  const now = Date.now()
  await bot.pause(String(now / 1000), 10, 45)
  await bot.pause(String((now - 120_000) / 1000), 10, 45)
  await bot.pause(undefined, 10, 45)
  assert.equal(waited.length, 1)
  assert.ok(waited[0] > 9_000 && waited[0] <= 45_000)
})

test('이모지: 읽음 표시는 목록에서 랜덤으로, 반응은 최근 것을 기억해 Claude에게 알려 준다', async () => {
  assert.ok(persona.readEmojis.length > 3 && persona.reactionEmojis.includes('100'))
  const { bot, calls } = await setup({})
  bot.persona = { ...persona, readEmojis: ['white_check_mark', 'ok_hand'] }
  await bot.markRead('C1', '1.1')
  assert.ok(['white_check_mark', 'ok_hand'].includes(calls.at(-1).emoji))
  await bot.react('C1', '1.1', 'fire')
  await bot.react('C1', '1.2', ':muscle:')
  assert.deepEqual(bot.recentReactions, ['muscle', 'fire'])
  const seen = []
  const ai = new AI({ brand, persona, model: 'm', recentReactions: () => bot.recentReactions, client: { beta: { messages: { parse: async (a) => (seen.push(a.system), { parsed_output: { action: 'chat', format: '', topic: '', brief: '', reply: '', reaction: 'clap', remember: '', forget: [] }, content: [], stop_reason: 'end_turn' }) } } } })
  await ai.converse({ request: '굿', formats: [], help: '', conversation: [] })
  assert.match(seen[0], /reaction은 이 중에서 고른다: muscle, clap/)
  assert.match(seen[0], /최근에 단 이모지\(되도록 피한다\): muscle, fire/)
})

test('유행어: 정한 확률에 걸린 답에서만 목록을 보여 주고, 나머지는 쓰지 말라고 한다', async () => {
  assert.ok(persona.slangRate > 0 && persona.slangRate <= 0.1 && persona.slang.length > 5)
  const seen = []
  const rolls = [0.01, 0.5]
  const client = { beta: { messages: { parse: async (a) => (seen.push(a.system), { parsed_output: { action: 'chat', format: '', topic: '', brief: '', reply: '', reaction: '', remember: '', forget: [] }, content: [], stop_reason: 'end_turn' }) } } }
  const ai = new AI({ brand, persona, model: 'm', random: () => rolls.shift(), client })
  await ai.converse({ request: '안녕', formats: [], help: '', conversation: [] })
  await ai.converse({ request: '안녕', formats: [], help: '', conversation: [] })
  assert.match(seen[0], /어설프게 섞어 본다[\s\S]*- 야르/)
  assert.match(seen[1], /유행어를 쓰지 않는다/)
  assert.doesNotMatch(seen[1], /- 야르/)
})

test('능글맞음: 정한 확률에 걸린 답에서만 하라고 한다', async () => {
  assert.ok(persona.cheekyRate > 0 && persona.cheekyRate <= 0.05)
  const seen = []
  const rolls = [0.9, 0.01, 0.9, 0.9]
  const client = { beta: { messages: { parse: async (a) => (seen.push(a.system), { parsed_output: { action: 'chat', format: '', topic: '', brief: '', reply: '', reaction: '', remember: '', forget: [] }, content: [], stop_reason: 'end_turn' }) } } }
  const ai = new AI({ brand, persona, model: 'm', random: () => rolls.shift(), client })
  await ai.converse({ request: '안녕', formats: [], help: '', conversation: [] })
  await ai.converse({ request: '안녕', formats: [], help: '', conversation: [] })
  assert.match(seen[0], /살짝 능글맞게 한다/)
  assert.match(seen[1], /능글맞게 굴지 않는다/)
})

test('대화: 만들 종류를 못 정하면 만든다고 하지 않고, 정했으면 답에 loading을 단다', async () => {
  const heard = [{ action: 'create', format: '', topic: '트리', brief: '', reply: '만들어 볼게요', reaction: '', remember: '', forget: [] }]
  const { bot, calls } = await setup({ converse: async () => heard.shift() })
  await bot.onMention('<@B> 트리 아이콘 뽑아봐', { ts: '800.1' })
  const posts = calls.filter((c) => c.name === 'post')
  assert.equal(posts.length, 1)
  assert.match(posts[0].text, /잘 모르겠어요/)
  assert.doesNotMatch(posts[0].text, /만들어 볼게요/)
  const seen = []
  const ai = new AI({ brand, persona, model: 'm', client: { beta: { messages: { parse: async (a) => (seen.push(a.output_config.format), { parsed_output: {}, content: [], stop_reason: 'end_turn' }) } } } })
  await ai.converse({ request: 'x', formats: [{ id: 'image-post', kind: 'design', name: '이미지' }], help: '', conversation: [] })
  assert.match(JSON.stringify(seen[0]), /"enum":\["image-post",""\]/)
})

test('자유 디자인: 부탁한 것을 그대로 그리고, 게시 버튼과 캡션 없이 파일만 올리며, 댓글로 고친다', async () => {
  const freeSpec = specs.find((x) => x.kind === 'free')
  const log = { renders: [] }
  const ai = {
    freeDesign: async (a) => (log.request = a.request, { title: '트리 아이콘', angle: '그려 봤어요', images: [{ width: 1024, height: 1024, background: 'transparent', html: '<svg/>', alt: '트리' }] }),
    checkFree: async () => [],
    reviseFree: async () => ({ action: 'revise', reply: '바꿨어요', reaction: '', remember: '', forget: [], restore_version: 0, title: '트리 아이콘', images: [{ source_image: 1, width: 1024, height: 1024, background: '#FFFFFF', html: '<svg id=2/>', alt: '트리' }] }),
  }
  const pic = await sharp({ create: { width: 8, height: 8, channels: 4, background: '#00ff00' } }).png().toBuffer()
  const render = async (slides, images, opts) => (log.renders.push(opts), slides.map((x) => ({ issues: [], jpeg: pic, ...(x.background === 'transparent' && { png: pic }) })))
  const { bot, store, calls } = await setup({ reel: ({ dir }) => new FreeDesign({ spec: freeSpec, ai, dir, render }) })
  await bot.onMention('<@B> 그림 크리스마스 트리 아이콘', { ts: '900.1' })
  assert.equal(log.request, '크리스마스 트리 아이콘')
  const post = store.findByThread('C1', '900.1')
  assert.match(post.content.slides[0].file, /\.png$/)
  assert.deepEqual(log.renders[0], { free: true })
  const after = calls.filter((c) => c.thread_ts === '900.1')
  assert.ok(after.some((c) => c.name === 'upload'))
  assert.ok(!after.some((c) => /인스타 캡션/.test(c.text ?? '')))
  assert.ok(!JSON.stringify(after).includes('approve'))
  await bot.onReply(comment(post, '900.2', '배경 흰색으로'))
  const next = store.getPost(post.id)
  assert.equal(next.version, 2)
  assert.match(next.content.slides[0].file, /\.jpg$/)
})

test('연결이 끊긴 사이에 남의 스레드에서 부른 글을 다시 찾아 답하고, 이미 답한 글은 건너뛴다', async () => {
  const heard = []
  const { bot } = await setup({ converse: async (a) => (heard.push(a), { action: 'chat', reply: '넵!' }) })
  bot.userId = 'UBOT'
  const replies = [
    { ts: '600.1', user: 'U2', text: '업로드 완료' },
    { ts: '600.2', user: 'U1', text: '컵스가 뭐예요' },
    { ts: '600.3', user: 'U1', text: '<@UBOT> 마지막 이미지 모션으로 만들어봐' },
    { ts: '600.4', user: 'U2', text: '해봐임마' },
  ]
  bot.slack.conversations = {
    history: async () => ({ messages: [{ ts: '600.1', user: 'U2', text: '업로드 완료', reply_count: 3, latest_reply: '600.4' }, { ts: '400.1', user: 'U1', text: '<@UBOT> 옛날 글' }] }),
    replies: async ({ oldest }) => ({ messages: replies.filter((r) => r.ts === '600.1' || Number(r.ts) > Number(oldest)) }),
  }
  assert.equal(await bot.catchUp(599), 3)
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(heard.length, 1) // 태그한 글에만 답하고, 봇이 없던 스레드의 잡담은 지나친다
  assert.match(heard[0].request, /모션/)
  await bot.catchUp(599)
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(heard.length, 1)
})
