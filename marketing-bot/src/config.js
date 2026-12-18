import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { folderIdOf } from './drive.js'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// 배너·영상 규격은 content-design/brand.md의 '파일 규격'과 같다.
export const VIDEO_BITRATE = '3M'

// 콘솔이 주는 "키ID:시크릿" 한 줄을 HF_CREDENTIALS나 HF_API_KEY_SECRET에 통째로 넣어도 읽는다.
export function hfKeys(env) {
  const id = (env.HF_API_KEY_ID || '').trim()
  const secret = (env.HF_API_KEY_SECRET || '').trim()
  const joined = (env.HF_CREDENTIALS || (!id && secret.includes(':') ? secret : '')).trim()
  if (!joined) return { hfKeyId: id, hfSecret: secret }
  const at = joined.indexOf(':')
  return { hfKeyId: joined.slice(0, at).trim(), hfSecret: joined.slice(at + 1).trim() }
}

export function loadConfig(env = process.env) {
  const required = ['SLACK_BOT_TOKEN', 'SLACK_APP_TOKEN', 'SLACK_CHANNEL_ID', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY']
  const missing = required.filter((k) => !env[k])
  if (missing.length) throw new Error(`환경 변수가 비어 있습니다: ${missing.join(', ')}`)

  return {
    slackBotToken: env.SLACK_BOT_TOKEN,
    slackAppToken: env.SLACK_APP_TOKEN,
    channel: env.SLACK_CHANNEL_ID,
    approvers: (env.APPROVER_USER_IDS || '').split(',').map((s) => s.trim()).filter(Boolean),
    helpUser: (env.HELP_USER_ID || '').trim(),
    anthropicKey: env.ANTHROPIC_API_KEY,
    geminiKey: env.GEMINI_API_KEY,
    claudeModel: env.CLAUDE_MODEL || 'claude-opus-5-5',
    imageModel: env.IMAGE_MODEL || 'gemini-nano-banana-3',
    igToken: env.INSTAGRAM_ACCESS_TOKEN || '',
    igVersion: env.INSTAGRAM_API_VERSION || 'v27.0',
    publicBaseUrl: (env.PUBLIC_BASE_URL || '').replace(/\/+$/, ''),
    dailyCron: env.DAILY_CRON || '0 10 * * *',
    musicApi: (env.MUKU_API_URL || 'https://api2.muku.xyz/api/v2').replace(/\/+$/, ''),
    python: env.PYTHON_BIN || path.join(ROOT, '.venv/bin/python'),
    whisperModel: env.WHISPER_MODEL || 'small',
    dataDir: path.resolve(ROOT, env.DATA_DIR || 'data'),
    port: Number(env.PORT || 8080),
    googleKeyFile: env.GOOGLE_SERVICE_ACCOUNT_FILE ? path.resolve(ROOT, env.GOOGLE_SERVICE_ACCOUNT_FILE) : '',
    driveFolderId: folderIdOf(env.GOOGLE_DRIVE_FOLDER_ID),
    ...hfKeys(env),
    hfDailyLimit: Number(env.HF_DAILY_LIMIT || 10),
  }
}
