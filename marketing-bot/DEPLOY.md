# 김석봉 봇 서버 이전 안내 (개발자용)

지금은 민님 맥북에서 `npm start`로 돌고 있습니다. 맥이 잠들면 봇도 멈춰서, 항상 켜진 서버로 옮기려고 합니다.
코드 설명과 설정 방법은 [README.md](README.md)에 있고, 이 문서는 옮길 때 챙길 것만 모았습니다.

## 1. 어떤 프로그램인지

- Node 22 프로그램 하나입니다. Slack 채널에서 부르면 인스타용 이미지와 영상을 만들고, 승인되면 인스타에 올립니다.
- Slack과는 **Socket Mode**로 연결합니다. 봇이 Slack에 먼저 접속하므로 Slack용 공개 주소는 필요 없습니다.
- 영상은 서버 안에서 직접 만듭니다. 헤드리스 Chromium으로 화면을 그리고(HyperFrames), ffmpeg로 인코딩하고, Python(faster-whisper)으로 가사 음성을 인식합니다. 그래서 CPU와 메모리를 꽤 씁니다.
- 데이터는 SQLite 파일(`data/bot.db`) 하나와 생성물 폴더에 저장합니다. 외부 DB는 없습니다.

## 2. 서버 조건

| 항목 | 값 |
|---|---|
| 형태 | 항상 켜진 컨테이너 **1개**. 서버리스(Vercel, Lambda 등)는 안 됩니다 |
| 인스턴스 수 | **반드시 1개**. 2개가 뜨면 같은 메시지에 두 번 답하고, SQLite 파일도 깨질 수 있습니다 |
| CPU / 메모리 | 2 vCPU 이상, 메모리 4GB 이상 (8GB 권장). 4K 촬영본 변환과 영상 렌더링이 무겁습니다 |
| 영구 디스크 | `/data`에 연결, **50GB 이상**. 드라이브 원본(최대 2GB짜리 영상)을 받아 두고, 받은 뒤에도 5GB는 남아야 봇이 다운로드를 진행합니다 |
| 포트 | 8080을 https 도메인에 연결. 상태 확인 경로는 `/health` |
| 시간대 | 신경 쓰지 않아도 됩니다. 예약 작업은 코드에서 Asia/Seoul로 고정했습니다 |

Railway, Fly.io, Render처럼 Dockerfile로 띄우고 볼륨을 붙일 수 있는 곳이면 됩니다.

## 3. 빌드

- 폴더에 `Dockerfile`이 있습니다. Node 22, ffmpeg, Chromium, Python, 한글 글꼴(fonts-noto-cjk)을 설치합니다.
- `.dockerignore`가 `.env`, `data`, `secrets`를 이미지에서 뺍니다. 키는 이미지에 넣지 말고 아래 방법으로 주입해 주세요.
- 첫 영상을 만들 때 음성 인식 모델(약 500MB)을 한 번 내려받습니다.

## 4. 코드에 없는데 따로 받아야 하는 것

민님에게 안전한 경로(1Password 공유 등)로 받아 주세요. **Slack 채널이나 메일에 붙여 넣지 마세요.**

1. **환경 변수**: 맥의 `.env` 값을 그대로 옮깁니다. 이름과 설명은 [.env.example](.env.example)에 있습니다.
   - 필수: `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN`, `SLACK_CHANNEL_ID`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`
   - 사용 중: `HELP_USER_ID`, `INSTAGRAM_ACCESS_TOKEN`, `GOOGLE_DRIVE_FOLDER_ID`, `HF_API_KEY_SECRET`(힉스필드), `DAILY_CRON=off`(매일 10시 자동 생성 일시 중단)
   - 서버에서 새로 정할 값:
     - `PUBLIC_BASE_URL`: 서버의 https 주소. 인스타가 게시할 파일을 이 주소로 가져갑니다.
     - `DATA_DIR=/data`: Dockerfile에 이미 들어 있습니다.
     - `APPROVER_USER_IDS`: 지금은 비어 있어서 채널의 누구나 게시를 승인할 수 있습니다. 운영 전에 승인할 사람을 정해 주세요.
2. **구글 서비스 계정 키 JSON** (지금 맥의 `secrets/google-service-account.json`)
   - 서버의 시크릿 파일로 올리고, `GOOGLE_SERVICE_ACCOUNT_FILE`에 그 경로를 적습니다. 예: `/data/secrets/google-service-account.json`
3. **General Sans 글꼴 3개** (`GeneralSans-Regular.otf`, `-Medium.otf`, `-Semibold.otf`)
   - 라이선스 때문에 git에 넣지 않았습니다. 맥의 `assets/fonts/`에서 받거나 fontshare.com에서 내려받아, 서버의 `/data/fonts/`에 넣어 주세요.
   - 없어도 봇은 돌지만, 영상의 영문 글꼴이 Pretendard로 바뀝니다.

## 5. 옮길 데이터

맥의 `data/` 폴더는 3.9GB입니다. 다 옮길 필요는 없습니다.

| 경로 | 크기 | 옮길지 |
|---|---|---|
| `data/bot.db`, `bot.db-wal`, `bot.db-shm` | 4MB | **꼭 옮깁니다.** 초안, 버전, 승인 기록, 이미 답한 메시지 목록, 자동 갱신된 인스타 토큰이 있습니다. 봇을 끈 뒤에 세 파일을 같이 복사해 주세요 |
| `data/media`, `data/drafts` | 300MB | 지난 초안의 이미지와 영상입니다. 옛 초안을 고칠 일이 있으면 옮깁니다 |
| `data/drive`, `data/materials`, `data/tracks` | 3.6GB | 캐시라 옮기지 않아도 됩니다. 필요할 때 다시 받습니다 |

## 6. 전환 순서

1. 이미지 빌드와 볼륨, 시크릿 설정까지 마칩니다. **맥의 봇과 서버 봇이 동시에 켜지면 안 되니**, 서버 봇은 아직 켜지 않습니다.
2. 민님 맥의 봇을 끕니다.
3. `data/bot.db` 세 파일을 서버의 `/data/`로 복사합니다.
4. 서버 봇을 켭니다. 로그에 아래 줄이 나오면 정상입니다.
   - `구글 드라이브 에셋 N개를 찾았습니다`
   - `힉스필드를 씁니다 ...`
   - `김석봉 봇이 시작됐습니다. 매일 생성은 꺼져 있습니다 (DAILY_CRON=off)`
5. 채널에서 `@김석봉 안녕`으로 답이 오는지, 아무 스레드에서 석봉이를 태그해 답이 오는지 확인합니다.
6. 이미지 하나를 승인해 인스타 게시까지 되는지 봅니다(`PUBLIC_BASE_URL` 확인용).

## 7. 밖으로 나가는 연결

방화벽에서 아웃바운드를 막는 환경이면 다음을 열어 주세요.
`slack.com`과 `wss-*.slack.com`(Socket Mode), `api.anthropic.com`, `generativelanguage.googleapis.com`, `www.googleapis.com`과 `oauth2.googleapis.com`(드라이브), `graph.instagram.com`, `api2.muku.xyz`, `api.higgsfield.ai`, `huggingface.co`(음성 인식 모델 첫 다운로드)

## 8. 운영 메모

- 봇이 꺼지거나 연결이 끊긴 사이에 온 메시지는 다시 켜질 때 최대 6시간 전 것까지 찾아 처리합니다.
- 알 수 없는 오류로 프로세스가 죽으면 `HELP_USER_ID`에게 Slack DM을 보내고 종료합니다. 컨테이너가 자동으로 재시작되게 설정해 주세요.
- 테스트는 `npm test`로 돌립니다. 외부 API를 부르지 않습니다.
