import { DatabaseSync } from 'node:sqlite'

// posts.status: draft → publishing → published
//               draft → rejected
//               publishing → draft (확실히 실패) | uncertain (게시 여부를 알 수 없음)
export class Store {
  constructor(file) {
    this.db = new DatabaseSync(file)
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS posts (
        id INTEGER PRIMARY KEY, run_date TEXT, channel TEXT NOT NULL, thread_ts TEXT NOT NULL,
        label TEXT NOT NULL, control_ts TEXT, status TEXT NOT NULL DEFAULT 'draft',
        version INTEGER NOT NULL DEFAULT 1, ig_container TEXT, permalink TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE (channel, thread_ts)
      );
      CREATE TABLE IF NOT EXISTS versions (
        post_id INTEGER NOT NULL, version INTEGER NOT NULL, content TEXT NOT NULL, PRIMARY KEY (post_id, version)
      );
      CREATE TABLE IF NOT EXISTS feedback (
        channel TEXT NOT NULL, ts TEXT NOT NULL, post_id INTEGER NOT NULL, text TEXT NOT NULL, reply TEXT,
        PRIMARY KEY (channel, ts)
      );
      CREATE TABLE IF NOT EXISTS runs (date TEXT PRIMARY KEY, status TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `)
    // 상태를 표시하는 메시지. 사람이 시작한 스레드에서는 스레드의 첫 메시지와 다르다.
    if (!this.db.prepare('PRAGMA table_info(posts)').all().some((c) => c.name === 'headline_ts')) this.db.exec('ALTER TABLE posts ADD COLUMN headline_ts TEXT')
  }

  createPost({ runDate = null, channel, threadTs, headlineTs = threadTs, label, content }) {
    const { lastInsertRowid } = this.db
      .prepare('INSERT INTO posts (run_date, channel, thread_ts, headline_ts, label) VALUES (?, ?, ?, ?, ?)')
      .run(runDate, channel, threadTs, headlineTs, label)
    const id = Number(lastInsertRowid)
    this.db.prepare('INSERT INTO versions VALUES (?, 1, ?)').run(id, JSON.stringify(content))
    return this.getPost(id)
  }

  getPost(id) {
    const post = this.db.prepare('SELECT * FROM posts WHERE id = ?').get(id)
    return post && { ...post, content: this.getVersion(id, post.version) }
  }

  findByThread(channel, threadTs) {
    const row = this.db.prepare('SELECT id FROM posts WHERE channel = ? AND thread_ts = ?').get(channel, threadTs)
    return row ? this.getPost(row.id) : null
  }

  getVersion(id, version) {
    const row = this.db.prepare('SELECT content FROM versions WHERE post_id = ? AND version = ?').get(id, version)
    return row ? JSON.parse(row.content) : null
  }

  nextVersion(id) {
    return this.db.prepare('SELECT MAX(version) + 1 AS version FROM versions WHERE post_id = ?').get(id).version
  }

  addVersion(id, content) {
    const version = this.nextVersion(id)
    this.db.prepare('INSERT INTO versions VALUES (?, ?, ?)').run(id, version, JSON.stringify(content))
    this.db.prepare('UPDATE posts SET version = ? WHERE id = ?').run(version, id)
    return this.getPost(id)
  }

  setControl(id, ts) {
    this.db.prepare('UPDATE posts SET control_ts = ? WHERE id = ?').run(ts, id)
  }

  setContainer(id, container) {
    this.db.prepare('UPDATE posts SET ig_container = ? WHERE id = ?').run(container, id)
  }

  setPermalink(id, permalink) {
    this.db.prepare('UPDATE posts SET permalink = ? WHERE id = ?').run(permalink, id)
  }

  // 상태와 버전이 기대한 그대로일 때만 바꾼다. 버튼을 두 번 눌러도 한 번만 게시된다.
  transition(id, from, to, version) {
    const r = this.db
      .prepare('UPDATE posts SET status = ? WHERE id = ? AND status = ? AND version = ?')
      .run(to, id, from, version)
    return r.changes === 1
  }

  postsByStatus(status) {
    return this.db.prepare('SELECT id FROM posts WHERE status = ?').all(status).map((r) => this.getPost(r.id))
  }

  // 상태와 상관없이 봇이 만든 모든 콘텐츠의 현재 버전
  records() {
    return this.db.prepare('SELECT id FROM posts ORDER BY id DESC').all().map((r) => this.getPost(r.id))
  }

  // 한 번이라도 초안을 만든 곡. 폐기한 곡도 다시 제안하지 않는다.
  usedTracks() {
    // 스레드에서 다른 곡으로 바꿨다면 앞 버전의 곡도 포함한다.
    return this.db.prepare("SELECT DISTINCT json_extract(content, '$.track.pId') AS id FROM versions").all().flatMap((r) => r.id ?? [])
  }

  // Slack은 같은 이벤트를 다시 보낼 수 있다. 처음 본 댓글이면 true.
  claimFeedback(postId, channel, ts, text) {
    return this.db.prepare('INSERT OR IGNORE INTO feedback (channel, ts, post_id, text) VALUES (?, ?, ?, ?)')
      .run(channel, ts, postId, text).changes === 1
  }

  setReply(channel, ts, reply) {
    this.db.prepare('UPDATE feedback SET reply = ? WHERE channel = ? AND ts = ?').run(reply, channel, ts)
  }

  history(postId) {
    return this.db.prepare('SELECT text, reply FROM feedback WHERE post_id = ? AND reply IS NOT NULL ORDER BY ts').all(postId)
  }

  beginRun(date) {
    return this.db.prepare("INSERT OR IGNORE INTO runs VALUES (?, 'running')").run(date).changes === 1
  }

  finishRun(date) {
    this.db.prepare("UPDATE runs SET status = 'done' WHERE date = ?").run(date)
  }

  hasRun(date) {
    return !!this.db.prepare('SELECT 1 FROM runs WHERE date = ?').get(date)
  }

  // 생성 도중 꺼진 실행을 정리한다. 이미 올라간 초안이 있으면 완료로 본다.
  recoverRuns() {
    this.db.exec(`
      UPDATE runs SET status = 'done' WHERE status = 'running' AND date IN (SELECT run_date FROM posts);
      DELETE FROM runs WHERE status = 'running';
    `)
  }

  // 처음 쓰는 키면 true. Slack이 같은 이벤트를 다시 보내도 한 번만 처리한다.
  claim(key) {
    return this.db.prepare("INSERT OR IGNORE INTO kv VALUES (?, 'true')").run(key).changes === 1
  }

  entries(prefix) {
    return this.db.prepare('SELECT key, value FROM kv WHERE substr(key, 1, ?) = ?').all(prefix.length, prefix).map((r) => ({ key: r.key, value: JSON.parse(r.value) }))
  }

  delete(key) {
    this.db.prepare('DELETE FROM kv WHERE key = ?').run(key)
  }

  get(key) {
    const row = this.db.prepare('SELECT value FROM kv WHERE key = ?').get(key)
    return row ? JSON.parse(row.value) : null
  }

  set(key, value) {
    this.db.prepare('INSERT OR REPLACE INTO kv VALUES (?, ?)').run(key, JSON.stringify(value))
  }
}
