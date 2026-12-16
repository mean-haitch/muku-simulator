# MUKU 마케팅봇: 신입 마케터 김석봉

매일 오전 10시(KST)에 인스타 콘텐츠 3개(트랙 소개 릴스 1개, 이미지 콘텐츠 2개)를 만들고, Slack에서 수정과 승인을 거쳐 게시합니다.

**무엇을 쓰고 어떻게 보이게 할지는 [content-design/](content-design/README.md) 문서에서 관리합니다.** 봇이 그 문서를 읽고 만듭니다.

1. 콘텐츠마다 별도 스레드가 열립니다. 선정 이유와 출처, 이미지나 영상, 캡션, 버튼이 들어 있습니다.
2. 스레드에 댓글을 남기면 반영해 새 버전(v2, v3…)을 올립니다.
   예: "2번 장 제목을 더 크게", "캡션 짧게", "v1로 되돌려줘". 이미지 콘텐츠에는 사진을 첨부해 넣어 달라고 할 수 있습니다.
   릴스 예: "후렴부터 시작해줘", "가사가 조금 늦어", "첫 문장 바꿔줘", "캡션에 @아이디 넣어줘".
3. 초안마다 **중복 검수** 결과가 붙습니다. 인스타 계정의 게시물과 봇이 만든 초안을 함께 비교합니다.
   - 봇이 고른 소재가 이미 다룬 내용이면 만들지 않고 다른 소재를 찾습니다. 사람이 요청한 주제는 만들되 경고를 붙입니다.
   - 승인한 순간에도 그사이 올라온 게시물이 있는지 확인합니다. 겹치거나 확인할 수 없으면 멈추고 **그래도 게시** 버튼을 보여 줍니다.
4. **승인하고 게시**를 누르면 그 버전이 인스타에 올라갑니다. 말로 하는 승인은 게시로 이어지지 않습니다.

채널에서 봇을 멘션해 바로 만들 수도 있습니다. 답과 결과물은 멘션한 메시지의 스레드에 올라오고, 봇이 읽은 글에는 👀가, 작업 중일 때는 봇이 쓴 답에 :loading:이 붙었다가 끝나면 사라집니다. 봇이 한 번이라도 말한 스레드에서는 태그 없이 답글만 달아도 이어서 일하고, 팀원끼리 나누는 말에는 끼어들지 않습니다.
- `@김석봉 오늘`: 오늘 분량
- `@김석봉 트랙 <곡 제목>`: 그 곡의 릴스. 제목을 빼면 봇이 고릅니다.
- `@김석봉 이미지 <주제>`: 이미지 콘텐츠
- 평소 말로 해도 됩니다. 예: "잔잔한 곡으로 하나 만들어줘". 종류를 말하지 않으면 트랙 릴스를 만들고, 인사나 질문에는 답만 합니다.

## 설정

`.env.example`을 `.env`로 복사해 채웁니다.

### Slack
1. https://api.slack.com/apps → Create New App → From a manifest → `slack-manifest.json` 붙여넣기
2. Install App → Bot User OAuth Token(`xoxb-`)을 `SLACK_BOT_TOKEN`에
3. Basic Information → App-Level Tokens에서 `connections:write` 권한으로 발급한 토큰(`xapp-`)을 `SLACK_APP_TOKEN`에
4. 채널에서 `/invite @신입 마케터 김석봉`으로 초대하고, 채널 이름을 눌러 정보 창 맨 아래의 채널 ID(`C…`)를 `SLACK_CHANNEL_ID`에
5. 게시를 승인할 사람의 사용자 ID를 `APPROVER_USER_IDS`에. **비워두면 채널의 누구나 게시할 수 있습니다.**

6. 문제가 생겼을 때 DM을 받을 사람의 사용자 ID를 `HELP_USER_ID`에. 오류, 게시 전 멈춤, 게시 여부 확인이 필요한 경우에 해당 메시지 링크와 함께 보내고, 원인을 모르면 스레드에서도 태그합니다. 부르는 이름은 `content-design/persona.md`의 `askName`입니다.

### AI
- `ANTHROPIC_API_KEY`: 소재 조사(웹 검색), 카피, 이미지 디자인, 댓글 해석
- `GEMINI_API_KEY`: 지금은 쓰지 않습니다. 문서의 `kind`를 `image`로 한 콘텐츠를 만들면 사진형 배경을 생성합니다(결제 필요). 값은 채워 둬야 봇이 시작됩니다.

### 구글 드라이브 에셋 (선택)
봇이 드라이브 폴더의 이미지(하위 폴더 포함)를 보고 이미지 콘텐츠에 골라 넣습니다. 읽기만 합니다.
1. https://console.cloud.google.com 에서 프로젝트를 만들거나 고릅니다.
2. API 및 서비스 → 라이브러리에서 **Google Drive API**를 사용 설정합니다.
3. IAM 및 관리자 → 서비스 계정 → 서비스 계정 만들기. 역할은 주지 않아도 됩니다.
4. 만든 계정 → 키 → 키 추가 → 새 키 만들기 → JSON. 받은 파일을 `secrets/google-service-account.json`에 둡니다(git에 올라가지 않습니다).
5. 드라이브에서 에셋 폴더를 서비스 계정 이메일(`...@...iam.gserviceaccount.com`)에 **뷰어**로 공유합니다. 공유 드라이브면 그 계정을 멤버로 추가합니다.
6. `.env`에 `GOOGLE_SERVICE_ACCOUNT_FILE=secrets/google-service-account.json`, `GOOGLE_DRIVE_FOLDER_ID=폴더 링크 또는 id`.

하위 폴더 이름과 파일 이름이 그대로 Claude에게 보이니 `아티스트/LEON/프로필.jpg`처럼 알아보기 쉽게 지어 주세요. 드라이브에서 파일 설명을 적어 두면 그것도 참고합니다. 목록은 10분마다 새로 읽고, 이미지는 최대 400개까지 봅니다. 쓰는 규칙은 `content-design/image-post.md`의 "드라이브 에셋"에 있습니다.

### Instagram
1. 계정을 프로페셔널(비즈니스 또는 크리에이터)로 전환
2. https://developers.facebook.com 에서 Business 유형 앱 생성
3. Instagram → API setup with Instagram business login → Generate token (`instagram_business_basic`, `instagram_business_content_publish` 권한)
4. 토큰을 `INSTAGRAM_ACCESS_TOKEN`에. 60일짜리이며 봇이 7일마다 갱신합니다.
5. `PUBLIC_BASE_URL`에 배포된 봇의 https 주소. 인스타 서버가 이 주소로 이미지를 가져갑니다. 파일은 게시하는 동안에만 열립니다.

Slack까지만 채워도 생성과 수정은 쓸 수 있습니다. Instagram 설정은 게시할 때와 기존 게시물을 중복 검수할 때 필요합니다. 연결 전에는 봇 기록만 비교합니다.

## 실행

릴스를 만들려면 `ffmpeg`와 Python 3.9~3.13이 필요합니다.

```bash
npm install
python3 -m venv .venv && .venv/bin/pip install -r tools/requirements.txt
npx hyperframes browser ensure
npm start
```

테스트는 `npm test`입니다. 음성 인식 모델(약 500MB)은 첫 릴스를 만들 때 한 번 내려받습니다. 노래는 이 컴퓨터에서 분석하고 외부로 보내지 않습니다. 가사, 소개글, 커버는 Claude에 전달됩니다.

### 슈퍼매치와 첨부 파일
부탁에 "슈퍼매치", 슈퍼매치 곡 제목이나 아티스트, `muku.xyz/super-matches/...` 링크가 있으면 muku.xyz가 쓰는 공개 API(`api2.muku.xyz`)에서 소개, 가사, 일정과 공식 소재(대표 이미지, 아티스트 사진, 히어로 영상, 가이드 음원, 반주)를 읽어 자유 디자인과 자유 영상에 씁니다. 부탁한 메시지나 같은 스레드에 올린 이미지, 음원, 영상 파일도 내려받아 씁니다. 받은 소재는 `data/materials/`, 첨부 파일은 `data/attachments/`에 보관합니다.

### 글꼴
릴스는 General Sans를 씁니다. 라이선스가 파일 재배포를 금지해 git에 넣지 않았습니다. https://www.fontshare.com/fonts/general-sans 에서 받아 `GeneralSans-Regular.otf`, `-Medium.otf`, `-Semibold.otf`를 `assets/fonts/`나 서버의 `/data/fonts/`에 넣으세요. 없으면 Pretendard로 만듭니다.

## 배포

항상 켜져 있는 컨테이너 **1개**로 띄웁니다(Railway, Fly.io, Render 등). Vercel 같은 서버리스에서는 동작하지 않습니다.
- `Dockerfile` 사용, 포트 8080을 https 도메인에 연결, 상태 확인 경로는 `/health`
- `/data`에 영구 볼륨 연결. 초안, 이미지, 영상, 갱신된 인스타 토큰이 저장되므로 없으면 재배포할 때 사라집니다.

## 바꿀 곳

| 바꾸고 싶은 것 | 파일 |
|---|---|
| 말투, MUKU 소개에 쓸 사실, 금지 사항, RSS 목록 | `content-design/brand.md` |
| Slack에서 쓰는 이름과 말투 | `content-design/persona.md` |
| 중복과 유사 콘텐츠의 기준 | `content-design/review.md` |
| 트랙 릴스의 곡 선정, 카피, 길이, 가사 움직임 | `content-design/track-reel.md` |
| 이미지 콘텐츠의 소재, 카피, 색 | `content-design/image-post.md` |
| 부탁받은 그림(아이콘, 배너 등)의 기준 | `content-design/free-design.md` |
| 부탁받은 영상(슈퍼매치 홍보 등)의 기준 | `content-design/free-video.md` |
| 트랙 릴스의 화면 배치 | `templates/track-reel/index.html` |

RSS를 추가할 때는 해당 매체의 이용 조건을 확인하세요.
