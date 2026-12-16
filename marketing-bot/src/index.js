import fs from 'node:fs'
import path from 'node:path'
import { App } from '@slack/bolt'
import { Cron } from 'croner'
import { AI } from './ai.js'
import { Bot, kstDate } from './bot.js'
import { loadConfig, ROOT } from './config.js'
import { loadDesign } from './design.js'
import { DesignPost } from './formats/design-post.js'
import { FreeDesign } from './formats/free-design.js'
import { FreeVideo } from './formats/free-video.js'
import { Materials } from './materials.js'
import { SuperMatch } from './supermatch.js'
import { Drive } from './drive.js'
import { ImagePost } from './formats/image-post.js'
import { TrackReel } from './formats/track-reel.js'
import { Images } from './images.js'
import { Higgsfield } from './higgsfield.js'
import { Instagram } from './instagram.js'
import { MediaServer } from './media-server.js'
import { fontSet } from './reel.js'
import { Review } from './review.js'
import { Store } from './store.js'
import { Tracks } from './tracks.js'

const CATCH_UP_MS = 2 * 3600_000

const config = loadConfig()
const design = loadDesign(path.join(ROOT, 'content-design'))
const { brand } = design
const mediaDir = path.join(config.dataDir, 'media')
fs.mkdirSync(mediaDir, { recursive: true })

const store = new Store(path.join(config.dataDir, 'bot.db'))
const instagram = new Instagram({ token: config.igToken, version: config.igVersion, store })
const media = new MediaServer({ baseUrl: config.publicBaseUrl })
const app = new App({ token: config.slackBotToken, appToken: config.slackAppToken, socketMode: true })

// 봇 토큰이 다른 호스트로 나가지 않도록 Slack 파일 주소만 받는다.
async function download(url) {
  if (!/(^|\.)slack\.com$/.test(new URL(url).hostname)) throw new Error('Slack에 올린 이미지만 사용할 수 있습니다')
  const res = await fetch(url, { headers: { authorization: `Bearer ${config.slackBotToken}` }, signal: AbortSignal.timeout(30_000) })
  if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) throw new Error('첨부 이미지를 내려받지 못했습니다')
  return Buffer.from(await res.arrayBuffer())
}

const ai = new AI({ apiKey: config.anthropicKey, model: config.claudeModel, brand, persona: design.persona, memory: () => store.get('memory') ?? [], recentReactions: () => bot.recentReactions ?? [] })
const review = new Review({ spec: design.review, ai, store, instagram })
const images = new Images({ apiKey: config.geminiKey, model: config.imageModel, brand, dir: mediaDir })
const drive = new Drive({ keyFile: config.googleKeyFile, folderId: config.driveFolderId, dir: path.join(config.dataDir, 'drive') })
const tracks = new Tracks({ api: config.musicApi, dir: path.join(config.dataDir, 'tracks'), python: config.python, model: config.whisperModel })
const fonts = fontSet([path.join(ROOT, 'assets/fonts'), path.join(config.dataDir, 'fonts')])
const higgsfield = new Higgsfield({ keyId: config.hfKeyId, secret: config.hfSecret, dailyLimit: config.hfDailyLimit, store, today: () => kstDate(), dir: path.join(config.dataDir, 'materials') })
const materials = new Materials({ supermatch: new SuperMatch(), dir: path.join(config.dataDir, 'materials'), drive, higgsfield, plan: (args) => ai.planGenerations(args) })
const makeFormat = {
  design: (spec) => new DesignPost({ spec, brand, ai, tracks, store, review, dir: mediaDir, drive }),
  free: (spec) => new FreeDesign({ spec, ai, dir: mediaDir, drive, materials }),
  'free-video': (spec) => new FreeVideo({ spec, ai, dir: mediaDir, fonts, materials, drive }),
  image: (spec) => new ImagePost({ spec, brand, ai, images, review }),
  'track-reel': (spec) => new TrackReel({ spec, ai, tracks, store, review, dir: mediaDir, fonts }),
}

const bot = new Bot({
  config, persona: design.persona, ai, store, review, instagram, media, mediaDir, download, attachDir: path.join(config.dataDir, 'attachments'),
  slack: app.client,
  formats: design.formats.map((spec) => makeFormat[spec.kind](spec)),
})

// 스레드의 글은 태그가 있든 없든 여기서, 채널에서 새로 부른 말은 app_mention에서 받는다.
app.event('message', async ({ event, context }) => {
  const human = !event.bot_id && (!event.subtype || event.subtype === 'file_share')
  if (!human || event.channel !== config.channel || !event.thread_ts || event.thread_ts === event.ts) return
  const text = event.text || ''
  await bot.onMention(text, { ts: event.ts, threadTs: event.thread_ts, files: event.files, mentioned: text.includes(`<@${context.botUserId}>`) })
})

app.event('app_mention', async ({ event }) => {
  if (event.channel !== config.channel || event.bot_id || event.thread_ts) return
  await bot.onMention(event.text, { ts: event.ts })
})

app.action(/^(approve|approveAnyway|reject|reopen|confirmPublished)$/, async ({ ack, action, body }) => {
  await ack()
  await bot.onButton({ action: action.action_id, value: action.value, user: body.user.id })
})

// 스레드에 남길 자리가 없는 오류. 원문에는 키가 섞일 수 있어 DM에는 무슨 일을 하다 났는지만 적는다.
const report = (doing) => async (err) => {
  console.error(doing, err)
  await bot.alert(`${doing} 자세한 내용은 봇 로그에 있습니다!`)
}
app.error(report('Slack 메시지를 처리하다가 문제가 생겼습니다!'))
process.on('uncaughtException', async (err) => { // unhandledRejection도 여기로 온다
  await report('예상하지 못한 오류로 제가 꺼졌습니다! 다시 켜 주셔야 합니다!')(err)
  process.exit(1)
})

await media.listen(config.port)
bot.userId = (await app.client.auth.test()).user_id
await app.start()
await bot.recover()

// 맥이 잠들거나 연결이 끊기면 Slack 이벤트가 사라진다. 살아 있는 동안 1분마다 시각을 남기고,
// 다시 연결되면 그 뒤로 온 글을 찾아 처리한다. 너무 오래된 글(6시간 전)까지는 거슬러 가지 않는다.
const SEEN = 'slack:lastSeen'
const mark = () => store.set(SEEN, Date.now() / 1000)
// 잠에서 깬 직후에는 아직 끊긴 연결로 남아 있을 수 있어, 확인을 마칠 때까지 시각을 남기지 않는다.
let catching = null
let stale = false
const catchUp = () => catching ??= (async () => {
  const since = Math.max(store.get(SEEN) ?? Date.now() / 1000, Date.now() / 1000 - 6 * 3600) - 60
  const n = await bot.catchUp(since)
  if (n) console.log(`연결이 끊긴 사이에 온 글 ${n}개를 확인합니다`)
  stale = false
  mark()
})().catch(report('연결이 끊긴 사이에 온 글을 확인하지 못했습니다!')).finally(() => { catching = null })
await catchUp()
app.receiver.client?.on('connected', catchUp)
let tick = Date.now()
setInterval(() => {
  const now = Date.now()
  if (now - tick > 90_000) { // 30초마다 돌아야 하는데 크게 건너뛰었으면 그동안 잠들어 있었다
    stale = true
    setTimeout(catchUp, 20_000)
  } else if (!stale && !catching) mark()
  tick = now
}, 30_000).unref()

const refreshToken = () => instagram.refreshToken().catch(async (err) => {
  console.error('인스타 토큰 갱신 실패', err.message)
  await bot.sayError(err, { doing: '인스타 접속 토큰을 갱신하는 중', next: '토큰이 만료되면 게시할 수 없으니 꼭 확인해 주십시오!' })
})

// DAILY_CRON=off면 매일 만드는 콘텐츠를 멈춘다. 부르면 만드는 것과 토큰 갱신은 그대로 돈다.
const daily = config.dailyCron === 'off' ? null
  : new Cron(config.dailyCron, { timezone: 'Asia/Seoul', catch: report('매일 만드는 콘텐츠를 시작하지 못했습니다!') }, () => bot.runDaily())
new Cron('30 9 * * *', { timezone: 'Asia/Seoul', catch: true }, refreshToken)

// 예약 시각에 잠깐 꺼져 있었다면 2시간 안에는 뒤늦게라도 만든다.
const [last] = daily?.previousRuns(1) ?? []
if (last && Date.now() - last.getTime() < CATCH_UP_MS && kstDate(last) === kstDate()) {
  bot.runDaily().catch(report('놓친 콘텐츠를 뒤늦게 시작하지 못했습니다!'))
}

if (!fonts.hasLatin) console.warn('General Sans 파일이 없어 릴스를 Pretendard로 만듭니다 (README의 글꼴 항목 참고)')
if (!config.approvers.length) console.warn('APPROVER_USER_IDS가 비어 있어 채널의 누구나 게시를 승인할 수 있습니다')
if (!instagram.configured) console.warn('INSTAGRAM_ACCESS_TOKEN이 없어 게시는 할 수 없습니다')
console.log(higgsfield.configured ? `힉스필드를 씁니다 (부탁에 "힉스필드"가 있을 때만, 하루 ${config.hfDailyLimit}번까지)` : '힉스필드를 쓰지 않습니다 (HF_API_KEY_ID, HF_API_KEY_SECRET)')
if (drive.configured) {
  await drive.list().then((f) => console.log(`구글 드라이브 에셋 ${f.length}개를 찾았습니다`), (err) => console.warn(err.message))
} else console.log('구글 드라이브 에셋을 쓰지 않습니다 (GOOGLE_SERVICE_ACCOUNT_FILE, GOOGLE_DRIVE_FOLDER_ID)')
console.log(`${design.persona.name} 봇이 시작됐습니다. ${daily ? `다음 생성: ${daily.nextRun()?.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} (KST)` : '매일 생성은 꺼져 있습니다 (DAILY_CRON=off)'}`)

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(0))
