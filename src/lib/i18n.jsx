import { createContext, useContext, useState } from 'react'

const T = {
  ko: {
    // Layout
    beanUnit: 'Bean',

    // DevPanel
    devLabel: 'Dev 테스트용',
    roles: { producer: 'Producer', beatmaker: 'Beat Maker', topliner: 'Topliner', fan: '팬' },
    langToggle: { ko: '한국어', en: 'English' },

    // Common
    backBtn: '뒤로가기',
    daysLeft: (n) => `D-${n} 마감`,

    submit: '제출하기',
    uploading: '업로드 중...',
    uploaded: (name) => `${name} 업로드됨`,
    uploadHint: 'WAV, MP3 · 최대 200MB',
    clickUpload: '클릭하여 파일 업로드',
    memo: '메모 (선택)',
    memoPlaceholder: '전달할 내용이 있으면 적어주세요',
    campStages: ['R1 트랙 제출', 'R1 트랙 선정', 'R2 탑라인 제출', '편집 & 정산'],
    inProgress: '진행 중',
    done: '완료',
    demoPreview: '대기 상태 미리보기 (데모용)',

    // CampCreate
    create: {
      roleLabel: 'Producer',
      title: '새 Song Camp 개설',
      subtitle: 'Beat Maker에게 트랙 제작을 의뢰하세요',
      steps: ['01 캠프 정보', '02 Bean 예치', '03 개설 완료'],
      campTitle: '캠프 제목',
      campTitlePlaceholder: 'ex. Summer Bop — 여름 감성의 팝 트랙',
      concept: '콘셉트 & 브리핑',
      conceptPlaceholder: '어떤 분위기의 트랙을 원하는지 자세히 설명해주세요. Beat Maker들이 참고합니다.',
      genre: '장르 (복수 선택)',
      mood: '무드',
      reference: '레퍼런스 트랙 (선택)',
      uploadFile: '클릭하여 파일 업로드 (MP3, WAV)',
      uploadedFile: 'reference_track.mp3 업로드됨',
      deposit: '제작금 예치',
      balance: '보유',
      escrowInfo: '예치된 Bean은 Escrow에 보관되며, 정산 완료 시 트랙메이커/탑라이너에게 자동 분배됩니다.',
      notEnough: 'Bean이 부족합니다. 충전이 필요해요.',
      popular: '인기',
      ctaCreate: (n) => `${n.toLocaleString()} Bean 예치하고 캠프 개설`,
      ctaCharge: 'Bean 충전 후 개설',
      genres: ['Pop', 'R&B', 'Hip-Hop', 'Electronic', 'Indie', 'Jazz'],
      moods: ['Uplifting', 'Melancholic', 'Energetic', 'Chill', 'Dark', 'Romantic'],
    },

    // CampDashboard
    dashboard: {
      roleLabel: 'Producer Dashboard',
      submissions: (n) => `${n}개 제출됨`,
      daysLeftLabel: '남은 일수',
      fanLikes: '팬 좋아요',
      stagesTitle: '진행 단계',
      briefTitle: '캠프 브리핑',
      stageBadge: 'R1 진행 중',
      depositedLabel: 'Bean 예치됨',
      cta: (n) => `제출된 트랙 보기 (${n}개)`,
      stages: [
        { label: 'R1: 트랙 제출', sub: '트랙메이커가 트랙을 업로드 중' },
        { label: 'R1: 트랙 선정', sub: '제출된 트랙 중 1개 선택' },
        { label: 'R2: 탑라인 제출', sub: '탑라이너가 아카펠라를 업로드 중' },
        { label: '편집', sub: '탑라인 구간 배치 + AI 믹싱' },
        { label: '정산', sub: 'Bean 자동 분배' },
      ],
    },

    // R1Select
    r1: {
      roleLabel: 'R1 · 트랙 선정',
      subtitle: (n) => `${n}개의 트랙 중 1개를 선정하세요. 팬 좋아요는 참고 지표입니다.`,
      selectedSummary: (t, m) => `"${t}" 선정 예정`,
      cta: '이 트랙으로 선정',
    },

    // R2Select
    r2: {
      roleLabel: 'R2 · 탑라인 선정',
      subtitle: '편집에 사용할 탑라인을 선택하세요. 복수 선택 후 구간별로 배치합니다.',
      selectedTrackLabel: '선정된 트랙',
      selectedSummary: (n) => `선택된 탑라이너 ${n}명 — 편집 화면에서 구간을 배치합니다`,
      cta: '편집으로 이동',
    },

    // Editor
    editor: {
      roleLabel: '편집 · 라이트 모드',
      backLabel: '탑라인 선정으로 돌아가기',
      subtitle: '각 구간에 탑라이너를 배치하세요. 드래그 또는 클릭으로 할당합니다.',
      mrLabel: 'MR',
      dropHint: '탑라이너를 여기에 드롭하세요',
      aiApply: 'AI 믹싱 적용하기',
      aiApplied: 'AI 믹싱 적용됨 — 음정 보정 + 볼륨 밸런싱 완료',
      toplinerPanel: '탑라이너',
      assignedLabel: '구간 배치됨',
      cta: 'Export 및 정산 진행',
      minHint: (n) => `최소 3개 구간을 배치해야 Export할 수 있습니다 (${n}/3)`,
      shareLabel: (n) => `≈ ${n}% 지분`,
      fromLabel: '시작',
      toLabel: '끝',
      secUnit: 's',
      clipLength: (n) => `${n}s 클립`,
      placedAt: (n) => `@ ${n}s`,
      clickToPlace: '레인 클릭으로 배치',
      placedCount: (n) => `${n}개 클립 배치됨`,
    },

    // Settlement
    settlement: {
      roleLabel: '정산 & Export',
      subtitle: 'Confirm 후 Bean이 자동 분배되고 WAV 파일 다운로드가 시작됩니다.',
      exportTitle: (t) => `${t} — Final Mix`,
      aiBadge: 'AI 믹싱 완료',
      editBadge: (n) => `${n}개 구간 편집됨`,
      distTitle: 'Bean 분배 내역',
      total: (n) => `총 ${n.toLocaleString()} Bean`,
      trackMakerLabel: '트랙메이커 · 50%',
      toplinerLabel: (n) => `탑라이너 · ${n}%`,
      warning: 'Confirm 후 Bean 분배는 취소할 수 없습니다. 파일 다운로드는 Confirm 이후 활성화됩니다.',
      cta: 'Confirm & Bean 분배',
      confirmed: 'Bean 분배 완료!',
      downloadAR: 'AR 버전 다운로드',
      downloadAcapella: '아카펠라 버전 다운로드',
      arDesc: 'MR + 보컬 믹스',
      acapellaDesc: '보컬만',
    },

    // Done
    doneTitle: 'Song Camp 완료!',
    doneSubtitle: 'Bean 정산이 완료되었습니다. 모든 크리에이터에게 분배됩니다.',
    newCamp: '새 캠프 시작하기',

    // BeatMaker Brief
    bm: {
      roleLabel: 'Beat Maker · 트랙 제출',
      submitting: '트랙메이커가 트랙을 업로드 중',
      producerBrief: 'Producer 브리핑',
      rewardInfo: (n) => `${n.toLocaleString()} Bean`,
      rewardSub: '선정 시 50% 수령',
      referenceLabel: '레퍼런스 트랙',
      myTrack: '내 트랙 업로드',
      uploadedTrack: 'my_summer_beat.wav 업로드됨',
      uploadTrackHint: '클릭하여 트랙 업로드',
      uploadTrackSub: 'WAV, MP3 · 최대 200MB',
      bpmLabel: 'BPM',
      bpmPlaceholder: 'ex. 120',
      keyLabel: 'Key',
      keyPlaceholder: 'ex. Am, Cmaj',
      memoPlaceholder: 'Producer에게 전달할 내용이 있으면 적어주세요',
      cta: '트랙 제출하기',
    },

    // BeatMaker Waiting
    bmWait: {
      roleLabel: 'Beat Maker · 제출 완료',
      subtitle: '제작자가 트랙을 검토 중입니다',
      waitingTitle: '선정 결과 대기 중',
      waitingDesc: '제작자가 제출된 트랙을 검토하고 있어요',
      totalSubmissions: '총 8개 제출됨',
      selectionDeadline: 'D-2 선정 마감',
      selectedTitle: '내 트랙이 선정되었습니다!',
      selectedDesc: '제작자가 내 트랙을 선택했어요. 탑라이너 제출이 시작됩니다.',
      selectedBadge: '250 Bean 수령 예정 (정산 후)',
      notSelectedTitle: '이번엔 선정되지 않았어요',
      notSelectedDesc: '트랙은 반환되며 자유롭게 재활용할 수 있습니다.',
      myTrack: '내 제출 트랙',
      stagesTitle: '캠프 진행 현황',
      otherCamps: '다른 캠프 보기',
      demoWaiting: '대기 중',
      demoSelected: '선정됨',
      demoNotSelected: '미선정',
    },

    // Topliner Brief
    tl: {
      roleLabel: 'Topliner · 아카펠라 제출',
      producerBrief: 'Producer 브리핑',
      rewardSub: '사용 구간 시간 비율로 분배',
      rewardLabel: '탑라이너 합산 보상',
      selectedTrack: '선정된 MR 트랙',
      selectedBadge: '선정됨',
      mrToggleHint: 'MR off 시 레퍼런스용 아카펠라만, MR on 시 MR과 합쳐진 형태로 미리듣기',
      uploadLabel: '아카펠라 업로드',
      uploadedFile: 'my_topline_demo.wav 업로드됨',
      uploadHint: '클릭하여 아카펠라 파일 업로드',
      uploadSub: 'WAV, MP3 · 보컬 또는 허밍 모두 가능',
      styleLabel: '보컬 스타일',
      styles: ['Full vocal', 'Humming', 'Mixed'],
      memoPlaceholder: '제작자에게 전달할 내용이 있으면 적어주세요',
      warning: '제출된 아카펠라는 편집 목적으로만 사용됩니다. 외부 배포 시 민/형사상 책임이 발생할 수 있습니다.',
      cta: '아카펠라 제출하기',
    },

    // Topliner Waiting
    tlWait: {
      roleLabel: 'Topliner · 제출 완료',
      subtitleWaiting: '제작자가 탑라인을 편집 중입니다',
      subtitleDone: '정산이 완료되었습니다',
      waitingTitle: '편집 & 정산 대기 중',
      waitingDesc: '제작자가 탑라인을 구간별로 편집하고 있어요',
      confirmDeadline: 'D-3 Confirm 기한',
      autoSettle: 'Confirm 기한 내 미확인 시 자동 정산됩니다',
      settledTitle: '정산 완료!',
      settledDesc: 'Bean 이 지갑으로 입금되었습니다',
      shareDesc: '코러스 + Verse 2 구간 사용 · 33% 지분',
      mySubmission: '내 제출 아카펠라',
      stagesTitle: '캠프 진행 현황',
      stages: ['R1 트랙 선정', 'R2 아카펠라 제출', '편집 & Confirm', 'Bean 정산'],
      demoEditing: '편집 대기 중',
      demoSettled: '정산 완료',
    },

    // Fan
    fan: {
      campLabel: 'Song Camp',
      r1Tab: 'R1 트랙',
      r1Sub: '인스트루멘털',
      r2Tab: 'R2 탑라인',
      r2Sub: '아카펠라',
      likesNote: '좋아요는 제작자에게 참고 지표로만 노출됩니다. 선정에 직접 영향을 주지 않아요.',
      myLikes: (n) => `내가 좋아요 ${n}개`,
      submissions: (n) => `${n}개 제출`,
      mrOn: 'MR + 보컬',
      mrOff: '아카펠라만',
      campConcept: '여름 끝자락의 아쉬움과 설렘이 공존하는 팝 트랙. 밝고 경쾌하면서도 어딘가 쓸쓸한 느낌.',
    },

    // Mock data
    mock: {
      campTitle: 'Summer Bop — 여름 감성의 팝 트랙',
      campConcept: '여름 끝자락의 아쉬움과 설렘이 공존하는 팝 트랙. 밝고 경쾌하면서도 어딘가 쓸쓸한 느낌. 드럼은 미디엄 템포, 신스 리드 위주로 구성해주세요.',
      campConceptShort: '여름 끝자락의 아쉬움과 설렘이 공존하는 팝 트랙. 밝고 경쾌하면서도 어딘가 쓸쓸한 느낌.',
      refFile: 'reference_summer.mp3',
    },
  },

  en: {
    beanUnit: 'Bean',

    devLabel: 'Dev Testing',
    roles: { producer: 'Producer', beatmaker: 'Beat Maker', topliner: 'Topliner', fan: 'Fan' },
    langToggle: { ko: '한국어', en: 'English' },

    backBtn: 'Back',
    daysLeft: (n) => `${n}d left`,
    submit: 'Submit',
    uploading: 'Uploading...',
    uploaded: (name) => `${name} uploaded`,
    uploadHint: 'WAV, MP3 · Max 200MB',
    clickUpload: 'Click to upload',
    memo: 'Note (optional)',
    memoPlaceholder: 'Leave a message if needed',
    campStages: ['R1 Track Submit', 'R1 Track Select', 'R2 Topline Submit', 'Edit & Settle'],
    inProgress: 'In Progress',
    done: 'Done',
    demoPreview: 'Status Preview (demo)',

    create: {
      roleLabel: 'Producer',
      title: 'Create New Song Camp',
      subtitle: 'Commission a track from Beat Makers',
      steps: ['01 Camp Info', '02 Bean Deposit', '03 Done'],
      campTitle: 'Camp Title',
      campTitlePlaceholder: 'ex. Summer Bop — A feel-good summer pop track',
      concept: 'Concept & Brief',
      conceptPlaceholder: 'Describe the vibe you\'re going for. Beat Makers will use this as reference.',
      genre: 'Genre (multiple)',
      mood: 'Mood',
      reference: 'Reference Track (optional)',
      uploadFile: 'Click to upload file (MP3, WAV)',
      uploadedFile: 'reference_track.mp3 uploaded',
      deposit: 'Production Fee Deposit',
      balance: 'Balance',
      escrowInfo: 'Deposited Bean is held in Escrow and automatically distributed to track maker / topliners upon settlement.',
      notEnough: 'Not enough Bean. Please top up.',
      popular: 'Popular',
      ctaCreate: (n) => `Deposit ${n.toLocaleString()} Bean & Create Camp`,
      ctaCharge: 'Top up Bean to continue',
      genres: ['Pop', 'R&B', 'Hip-Hop', 'Electronic', 'Indie', 'Jazz'],
      moods: ['Uplifting', 'Melancholic', 'Energetic', 'Chill', 'Dark', 'Romantic'],
    },

    dashboard: {
      roleLabel: 'Producer Dashboard',
      submissions: (n) => `${n} tracks submitted`,
      daysLeftLabel: 'Days left',
      fanLikes: 'Fan likes',
      stagesTitle: 'Progress',
      briefTitle: 'Camp Brief',
      stageBadge: 'R1 In Progress',
      depositedLabel: 'Bean deposited',
      cta: (n) => `View Submitted Tracks (${n})`,
      stages: [
        { label: 'R1: Track Submission', sub: 'Beat makers uploading tracks' },
        { label: 'R1: Track Selection', sub: 'Pick 1 track from submissions' },
        { label: 'R2: Topline Submission', sub: 'Topliners uploading acapellas' },
        { label: 'Edit', sub: 'Arrange topline segments + AI mix' },
        { label: 'Settlement', sub: 'Auto Bean distribution' },
      ],
    },

    r1: {
      roleLabel: 'R1 · Track Selection',
      subtitle: (n) => `Select 1 track from ${n} submissions. Fan likes are for reference only.`,
      selectedSummary: (t, m) => `"${t}" will be selected`,
      cta: 'Select This Track',
    },

    r2: {
      roleLabel: 'R2 · Topline Selection',
      subtitle: 'Select toplines for editing. You can pick multiple and arrange them by section.',
      selectedTrackLabel: 'Selected Track',
      selectedSummary: (n) => `${n} topliners selected — arrange sections in the editor`,
      cta: 'Go to Editor',
    },

    editor: {
      roleLabel: 'Editor · Light Mode',
      backLabel: 'Back to Topline Selection',
      subtitle: 'Assign topliners to each section. Drag or click to assign.',
      mrLabel: 'MR',
      dropHint: 'Drop a topliner here',
      aiApply: 'Apply AI Mixing',
      aiApplied: 'AI Mixing Applied — Pitch correction + volume balancing done',
      toplinerPanel: 'Topliners',
      assignedLabel: 'sections assigned',
      cta: 'Export & Proceed to Settlement',
      minHint: (n) => `Assign at least 3 sections to export (${n}/3)`,
      shareLabel: (n) => `≈ ${n}% share`,
      fromLabel: 'Start',
      toLabel: 'End',
      secUnit: 's',
      clipLength: (n) => `${n}s clip`,
      placedAt: (n) => `@ ${n}s`,
      clickToPlace: 'Click lane to place',
      placedCount: (n) => `${n} clip(s) placed`,
    },

    settlement: {
      roleLabel: 'Settlement & Export',
      subtitle: 'After Confirm, Bean is distributed and WAV download begins.',
      exportTitle: (t) => `${t} — Final Mix`,
      aiBadge: 'AI Mix Applied',
      editBadge: (n) => `${n} sections edited`,
      distTitle: 'Bean Distribution',
      total: (n) => `Total ${n.toLocaleString()} Bean`,
      trackMakerLabel: 'Track Maker · 50%',
      toplinerLabel: (n) => `Topliner · ${n}%`,
      warning: 'Bean distribution cannot be undone after Confirm. File download is unlocked after Confirm.',
      cta: 'Confirm & Distribute Bean',
      confirmed: 'Bean Distributed!',
      downloadAR: 'Download AR Version',
      downloadAcapella: 'Download Acapella Version',
      arDesc: 'MR + Vocal mix',
      acapellaDesc: 'Vocal only',
    },

    doneTitle: 'Song Camp Complete!',
    doneSubtitle: 'Settlement is done. Bean has been distributed to all creators.',
    newCamp: 'Start New Camp',

    bm: {
      roleLabel: 'Beat Maker · Track Submission',
      submitting: 'Beat makers uploading tracks',
      producerBrief: 'Producer Brief',
      rewardInfo: (n) => `${n.toLocaleString()} Bean`,
      rewardSub: '50% paid upon selection',
      referenceLabel: 'Reference Track',
      myTrack: 'Upload My Track',
      uploadedTrack: 'my_summer_beat.wav uploaded',
      uploadTrackHint: 'Click to upload track',
      uploadTrackSub: 'WAV, MP3 · Max 200MB',
      bpmLabel: 'BPM',
      bpmPlaceholder: 'ex. 120',
      keyLabel: 'Key',
      keyPlaceholder: 'ex. Am, Cmaj',
      memoPlaceholder: 'Leave a message for the producer',
      cta: 'Submit Track',
    },

    bmWait: {
      roleLabel: 'Beat Maker · Submitted',
      subtitle: 'The producer is reviewing your track',
      waitingTitle: 'Awaiting Selection',
      waitingDesc: 'The producer is reviewing all submitted tracks',
      totalSubmissions: '8 tracks submitted in total',
      selectionDeadline: '2d left for selection',
      selectedTitle: 'Your track was selected!',
      selectedDesc: 'The producer picked your track. Topline submissions begin now.',
      selectedBadge: '250 Bean pending (after settlement)',
      notSelectedTitle: 'Not selected this time',
      notSelectedDesc: 'Your track is returned and you can reuse it freely.',
      myTrack: 'My Submitted Track',
      stagesTitle: 'Camp Progress',
      otherCamps: 'Browse Other Camps',
      demoWaiting: 'Waiting',
      demoSelected: 'Selected',
      demoNotSelected: 'Not Selected',
    },

    tl: {
      roleLabel: 'Topliner · Acapella Submission',
      producerBrief: 'Producer Brief',
      rewardSub: 'Distributed by section time ratio',
      rewardLabel: 'Topliner total reward',
      selectedTrack: 'Selected MR Track',
      selectedBadge: 'Selected',
      mrToggleHint: 'MR off: acapella only · MR on: mixed with the selected track',
      uploadLabel: 'Upload Acapella',
      uploadedFile: 'my_topline_demo.wav uploaded',
      uploadHint: 'Click to upload acapella',
      uploadSub: 'WAV, MP3 · Vocal or humming accepted',
      styleLabel: 'Vocal Style',
      styles: ['Full vocal', 'Humming', 'Mixed'],
      memoPlaceholder: 'Leave a message for the producer',
      warning: 'Submitted acapellas are for editing only. Unauthorized distribution may result in legal liability.',
      cta: 'Submit Acapella',
    },

    tlWait: {
      roleLabel: 'Topliner · Submitted',
      subtitleWaiting: 'The producer is editing the toplines',
      subtitleDone: 'Settlement is complete',
      waitingTitle: 'Awaiting Edit & Settlement',
      waitingDesc: 'The producer is arranging topline sections',
      confirmDeadline: '3d left for Confirm',
      autoSettle: 'Auto-settlement triggers if Confirm is not done in time',
      settledTitle: 'Settlement Complete!',
      settledDesc: 'Bean has been sent to your wallet',
      shareDesc: 'Chorus + Verse 2 used · 33% share',
      mySubmission: 'My Submitted Acapella',
      stagesTitle: 'Camp Progress',
      stages: ['R1 Track Selected', 'R2 Acapella Submitted', 'Edit & Confirm', 'Bean Settlement'],
      demoEditing: 'Awaiting Edit',
      demoSettled: 'Settled',
    },

    fan: {
      campLabel: 'Song Camp',
      r1Tab: 'R1 Tracks',
      r1Sub: 'Instrumental',
      r2Tab: 'R2 Toplines',
      r2Sub: 'Acapella',
      likesNote: 'Likes are shown to the producer as reference only. They don\'t affect the final selection.',
      myLikes: (n) => `You liked ${n}`,
      submissions: (n) => `${n} submissions`,
      mrOn: 'MR + Vocal',
      mrOff: 'Acapella only',
      campConcept: 'A pop track capturing the bittersweet feeling of summer\'s end — bright and playful yet quietly melancholic.',
    },

    mock: {
      campTitle: 'Summer Bop — A Feel-Good Summer Pop Track',
      campConcept: 'A pop track capturing the bittersweet feeling of summer\'s end — bright and playful yet quietly melancholic. Medium tempo drums, synth-lead driven. Keep it groovy.',
      campConceptShort: 'A pop track capturing the bittersweet feeling of summer\'s end — bright and playful yet quietly melancholic.',
      refFile: 'reference_summer.mp3',
    },
  },
}

const LangContext = createContext({ lang: 'ko', setLang: () => {} })

export function LangProvider({ children }) {
  const [lang, setLang] = useState('ko')
  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>
}

export function useLang() {
  return useContext(LangContext)
}

export function useT() {
  const { lang } = useContext(LangContext)
  return T[lang]
}
