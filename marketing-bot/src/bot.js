import fs from 'node:fs/promises'
import path from 'node:path'
import { finalCaption } from './content.js'

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const button = (text, action_id, value, extra = {}) => ({ type: 'button', text: { type: 'plain_text', text }, action_id, value, ...extra })
const STATUS = {
  draft: '📝 검토 대기', publishing: '⏳ 게시 중', published: '✅ 게시 완료', rejected: '🗑️ 폐기', uncertain: '⚠️ 게시 여부 확인 필요',
}

const FROM = { draft: '제가 만든 초안', publishing: '제가 만든 초안', rejected: '폐기한 초안', published: '제가 올린 게시물', uncertain: '제가 올린 게시물' }

// Slack과 Claude에 보내기 전에 토큰처럼 보이는 값을 지운다.
const redact = (s) => s.replace(/(access_token=)[^&\s"]+/gi, '$1***').replace(/\b(xox[a-z]|xapp|sk-ant|AIza|IG[A-Z]{2})[\w-]{8,}/g, '***')

const MEMORY_MAX = 60
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Claude를 부를 수 없을 때 쓰는 설명
const KNOWN = [
  [/credit balance|billing/i, 'Claude API 크레딧이 떨어진 것 같은데요? Claude Console의 Billing에서 충전하면 될 것 같습니다'],
  [/x-api-key|authentication|invalid.*api.?key/i, 'API 키가 안 맞는 것 같은데요? .env의 키를 다시 확인해 주시면 될 것 같습니다'],
  [/429|rate.?limit|한도/i, '사용 한도에 걸린 것 같은데요? 조금 뒤에 다시 시키거나 결제 설정을 확인해 주시면 될 것 같습니다'],
  [/529|overloaded/i, 'Claude 서버가 붐비는 것 같은데요? 조금 뒤에 다시 시켜 주시면 될 것 같습니다'],
]

// 검수 결과를 Slack 문구로. 없으면(검수 기능이 생기기 전의 초안) 빈 문자열.
function reviewText(review) {
  if (!review) return ''
  const { verdict, reason, matches, compared, problem } = review
  const list = matches.map((m) => `• ${m.link ? `<${m.link}|${esc(m.title)}>` : esc(m.title)} (${[m.from === 'instagram' ? '인스타 게시물' : FROM[m.status], m.date].filter(Boolean).join(', ')})`)
  const head = {
    clear: `🔎 *중복 검수* 겹치는 콘텐츠 없음 (${compared?.instagram != null ? `인스타 ${compared.instagram}개, ` : ''}제 작업 기록 ${compared?.bot ?? 0}개와 비교)`,
    similar: `🟡 *비슷한 콘텐츠가 있어요* ${esc(reason)}`,
    duplicate: `🔴 *이미 다룬 내용이에요* ${esc(reason)}`,
    unknown: `⚠️ *중복 검수를 하지 못했어요* ${esc(reason)}`,
  }[verdict]
  return [head, ...list, ...(problem && verdict !== 'unknown' ? [`⚠️ ${esc(problem)}. 제 작업 기록만 비교했습니다.`] : [])].join('\n').slice(0, 2900)
}

export const kstDate = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(now)

export class Bot {
  // formats: content-design 문서마다 하나씩. 만들기, 고치기, 올릴 파일을 종류별로 맡는다.
  constructor({ config, persona, ai, formats, review, slack, store, instagram, media, mediaDir, download, attachDir }) {
    Object.assign(this, { config, persona, ai, formats, review, slack, store, instagram, media, mediaDir, download, attachDir: attachDir || path.join(mediaDir, 'attachments'), wait: sleep })
    this.queues = new Map()
  }

  // 같은 스레드의 수정과 승인은 순서대로 처리한다.
  enqueue(key, fn) {
    const next = (this.queues.get(key) || Promise.resolve()).then(fn)
    const settled = next.catch(() => {}).then(() => this.queues.get(key) === settled && this.queues.delete(key))
    this.queues.set(key, settled)
    return next
  }

  formatOf(content) {
    const id = content.format ?? 'image-post'
    const format = this.formats.find((f) => f.spec.id === id)
    if (!format) throw new Error(`content-design/${id}.md가 없어 이 콘텐츠를 처리할 수 없습니다`)
    return format
  }

  async say(text, thread_ts) {
    const sent = await this.slack.chat.postMessage({ channel: this.config.channel, thread_ts, text, unfurl_links: false, unfurl_media: false })
    this.store.set(`thread:${thread_ts ?? sent.ts}`, true) // 말한 적 있는 스레드에서는 태그가 없어도 듣는다
    return sent
  }

  // 오류를 김석봉 말투로 설명한다. next는 지금 상태와 다음 할 일처럼 틀리면 안 되는 안내라서 그대로 붙인다.
  async sayError(errors, { doing, next = '', thread }) {
    const message = redact([errors].flat().map((e) => [e.message, e.cause?.message].filter(Boolean).join(' / ')).join('\n')).slice(0, 1500)
    let said
    try {
      said = await this.ai.explainError({ doing, message })
    } catch (err) {
      console.error('오류 설명 실패', err.message)
      const known = KNOWN.find(([pattern]) => pattern.test(message))
      said = { text: `앗, 문제가 생겼어요. (${doing}) ${known?.[1] ?? '원인은 저도 잘 모르겠어요'}`, unsure: !known }
    }
    const { helpUser } = this.config
    const ask = said.unsure && `${helpUser ? `<@${helpUser}> ` : ''}${this.persona.askName}님한테 물어볼까요?!`
    const original = `> 오류 원문: ${esc(message.slice(0, 400)).replace(/\n/g, '\n> ')}`
    const sent = await this.say([esc(said.text), next, ask, original].filter(Boolean).join('\n'), thread)
    await this.alert(`${esc(said.text)}\n${original}`, sent.ts)
    return sent
  }

  // 사람이 봐야 할 일을 담당자에게 DM으로 알린다. ts는 문제가 난 자리의 메시지다. DM이 실패해도 하던 일은 계속한다.
  async alert(text, ts) {
    const { channel, helpUser } = this.config
    if (!helpUser) return
    try {
      const link = ts && (await this.slack.chat.getPermalink({ channel, message_ts: ts }).catch(() => null))?.permalink
      await this.slack.chat.postMessage({
        channel: helpUser, unfurl_links: false, unfurl_media: false,
        text: `🚨 ${this.persona.askName}님! 확인이 필요합니다!\n${text}${link ? `\n👉 <${link}|문제가 난 곳 보기>` : ''}`,
      })
    } catch (err) {
      console.error('DM 알림 실패', err.message)
    }
  }

  // 바로 답하면 기계 같으니, 사람이 글을 쓴 때(Slack ts)부터 min~max초 사이 아무 때에 답한다. 이미 그만큼 지났으면 바로.
  async pause(ts, min, max) {
    const left = Number(ts) * 1000 + (min + Math.random() * (max - min)) * 1000 - Date.now()
    if (ts && left > 0) await this.wait(Math.min(left, 60_000))
  }

  // 사람이 쓴 글을 읽었다는 표시(Slack의 "Taking a look"). 남겨 둔다.
  async markRead(channel, timestamp) {
    await this.pause(timestamp, 2, 8)
    const choices = this.persona.readEmojis ?? ['eyes']
    const name = choices[Math.floor(Math.random() * choices.length)]
    if (timestamp) await this.slack.reactions.add({ channel, timestamp, name }).catch(() => {})
  }

  // 기억해 달라고 한 것을 적어 두고, 잊어 달라고 한 것은 지운다. 모든 Claude 호출에 함께 보인다.
  memories() {
    return this.store.get('memory') ?? []
  }

  remember({ remember = '', forget = [] }) {
    const text = remember.trim().slice(0, 300)
    if (!text && !forget.length) return
    const kept = this.memories().filter((_, i) => !forget.includes(i + 1))
    if (text) kept.push({ text, at: kstDate() })
    this.store.set('memory', kept.slice(-MEMORY_MAX))
  }

  // 할 일이 없는 말에 Claude가 고른 이모지를 단다. 없는 이름이면 조용히 넘어간다.
  async react(channel, timestamp, name) {
    const emoji = (name || '').trim().replace(/^:|:$/g, '')
    if (!timestamp || !/^[a-z0-9_+'-]+$/.test(emoji)) return
    this.recentReactions = [emoji, ...(this.recentReactions ?? []).filter((e) => e !== emoji)].slice(0, 6)
    await this.slack.reactions.add({ channel, timestamp, name: emoji }).catch((err) => {
      if (err.data?.error !== 'already_reacted') console.error(`이모지 ${emoji} 달기 실패`, err.message) // 읽음 표시와 같은 이모지면 이미 달려 있다
    })
  }

  // 일하는 동안 봇이 쓴 글에 :loading:을 달고, 성공하든 실패하든 끝나면 뗀다.
  async loading(channel, timestamp, fn) {
    const mark = { channel, timestamp, name: 'loading' }
    const key = `loading:${timestamp}`
    this.store.set(key, mark) // 도중에 꺼지면 다시 켤 때 떼기 위해 적어 둔다
    await this.slack.reactions.add(mark).catch((err) => console.error('로딩 표시 실패', err.message))
    try {
      return await fn()
    } finally {
      await this.slack.reactions.remove(mark).catch(() => {})
      this.store.delete(key)
    }
  }

  ack() {
    const choices = this.persona.acks.filter((a) => a !== this.lastAck) // 같은 말을 연달아 하지 않는다
    this.lastAck = choices[Math.floor(Math.random() * choices.length)] ?? this.persona.acks[0]
    return this.lastAck
  }

  // ── 생성 ────────────────────────────────────────────────

  async runDaily(date = kstDate(), thread) {
    if (!this.store.beginRun(date)) return false
    try {
      await this.generate(this.formats.map((format) => ({ format, count: format.spec.daily })).filter((j) => j.count), { runDate: date, thread })
      this.store.finishRun(date)
    } catch (err) {
      this.store.recoverRuns()
      console.error('일일 생성 실패', err)
      const partly = this.store.hasRun(date)
      await this.sayError(err, {
        thread, doing: partly ? '오늘 콘텐츠를 만들다가 일부만 올림' : '오늘 콘텐츠를 만드는 중이었고 하나도 만들지 못함',
        next: partly ? '더 필요하시면 저를 멘션하고 종류와 주제를 적어 주세요' : '저를 멘션하면서 `오늘`이라고 적어 주시면 다시 해 볼게요',
      })
    }
    return true
  }

  // 한 종류가 실패해도 나머지는 만든다. 완성되는 대로 스레드를 연다.
  async generate(jobs, { runDate = null, topic, request, thread, attachments } = {}) {
    const total = jobs.reduce((n, j) => n + j.count, 0)
    const errors = []
    let opened = 0
    for (const { format, count } of jobs) {
      try {
        const made = await format.create({ count, topic, request, attachments, date: kstDate() })
        errors.push(...made.errors)
        for (const content of made.contents) {
          await this.openThread(content, { runDate, thread: runDate ? undefined : thread, label: runDate ? `${runDate} ${opened + 1}/${total} ${format.spec.name}` : `요청 ${format.spec.name}` })
          opened++
        }
      } catch (err) {
        console.error(`${format.spec.name} 생성 실패`, err)
        errors.push(err)
      }
    }
    if (!opened) throw errors[0] || new Error('만들 콘텐츠가 없습니다. content-design 문서의 daily를 확인해 주세요')
    if (errors.length) await this.sayError(errors, { thread, doing: `콘텐츠 ${total}개 중 ${opened}개만 만들고 나머지는 만들지 못함` })
  }

  // 요청받은 콘텐츠는 요청한 메시지의 스레드에, 매일 만드는 콘텐츠는 각각 새 스레드에 올린다.
  async openThread(content, { runDate, label, thread }) {
    const root = thread && !this.store.findByThread(this.config.channel, thread) ? thread : undefined
    const { ts: headlineTs } = await this.say(this.headline({ label, status: 'draft', content }), root)
    const ts = root ?? headlineTs
    const post = this.store.createPost({ runDate, channel: this.config.channel, threadTs: ts, headlineTs, label, content })
    await this.sayReason(content, ts)
    await this.postDraft(post)
  }

  sayReason({ title, angle, sources }, thread) {
    const links = sources.map((u) => `• <${u}>`).join('\n')
    return this.say(`*소재 선정 이유* ${esc(title)}\n${esc(angle)}${links ? `\n\n*참고 자료*\n${links}` : ''}`, thread)
  }

  headline({ label, status, content, permalink }) {
    return `*[${label}] ${esc(content.title)}*\n${STATUS[status]}${permalink ? ` · <${permalink}|인스타에서 보기>` : ''}`
  }

  async refreshHeadline(id) {
    const post = this.store.getPost(id)
    await this.slack.chat.update({ channel: post.channel, ts: post.headline_ts ?? post.thread_ts, text: this.headline(post) })
      .catch((err) => console.error('상태 표시 갱신 실패', err.message))
  }

  // ── 초안 표시 ────────────────────────────────────────────

  async postDraft(post) {
    await this.postAssets(post, post.content, post.version)
    await this.postControls(post)
  }

  async postAssets({ channel, thread_ts }, content, version) {
    const format = this.formatOf(content)
    const notes = format.notes(content)
    const { files: jobs } = await this.slack.files.uploadV2({
      channel_id: channel, thread_ts, initial_comment: `v${version}${notes ? `\n${esc(notes)}` : ''}`,
      file_uploads: await Promise.all(format.assets(content).map(async (a) => ({
        file: await fs.readFile(path.join(this.mediaDir, a.file)), filename: `v${version}-${a.name}`,
        // 영상에 설명을 붙이면 Slack이 파일을 처리하지 못하고 스레드에도 보이지 않는다.
        ...(!a.name.endsWith('.mp4') && { alt_txt: a.alt.slice(0, 1000) }),
      }))),
    })
    await this.waitShared(jobs.flatMap((j) => j.files).map((f) => f.id), channel)
    if (format.spec.publish === false) { // 인스타에 올리지 않는 것은 캡션 대신 부탁받은 글(카피, 자막 원고 등)을 올린다
      if (content.note?.trim()) await this.slack.chat.postMessage({ channel, thread_ts, text: `v${version} 같이 드리는 글\n${esc(content.note)}`, unfurl_links: false, unfurl_media: false })
      return
    }
    // 캡션은 버튼과 따로 올린다. 그래야 버튼을 닫아도 남고, 그대로 복사할 수 있다.
    const caption = finalCaption(content)
    await this.slack.chat.postMessage({
      channel, thread_ts, text: `v${version} 인스타 캡션\n${esc(caption)}`, unfurl_links: false, unfurl_media: false,
      blocks: [
        { type: 'section', text: { type: 'mrkdwn', text: `📝 *v${version} 인스타 캡션* 승인하시면 이 글이 그대로 같이 올라가요` } },
        { type: 'rich_text', elements: [{ type: 'rich_text_preformatted', elements: [{ type: 'text', text: caption }] }] },
      ],
    })
  }

  // Slack은 업로드가 끝났다고 답한 뒤에 파일을 처리해 올린다. 스레드에 실제로 보일 때까지 기다린다.
  async waitShared(ids, channel, { tries = 45, pause = 2000 } = {}) {
    for (const file of ids) {
      for (let i = 0; ; i++) {
        const { file: info } = await this.slack.files.info({ file })
        if (info.shares?.public?.[channel] || info.shares?.private?.[channel]) break
        if (i >= tries) throw new Error('Slack에 파일을 올렸지만 스레드에 나타나지 않았습니다. Slack이 파일을 처리하지 못한 것으로 보입니다')
        await new Promise((r) => setTimeout(r, pause))
      }
    }
  }

  async postControls(post) {
    const { id, version, channel, thread_ts, content } = post
    const value = `${id}:${version}`
    const review = reviewText(content.review)
    const overlaps = ['duplicate', 'similar'].includes(content.review?.verdict)
    const { ts } = await this.slack.chat.postMessage({
      channel, thread_ts, text: `v${version} 초안입니다.`, unfurl_links: false,
      blocks: [
        ...(review ? [{ type: 'section', text: { type: 'mrkdwn', text: review } }] : []),
        ...(this.formatOf(content).spec.publish === false ? [] : [{ type: 'actions', elements: [
          button('승인하고 게시', 'approve', value, {
            style: 'primary',
            confirm: {
              title: { type: 'plain_text', text: `v${version}을 게시할까요?` },
              text: { type: 'plain_text', text: `${overlaps ? '비슷하거나 같은 콘텐츠가 이미 있습니다. 위 검수 결과를 확인하셨나요? ' : ''}인스타그램 계정에 바로 공개됩니다.` },
              confirm: { type: 'plain_text', text: '게시' }, deny: { type: 'plain_text', text: '취소' },
            },
          }),
          button('폐기', 'reject', value),
        ] }]),
        { type: 'context', elements: [{ type: 'mrkdwn', text: `v${version} · ${this.formatOf(content).spec.publish === false ? '파일을 받아서 쓰시면 돼요. ' : ''}고칠 점은 이 스레드에 댓글로 남겨 주세요. 바로 고칠게요` }] },
      ],
    })
    await this.retireControls(post, '이전 버전이라 버튼을 닫았습니다.')
    this.store.setControl(id, ts)
  }

  async retireControls({ control_ts, channel }, note) {
    if (!control_ts) return
    await this.slack.chat.update({ channel, ts: control_ts, text: note, blocks: [{ type: 'context', elements: [{ type: 'mrkdwn', text: note }] }] })
      .catch((err) => console.error('이전 버튼 정리 실패', err.message))
  }

  // ── 댓글로 수정 ──────────────────────────────────────────

  async onReply({ channel, threadTs, ts, text, files = [], mentioned = true }) {
    const found = this.store.findByThread(channel, threadTs)
    if (!found || !this.store.claimFeedback(found.id, channel, ts, text)) return
    await this.enqueue(found.id, async () => {
      try {
        await this.applyFeedback(this.store.getPost(found.id), { channel, ts, text, files, mentioned })
      } catch (err) {
        console.error('댓글 처리 실패', err)
        await this.sayError(err, { thread: threadTs, doing: '댓글로 받은 수정 요청을 반영하는 중', next: '지금 초안은 그대로 있어요. 댓글을 다시 남겨 주시면 또 해 볼게요' })
      }
    })
  }

  async applyFeedback(post, { channel, ts, text, files, mentioned = true }) {
    const { id, version, content, thread_ts } = post
    const pictures = files.filter((f) => f.mimetype?.startsWith('image/')).slice(0, 4)
    const references = await Promise.all(pictures.map((f) => this.download(f.url_private_download || f.url_private)))
    const format = this.formatOf(content)
    const result = await format.interpret({ content, version, request: text || '(첨부한 이미지를 반영해 주세요)', history: this.store.history(id), references })
    const chatty = ['answer', 'ignore'].includes(result.action)
    await this.pause(ts, chatty ? 10 : 4, chatty ? 45 : 15) // 잡담엔 느긋하게, 일 요청엔 조금 빨리
    if (mentioned) await this.react(channel, ts, result.reaction)
    this.remember(result)
    if (result.action === 'ignore') return

    if (result.action === 'answer') {
      if (result.reply.trim()) await this.say(esc(result.reply), thread_ts)
    } else if (post.status !== 'draft') {
      await this.say(`이 콘텐츠는 "${STATUS[post.status]}" 상태라 수정할 수 없어요.`, thread_ts)
      return
    } else {
      const ack = await this.say(result.action === 'swap' ? esc(result.reply) : this.ack(), thread_ts)
      await this.loading(channel, ack.ts, () => this.revise(post, result, references))
    }
    this.store.setReply(channel, ts, result.reply)
  }

  async revise(post, result, references) {
    const { id, content, thread_ts } = post
    let next
    if (result.action === 'restore') {
      next = this.store.getVersion(id, result.restore_version)
      if (!next) throw new Error(`v${result.restore_version}은 없습니다`)
    } else if (result.action === 'swap') {
      next = await this.formatOf(content).swap(id, { song: result.swap_song, request: result.swap_request })
    } else {
      const format = this.formatOf(content)
      const applied = await format.apply(content, result, references)
      next = format.spec.publish === false ? applied : await this.review.afterEdit(id, content, applied)
    }
    await (result.action === 'swap' ? this.sayReason(next, thread_ts) : this.say(esc(result.reply), thread_ts))
    // 새 결과물을 보여준 뒤에 버전을 올린다. 업로드가 실패하면 이전 초안과 버튼이 그대로 유효하다.
    await this.postAssets(post, next, this.store.nextVersion(id))
    await this.postControls(this.store.addVersion(id, next))
    if (next.title !== content.title) await this.refreshHeadline(id)
  }

  // ── 승인, 폐기 ───────────────────────────────────────────

  async onButton({ action, value, user }) {
    const [id, version] = value.split(':').map(Number)
    const post = this.store.getPost(id)
    if (!post) return
    if (this.config.approvers.length && !this.config.approvers.includes(user)) {
      await this.slack.chat.postEphemeral({ channel: post.channel, thread_ts: post.thread_ts, user, text: '승인 권한이 있는 사람만 누를 수 있어요.' })
      return
    }
    await this.enqueue(id, () => this[action](id, version, user))
  }

  // 한 번에 하나씩 게시한다. 비슷한 초안 두 개를 동시에 승인해도 뒤의 것이 앞의 것과 비교된다.
  approve(id, version, user, { force = false } = {}) {
    return this.enqueue('publish', () => this.publish(id, version, user, force))
  }

  approveAnyway(id, version, user) {
    return this.approve(id, version, user, { force: true })
  }

  async publish(id, version, user, force) {
    if (!this.store.transition(id, 'draft', 'publishing', version)) return this.explainStale(id, user)
    this.store.setContainer(id, null)
    const { channel, control_ts } = this.store.getPost(id)
    await this.retireControls({ channel, control_ts }, `<@${user}>님이 v${version}을 승인했습니다.`)
    await this.loading(channel, control_ts, () => this.upload(id, version, force))
  }

  async upload(id, version, force) {
    await this.refreshHeadline(id)
    const { content, thread_ts } = this.store.getPost(id)
    if (this.instagram.configured && !force) {
      const found = await this.review.beforePublish(id, content).catch((err) => ({ verdict: 'unknown', reason: err.message, matches: [] }))
      if (found) return this.hold(id, version, found)
    }
    let published
    try {
      const format = this.formatOf(content)
      if (!this.instagram.configured) throw new Error('INSTAGRAM_ACCESS_TOKEN이 설정되지 않았습니다')
      published = await this.media.withPublic(
        format.assets(content).map((a) => path.join(this.mediaDir, a.file)),
        (urls) => this.instagram.publish({
          ...format.payload(content, urls),
          onContainer: (c) => this.store.setContainer(id, c),
        }),
      )
    } catch (err) {
      console.error('게시 실패', err)
      if (err.uncertain) return this.markUncertain(id, version, err.message)
      this.store.transition(id, 'publishing', 'draft', version)
      await this.refreshHeadline(id)
      await this.sayError(err, { thread: thread_ts, doing: '승인받은 콘텐츠를 인스타에 게시하는 중', next: '인스타에는 올라가지 않았습니다. 해결한 뒤 아래 버튼으로 다시 승인해 주세요' })
      return this.postControls(this.store.getPost(id))
    }
    await this.markPublished(id, version, published.permalink)
  }

  // 승인 직전에 겹치는 게시물을 찾았거나 확인하지 못하면 멈추고 사람에게 묻는다.
  async hold(id, version, found) {
    this.store.transition(id, 'publishing', 'draft', version)
    await this.refreshHeadline(id)
    const { channel, thread_ts } = this.store.getPost(id)
    const text = `게시하기 전에 멈췄어요.\n${reviewText(found)}`
    const { ts } = await this.slack.chat.postMessage({
      channel, thread_ts, text, unfurl_links: false,
      blocks: [
        { type: 'section', text: { type: 'mrkdwn', text } },
        { type: 'actions', elements: [button('그래도 게시', 'approveAnyway', `${id}:${version}`), button('폐기', 'reject', `${id}:${version}`)] },
        { type: 'context', elements: [{ type: 'mrkdwn', text: '내용을 바꾸려면 이 스레드에 댓글로 남겨 주세요.' }] },
      ],
    })
    this.store.setControl(id, ts)
    await this.alert(text, ts)
  }

  async markPublished(id, version, permalink) {
    this.store.setPermalink(id, permalink)
    this.store.transition(id, 'publishing', 'published', version)
    await this.refreshHeadline(id)
    await this.say(`인스타에 게시했습니다! 뿌듯합니다!${permalink ? ` ${permalink}` : ' 링크는 가져오지 못했으니 계정에서 확인해 주세요.'}`, this.store.getPost(id).thread_ts)
  }

  async markUncertain(id, version, reason) {
    this.store.transition(id, 'publishing', 'uncertain', version)
    await this.refreshHeadline(id)
    const { channel, thread_ts } = this.store.getPost(id)
    const text = `${esc(reason)}\n중복 게시를 막기 위해 멈췄습니다. 인스타 계정에 올라갔는지 확인한 뒤 골라 주세요.`
    const { ts } = await this.slack.chat.postMessage({
      channel, thread_ts, text,
      blocks: [
        { type: 'section', text: { type: 'mrkdwn', text } },
        { type: 'actions', elements: [button('올라가 있어요', 'confirmPublished', `${id}:${version}`), button('안 올라갔어요', 'reopen', `${id}:${version}`)] },
      ],
    })
    this.store.setControl(id, ts)
    await this.alert(text, ts)
  }

  async confirmPublished(id, version, user) {
    if (!this.store.transition(id, 'uncertain', 'published', version)) return this.explainStale(id, user)
    await this.retireControls(this.store.getPost(id), `<@${user}>님이 게시된 것을 확인했습니다.`)
    await this.refreshHeadline(id)
  }

  async reopen(id, version, user) {
    if (!this.store.transition(id, 'uncertain', 'draft', version)) return this.explainStale(id, user)
    await this.refreshHeadline(id)
    await this.postControls(this.store.getPost(id))
  }

  async reject(id, version, user) {
    if (!this.store.transition(id, 'draft', 'rejected', version)) return this.explainStale(id, user)
    await this.retireControls(this.store.getPost(id), `<@${user}>님이 폐기했습니다.`)
    await this.refreshHeadline(id)
  }

  async explainStale(id, user) {
    const post = this.store.getPost(id)
    const text = post.status === 'draft' ? `새 버전 v${post.version}이 있어요. 최신 초안의 버튼을 눌러 주세요.` : `이미 "${STATUS[post.status]}" 상태예요.`
    await this.slack.chat.postEphemeral({ channel: post.channel, thread_ts: post.thread_ts, user, text })
  }

  // ── 재시작 복구 ──────────────────────────────────────────

  // 게시 도중 꺼졌다면 컨테이너 상태로 실제 게시 여부를 확인한다.
  async recover() {
    this.store.recoverRuns()
    for (const { key, value } of this.store.entries('loading:')) {
      await this.slack.reactions.remove(value).catch(() => {})
      this.store.delete(key)
    }
    for (const { id, version, ig_container, thread_ts } of this.store.postsByStatus('publishing')) {
      const status = ig_container ? await this.instagram.containerStatus(ig_container).catch(() => null) : 'NOT_SENT'
      if (status === 'PUBLISHED') await this.markPublished(id, version, null)
      else if (status === 'NOT_SENT') {
        this.store.transition(id, 'publishing', 'draft', version)
        await this.refreshHeadline(id)
        const text = '게시하기 전에 제가 재시작됐어요. 다시 승인해 주세요.'
        const sent = await this.say(text, thread_ts)
        await this.alert(text, sent.ts)
        await this.postControls(this.store.getPost(id))
      } else await this.markUncertain(id, version, '게시하는 도중 제가 재시작됐어요.')
    }
  }

  help() {
    const { name, title } = this.persona
    return [`안녕하세요, ${title} ${name}입니다. 이렇게 불러 주시면 돼요`, `\`@${name} 오늘\` 오늘 콘텐츠 만들기`, ...this.formats.map((f) => `\`@${name} ${f.spec.command}${f.usage ? ` ${f.usage}` : ' <주제>'}\` ${f.spec.name} 1개 만들기`), '고칠 점은 각 스레드에 댓글로 남겨 주세요. 몇 번이든 고칠게요'].join('\n')
  }

  // 채널에서 불렸거나 스레드에 새 글이 달렸을 때. 부른 메시지의 스레드에 답한다.
  // 태그가 없으면 봇이 들어가 있는 스레드의 글만 듣는다. 같은 스레드의 글은 온 순서대로 처리한다.
  async onMention(text, { ts, threadTs, files, mentioned = true } = {}) {
    const { channel } = this.config
    const thread = threadTs ?? ts
    const key = `thread:${thread}`
    if (!mentioned && !this.store.findByThread(channel, thread) && !this.store.get(key) && !this.queues.has(key)) return
    if (ts && !this.store.claim(`message:${ts}`)) return
    const handle = () => {
      if (thread && this.store.findByThread(channel, thread)) return this.onReply({ channel, threadTs: thread, ts, text, files, mentioned })
      return this.answer(text.replace(/<@[^>]+>/g, '').trim(), thread, { mentioned, ts, inThread: !!threadTs, files })
    }
    // 이모지는 태그해서 부른 글에만 단다. 스레드에서 태그 없이 한 말은 읽고 처리만 한다.
    if (mentioned) await this.markRead(channel, ts)
    await (thread ? this.enqueue(key, handle) : handle())
  }

  // 맥이 잠들었거나 Slack 연결이 끊긴 사이에 온 글을 다시 읽어 처리한다.
  // 이미 처리한 글은 onMention의 claim에서 걸러지므로 겹쳐 읽어도 한 번만 답한다.
  async catchUp(since) {
    const { channel } = this.config
    const human = (m) => !m.bot_id && (!m.subtype || m.subtype === 'file_share')
    const after = (m) => Number(m.ts) > since
    const { messages = [] } = await this.slack.conversations.history({ channel, limit: 100 })
    const missed = []
    for (const m of messages) {
      if (human(m) && after(m) && (m.text || '').includes(`<@${this.userId}>`)) missed.push({ text: m.text, ts: m.ts })
      if (!m.reply_count || Number(m.latest_reply) <= since) continue
      const { messages: replies = [] } = await this.slack.conversations.replies({ channel, ts: m.ts, oldest: String(since), limit: 200 })
      for (const r of replies) {
        if (r.ts === m.ts || !human(r) || !after(r)) continue
        const text = r.text || ''
        missed.push({ text, ts: r.ts, threadTs: m.ts, files: r.files, mentioned: text.includes(`<@${this.userId}>`) })
      }
    }
    missed.sort((a, b) => Number(a.ts) - Number(b.ts))
    // onMention은 거를지 말지와 claim을 첫 await 전에 정한다. 그때 지나친 글도 본 것으로 남겨,
    // 나중에 봇이 그 스레드에 들어간 뒤 다시 확인할 때 옛 잡담에 뒤늦게 답하지 않게 한다.
    for (const { text, ...rest } of missed) {
      this.onMention(text, rest).catch((err) => console.error('놓친 글을 처리하지 못했습니다', err))
      this.store.claim(`message:${rest.ts}`)
    }
    return missed.length
  }

  // 스레드 안에서 불렀으면 앞선 대화를 함께 본다.
  async conversation(thread, ts) {
    const { messages = [] } = await this.slack.conversations.replies({ channel: this.config.channel, ts: thread, limit: 30 }).catch(() => ({}))
    const recent = messages.filter((m) => m.ts !== ts).slice(-15)
    this.threadFiles = recent.filter((m) => m.user !== this.userId).flatMap((m) => m.files || [])
    return recent.map((m) => ({ from: m.user === this.userId ? '너' : '팀', text: [(m.text || '').slice(0, 500), ...(m.files || []).map((f) => `[파일: ${f.name}]`)].filter(Boolean).join(' ') }))
  }

  // 팀이 올린 파일(이미지, 음원, 영상)을 내려받아 만들 때 쓴다.
  async saveFiles(files = []) {
    const usable = files.filter((f) => (f.url_private_download || f.url_private) && (f.size ?? 0) < 400e6).slice(-6)
    if (!usable.length) return []
    await fs.mkdir(this.attachDir, { recursive: true })
    return Promise.all(usable.map(async (f) => {
      const file = path.join(this.attachDir, `${f.id || Date.now()}-${(f.name || 'file').replace(/[^\w.-]+/g, '_')}`)
      await fs.access(file).catch(async () => fs.writeFile(file, await this.download(f.url_private_download || f.url_private)))
      return { name: f.name || path.basename(file), mimetype: f.mimetype || '', file }
    }))
  }

  async answer(request, thread, { mentioned = true, ts, inThread, files = [] } = {}) {
    if (!request && !mentioned) return
    if (!request) return this.pause(ts, 4, 15).then(() => this.say(this.help(), thread))
    if (mentioned && request === '오늘') {
      if (this.store.hasRun(kstDate())) return this.say('앗 오늘 콘텐츠는 이미 만들었거나 만드는 중이에요 아하하; 더 필요하시면 종류와 주제를 적어 주세요', thread)
      const ack = await this.say('넵, 오늘 콘텐츠 만들러 갑니다. 10분 정도 걸릴 수 있어요', thread)
      return this.loading(this.config.channel, ack.ts, () => this.runDaily(undefined, thread))
    }
    // 첫 단어가 종류 이름이면 바로 만들고, 아니면 무슨 말인지 Claude가 판단한다.
    const [word, ...rest] = request.split(/\s+/)
    let format = mentioned && this.formats.find((f) => f.spec.command === word)
    let topic = rest.join(' ')
    let brief
    let ack
    if (format) {
      await this.pause(ts, 4, 15)
      ack = await this.say(`넵! ${format.spec.name} 바로 만들어 볼게요. 몇 분만 기다려 주세요`, thread)
    } else {
      let heard
      try {
        this.threadFiles = []
        const conversation = inThread ? await this.conversation(thread, ts) : []
        heard = await this.ai.converse({ request: [request, ...files.map((f) => `[파일: ${f.name}]`)].join(' '), mentioned, formats: this.formats.map((f) => f.spec), help: this.help(), conversation })
        files = [...this.threadFiles, ...files]
      } catch (err) {
        console.error('대화 처리 실패', err)
        return this.sayError(err, { thread, doing: '팀이 부른 말을 알아듣고 답하는 중' })
      }
      await this.pause(ts, ['chat', 'ignore'].includes(heard.action) ? 10 : 4, ['chat', 'ignore'].includes(heard.action) ? 45 : 15)
      if (mentioned) await this.react(this.config.channel, ts, heard.reaction)
      this.remember(heard)
      if (heard.action === 'ignore') return
      if (heard.action === 'today') return this.answer('오늘', thread)
      if (heard.action !== 'create') return heard.reply.trim() ? this.say(esc(heard.reply), thread) : undefined
      // 만들 종류를 먼저 정한다. 못 정했으면 만든다고 말하지 않는다.
      format = this.formats.find((f) => f.spec.id === heard.format)
      if (!format) return this.say(`음 어떤 걸로 만들지 잘 모르겠어요. 이렇게 불러 주시면 바로 할게요\n${this.help()}`, thread)
      ack = await this.say(esc(heard.reply || '넵, 만들러 갈게요'), thread)
      topic = heard.topic
      brief = heard.brief
    }
    await this.loading(this.config.channel, ack.ts, async () => {
      try {
        const attachments = await this.saveFiles(files)
        const ask = { topic, request: brief && format.spec.kind.startsWith('free') ? `${brief}\n\n팀이 쓴 원문: ${request}` : brief, thread, attachments }
        try {
          await this.generate([{ format, count: 1 }], ask)
        } catch (err) {
          // MUKU MUSIC에 없는 곡이면 멈추지 않고 자유 영상으로 만든다(슈퍼매치 곡, 올려 준 음원 등).
          const video = this.formats.find((f) => f.spec.kind === 'free-video')
          if (format.spec.kind !== 'track-reel' || !video || !/찾지 못했습니다/.test(err.message)) throw err
          await this.say('MUKU MUSIC에는 없는 곡이라 슈퍼매치랑 올려 주신 자료 쪽에서 찾아서 만들어 볼게요', thread)
          await this.generate([{ format: video, count: 1 }], { ...ask, request: [request, brief].filter(Boolean).join('\n') })
        }
      } catch (err) {
        console.error('요청 생성 실패', err)
        await this.sayError(err, { thread, doing: `요청받은 ${format.spec.name}을(를) 만드는 중` })
      }
    })
  }
}
