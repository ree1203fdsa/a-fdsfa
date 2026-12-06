/**
 * English (beta): swaps the Korean text on screen for English while the page runs.
 * The game is written in Korean; this layer translates known phrases in text, placeholders and tooltips.
 * Anything not in the list stays Korean.
 */
const EN: Record<string, string> = {
  // ── lobby & menus ──
  '무기 제작소': 'Weapon Workshop', '나만의 무기를 그려보세요!': 'Draw your own weapon!', '빠른 대전': 'Quick Battle', '지금 바로 전투 시작!': 'Start a battle now!',
  '랭킹': 'Ranking', '최고의 플레이어가 되어보세요!': 'Become the best player!', '상점': 'Shop', '다양한 아이템을 만나보세요!': 'Check out lots of items!',
  '전투 시작!': 'Battle Start!', '전투 시작': 'Start Battle', '시작!': 'Go!', '전투': 'Battle', '메뉴': 'Menu', '알림': 'Alerts', '설정': 'Settings', '친구': 'Friends',
  '시즌 랭킹': 'Season Ranking', '더보기 ›': 'More ›', '내 순위:': 'My rank:', '이번 시즌 기록이 아직 없어요.': 'No records this season yet.', '첫 번째 1위가 되어 보세요!': 'Be the first #1!',
  '컬러워즈 시즌 1 오픈!': 'ColorWars Season 1 is open!', '지금 바로 참여하세요!': 'Join now!', '게임 방법!': 'How to Play!', '게임 방법': 'How to Play', '자세히 보기 ›': 'Details ›',
  '직접 무기를 그려서': 'Draw your own weapon', '그 무기로 대결하세요!': 'and fight with it!', '그림을 그리고,': 'Draw a picture,', '무기로 변환하여 전투': 'turn it into a weapon and battle',
  '오늘의 미션': "Today's Missions", '받기': 'Claim', '초기화까지': 'Resets in', '메시지를 입력하세요...': 'Type a message...', '불러오는 중...': 'Loading...',
  '로비': 'Lobby', '로비로': 'To lobby', '무기 보관함': 'Weapon Storage', '맵 제작소': 'Map Maker', '3D 무기 뷰어': '3D Weapon Viewer', '플레이': 'Play', '미니게임 월드': 'Minigame World',
  '길드': 'Guild', '시즌 패스': 'Season Pass', '업적·칭호': 'Achievements & Titles', '미션': 'Missions', '출석 체크': 'Attendance', '리플레이': 'Replays', '무기 갤러리': 'Weapon Gallery',
  '무기 도감': 'Weapon Codex', '무기 대회': 'Weapon Contest', '캐릭터 만들기': 'Create Character', '캐릭터 꾸미기': 'Customize Character', 'OST 음악실': 'OST Music Room', '프로필': 'Profile',
  '우편함': 'Mailbox', '쿠폰 입력': 'Enter Coupon', '운영팀 메시지': 'Messages from the Team', '고객지원': 'Support', '로그아웃': 'Log out', '로그아웃할까요?': 'Log out?',
  '처음 10분 길잡이': 'First 10 Minutes Guide', '첫 무기 만들기': 'Make your first weapon', '아무거나 그려도 괜찮아요. 지우개도 무료!': 'Draw anything. The eraser is free!',
  '연습장에서 익히기': 'Learn in the practice range', '쓰러지지 않는 곳에서 조작을 하나씩 눌러 봐요.': "Try each control where you can't go down.", '쉬운 AI와 첫 대전': 'First battle vs easy AI',
  '이제 진짜 전투! 쉬움 난이도로 시작해요.': 'A real battle! Start on Easy.', '하나씩 해내면 랭킹·시즌 같은 메뉴가 열려요 ·': 'Finish these to unlock Ranking, Season and more ·', '다 열어 두기': 'Unlock all',
  '관리자 메뉴': 'Admin Menu', '관리자 센터': 'Admin Center', '일반 유저로 플레이': 'Play as a normal player', '관리자로 플레이': 'Play as admin',
  // ── workshop ──
  '그림 도구': 'Drawing Tools', '색상': 'Color', '직접 고르기': 'Pick your own', '선 굵기': 'Line Width', '취소': 'Undo', '다시': 'Redo', '새 종이': 'New Paper', '무기 이름': 'Weapon Name',
  '무기 종류': 'Weapon Type', '종이': 'Paper', '3D로 변환': 'Convert to 3D', '보관함으로 이동': 'Go to Storage', '불러오기': 'Load', '그림 저장': 'Save Drawing', '오늘의 주제': "Today's Theme",
  '이름을 지어 주세요 (나중에 정해도 돼요)': 'Name it (you can decide later)', '자동 추천 (그림을 보고 골라 줘요)': 'Auto (picked from your drawing)', '(레벨이 오르면 새 종이가 열려요)': '(new paper unlocks as you level up)',
  '실행 취소 (Ctrl+Z)': 'Undo (Ctrl+Z)', '다시 실행 (Ctrl+Y)': 'Redo (Ctrl+Y)', '새 종이로 바꿀까요?': 'Start on new paper?', '그리던 그림이 있어요': 'You have an unfinished drawing',
  '이어서 그리기': 'Keep drawing', '새로 그리기': 'Start over', '저장한 그림': 'Saved Drawings', '제작소 준비 중...': 'Getting the workshop ready...', '종이 이동': 'Move paper', '축소': 'Zoom out', '확대': 'Zoom in', '원래 크기로': 'Reset zoom',
  '먼저 무기를 그려 주세요!': 'Draw a weapon first!', '먼저 그림을 그려 주세요.': 'Draw something first.', '종이를 새로 꺼냈어요.': 'Took out a new sheet of paper.',
  '지우개 무료 체험 중!': 'Free eraser trial!', '일반 볼펜 선은 지울 수 없어요. 지우개(400코인)를 사면 지울 수 있어요.': "Ballpoint lines can't be erased. Buy the eraser (400 coins) to erase.",
  '무기 분석 중': 'Analyzing weapon', '분석 과정': 'Analysis steps', '로컬 AI 분석': 'Local AI analysis', '외곽선 분석': 'Outline analysis', '주요 형태 추출': 'Main shape extraction', '무기 구조 분석': 'Weapon structure',
  '손잡이와 날 구분': 'Handle vs blade', '무기 유형 분류': 'Weapon type', '크기와 비율 분석': 'Size and ratio', '기본 모델 선택': 'Base model', '색상과 패턴 적용': 'Colors and patterns', '3D 모델 생성': '3D model', '미리보기 표시': 'Preview',
  '3D 무기 완성!': '3D Weapon Ready!', '보관함에 추가': 'Add to Storage', '다시 그리기': 'Redraw', '휴대폰에 저장': 'Save to phone', '모양 보정하기': 'Adjust shape', '회전': 'Rotate', '두께': 'Thickness', '크기': 'Size',
  '좌우 뒤집기': 'Flip horizontally', '위아래 바꾸기': 'Flip vertically', '무기 종류 (바꾸면 능력치가 달라져요)': 'Weapon type (changes the stats)', '추천 연습': 'Practice goal', '하나 더 만들기': 'Make another', '보관함 보기': 'View storage',
  '무기를 보관함에 넣었어요!': 'Weapon added to storage!', '드래그해서 돌려 보고, 휠이나 두 손가락으로 확대해 보세요': 'Drag to spin, scroll or pinch to zoom', '그림으로 돌아가기': 'Back to drawing',
  '오늘의 주제 전시관에 올려서 투표 받기': "Show it in today's theme exhibition for votes",
  // stats & weapon styles
  '공격력': 'Attack', '공격 속도': 'Attack Speed', '공격 범위': 'Area', '사거리': 'Range', '무게': 'Weight', '방어력': 'Defense', '특수 능력 (Q)': 'Special (Q)',
  '빠른 연타형': 'Fast Combo', '긴 사거리형': 'Long Range', '넓은 범위형': 'Wide Sweep', '한 방 묵직형': 'Heavy Hitter', '튼튼한 방어형': 'Sturdy Guard',
  // ── play ──
  'AI 대전': 'AI Battle', '친구와 플레이': 'Play with Friends', '친구와 대전': 'Friend Battle', '랭크전': 'Ranked', '연습장': 'Practice Range', '스토리 모드': 'Story Mode', 'AI 난이도': 'AI Difficulty',
  '쉬움': 'Easy', '보통': 'Normal', '어려움': 'Hard', '전문가': 'Expert', '전설': 'Legend', '무작위': 'Random', '팀 구성': 'Teams', '게임 방식': 'Game Mode', '팀 대전': 'Team Battle', '색칠 땅따먹기': 'Paint Turf', '보스 레이드': 'Boss Raid',
  '어려울수록 보상이 많아요.': 'Harder means bigger rewards.', '느리게 반응하고 단순하게 공격해요.': 'Reacts slowly and attacks simply.', '기본 공격과 방어를 해요.': 'Attacks and blocks normally.',
  '피하고 거리를 조절해요.': 'Dodges and controls distance.', '공격을 읽고 반격해요.': 'Reads your attacks and counters.', '팀으로 움직이고 약한 적을 노려요.': 'Moves as a team and targets the weak.',
  '상대 팀을 모두 쓰러뜨리면 승리': 'Knock out the whole enemy team to win', '바닥을 더 넓게 칠한 팀이 승리': 'The team that paints more floor wins', '중간에 나가면 진 것으로 처리돼요': 'Leaving early counts as a loss',
  '상대를 기다리는 중...': 'Waiting for an opponent...', '그만 찾기': 'Stop searching', '랭크 순위': 'Ranked Leaderboard', '최고 티어예요!': "You're at the top tier!", '티어': 'Tier',
  // ── battle ──
  '공격': 'Attack', '강공격': 'Strong Attack', '방어': 'Block', '점프': 'Jump', '달리기': 'Run', '회피': 'Dodge', '미끄러지기': 'Slide', '미끄럼': 'Slide', '특수 기술': 'Special', '특수': 'Special',
  '재장전': 'Reload', '나가기': 'Leave', '쓰러졌어요!': 'Knocked out!', '처치!': 'Knockout!', '더블 처치!': 'Double Knockout!', '트리플 처치!': 'Triple Knockout!', '준비!': 'Ready!', '준비 완료!': 'Ready!',
  '전투에서 나갈까요?': 'Leave the battle?', '지금 나가면 패배로 처리되고 보상을 받을 수 없어요.': "Leaving now counts as a loss and you won't get rewards.", '전투에 연결하는 중...': 'Connecting to the battle...',
  '휴대폰을 가로로 돌려 주세요': 'Please turn your phone sideways', '전투는 가로 화면에서 더 편해요': 'Battles are easier in landscape', '관전 중': 'Spectating', '감정 표현 (T)': 'Emotes (T)',
  '이동하기': 'Move', '왼쪽 조이스틱': 'Left joystick', '마우스 왼쪽 클릭': 'Left click', '마우스 오른쪽 클릭': 'Right click', '왼쪽 클릭을 꾹 눌렀다 떼기': 'Hold left click, then release',
  '공격 버튼': 'Attack button', '방어 버튼': 'Block button', '점프 버튼': 'Jump button', '달리기 버튼': 'Run button', '회피 버튼': 'Dodge button', '미끄럼 버튼': 'Slide button', '공격 버튼 꾹 눌렀다 떼기': 'Hold the attack button, then release',
  '조작 연습': 'Controls practice', '접기': 'Hide', '펼치기': 'Show', '10초 도전': '10-Second Challenge', '10초 동안 최대한 세게!': 'Hit as hard as you can for 10 s!', '도전 시작': 'Start', '다시 도전': 'Try again',
  '방금': 'Last', '최고': 'Best', '연습장은 보상과 기록이 없어요.': 'No rewards or records in practice.', '❤️ 체력이 저절로 차고, 쓰러지지 않아요. 허수아비는 공격하지 않아요.': "❤️ Health refills and you can't go down. Dummies don't attack.",
  '연습 끝! 쉬운 AI 대전 하러 가기 ›': 'Practice done! Try an easy AI battle ›', '(게이지가 저절로 차요)': '(gauge fills by itself)', '새 기록': 'New record',
  // ── settings ──
  '계정': 'Account', '조작': 'Controls', '언어': 'Language', '배경음악': 'Music', '효과음': 'Sound Effects', '그래픽 품질': 'Graphics', '카메라 감도': 'Camera Sensitivity', '화면 밝기': 'Brightness',
  '자동 달리기': 'Auto Run', '색약 모드': 'Colorblind Mode', 'PC 키 설정': 'PC Keys', '모바일 버튼': 'Mobile Buttons', '버튼 크기': 'Button Size', '기본값으로 되돌리기': 'Reset to default', '키를 누르세요': 'Press a key',
  '낮음 (빠름)': 'Low (fast)', '높음 (선명)': 'High (sharp)', '낮음': 'Low', '높음': 'High', '비밀번호 변경': 'Change Password', '현재 비밀번호': 'Current password', '새 비밀번호': 'New password', '새 비밀번호 확인': 'Confirm new password',
  '복구 코드': 'Recovery Code', '새 복구 코드 만들기': 'Make a new recovery code', '이메일 인증': 'Email Verification', '계정 탈퇴': 'Delete Account', '개인정보': 'Privacy', '최근 로그인 기록': 'Recent logins',
  '구글 계정 연결': 'Google Account', 'Google 계정 연결하기': 'Link Google account', '연결 끊기': 'Unlink', '튜토리얼 다시 보기': 'Replay tutorial', '접속 상태 공개': 'Show online status', '게임 초대 받기': 'Receive game invites',
  '알림 받기': 'Notifications', '설정을 저장하지 못했어요.': "Couldn't save settings.", '저장했어요.': 'Saved.',
  // ── auth ──
  '로그인': 'Log in', '회원가입': 'Sign up', '아이디': 'Username', '비밀번호': 'Password', '닉네임': 'Nickname', '비밀번호 확인': 'Confirm password', '또는': 'or', 'Google로 로그인': 'Sign in with Google',
  '아이디를 입력하세요': 'Enter your username', '비밀번호를 입력하세요': 'Enter your password', '비밀번호를 잊었어요': 'Forgot password', '아이디와 비밀번호를 입력해 주세요.': 'Enter your username and password.',
  '가입하기': 'Create account', '중복 확인': 'Check', '전체 동의': 'Agree to all', '[필수] 이용약관 동의': '[Required] Terms of Service', '[필수] 개인정보 처리 안내 동의': '[Required] Privacy notice', '이미 계정이 있나요?': 'Already have an account?',
  '영문 소문자, 숫자 4~16자': '4–16 lowercase letters or numbers', '영문+숫자 8자 이상': '8+ letters and numbers', '한글, 영문, 숫자 2~10자': '2–10 Korean letters, English letters or numbers', '한 번 더 입력하세요': 'Type it again',
  '구글 계정으로 시작하기': 'Start with Google', '시작하기': 'Start', '복구 코드를 적어 두세요': 'Write down your recovery code', '적어 뒀어요, 시작!': "Got it, let's go!", '컬러워즈에 접속하는 중...': 'Connecting to ColorWars...',
  '다른 기기에서 접속했어요': 'Opened on another device', '여기서 계속하기': 'Continue here', '점검 중이에요': 'Under maintenance', '다시 확인하기': 'Check again',
  // ── shop & storage ──
  '보유 코인': 'Coins', '구매': 'Buy', '구매할까요?': 'Buy this?', '구매 완료!': 'Purchased!', '장착하기': 'Equip', '장착 중': 'Equipped', '장착!': 'Equipped!', '보관함 확장': 'Expand Storage', '보석 상점': 'Gem Shop',
  '판매 종료': 'No longer sold', '한정': 'Limited', '할인': 'Sale', '가격': 'Price', '아직 만든 무기가 없어요': 'No weapons yet', '무기 이름 검색': 'Search weapon name', '모든 종류': 'All types', '최근 제작순': 'Newest',
  '공격력순': 'By attack', '공격 속도순': 'By speed', '사거리순': 'By range', '방어력순': 'By defense', '이름순': 'By name', '무기 만들기': 'Make a weapon', '이름 없음': 'Untitled',
  // ── common ──
  '확인': 'OK', '닫기': 'Close', '다음': 'Next', '이전': 'Back', '건너뛰기': 'Skip', '알겠어요!': 'Got it!', '삭제': 'Delete', '저장 중...': 'Saving...', '저장됨': 'Saved', '보내기': 'Send', '다시 시도': 'Try again',
  '뒤로 가기': 'Go back', '문제가 생겼어요.': 'Something went wrong.', '서버 응답이 없어요. 잠시 후 다시 시도해 주세요.': 'The server is not responding. Please try again soon.', '게임 서버에 다시 연결하는 중...': 'Reconnecting to the game server...',
  '비밀번호 보기': 'Show password', '비밀번호 숨기기': 'Hide password', '화면을 불러오지 못했어요': "Couldn't load this screen", '다시 불러오기': 'Reload', '오프라인': 'Offline', '나': 'Me',
}

const KEYS = Object.keys(EN).filter((k) => k.length >= 2).sort((a, b) => b.length - a.length)
const HANGUL = /[가-힣]/
const RES = new Map(KEYS.map((k) => [k, new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')]))
const original = new WeakMap<Node, string>()
const attrOriginal = new WeakMap<Element, Record<string, string>>()
const ATTRS = ['placeholder', 'title', 'aria-label']

export function translate(text: string): string {
  if (!HANGUL.test(text)) return text
  const t = text.trim()
  if (EN[t]) return text.replace(t, EN[t])
  // Replace known phrases only where they stand as whole words (not glued to other
  // Korean letters, like 친구 in 친구들과), and keep the result only if no Korean is
  // left: a line is either fully English or left in Korean, never a mix.
  let out = text
  for (const k of KEYS) {
    if (!out.includes(k)) continue
    out = out.replace(RES.get(k)!, (m: string, i: number, all: string) =>
      HANGUL.test(all[i - 1] ?? '') || HANGUL.test(all[i + m.length] ?? '') ? m : EN[k])
  }
  return HANGUL.test(out) ? text : out
}
/** Player-made text (chat, nicknames, weapon names) is marked translate="no" and left alone. */
function skipped(n: Node) {
  const el = n.nodeType === Node.ELEMENT_NODE ? (n as Element) : n.parentElement
  return !!el?.closest('[translate="no"]')
}

function walk(root: Node, on: boolean) {
  if (root.nodeType === Node.TEXT_NODE) return fixText(root as Text, on)
  if (root.nodeType !== Node.ELEMENT_NODE) return
  const el = root as Element
  if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable) return
  if (on && el.getAttribute('translate') === 'no') return
  fixAttrs(el, on)
  for (const c of Array.from(el.childNodes)) walk(c, on)
}
function fixText(n: Text, on: boolean) {
  const cur = n.data
  if (on) {
    if (!HANGUL.test(cur) || skipped(n)) return
    const tr = translate(cur)
    if (tr !== cur) { original.set(n, cur); n.data = tr }
  } else if (original.has(n)) {
    n.data = original.get(n)!
    original.delete(n)
  }
}
function fixAttrs(el: Element, on: boolean) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a)
    if (on) {
      if (!v || !HANGUL.test(v) || skipped(el)) continue
      const tr = translate(v)
      if (tr === v) continue
      const o = attrOriginal.get(el) ?? {}
      o[a] = v
      attrOriginal.set(el, o)
      el.setAttribute(a, tr)
    } else {
      const o = attrOriginal.get(el)?.[a]
      if (o) el.setAttribute(a, o)
    }
  }
}

let observer: MutationObserver | null = null
let current = 'ko'

/** Turns English on or off for the whole page (and remembers it for the login screen). */
export function setLanguage(lang: string) {
  const on = lang === 'en'
  try { localStorage.setItem('cw:lang', on ? 'en' : 'ko') } catch { /* ignore */ }
  if ((on ? 'en' : 'ko') === current) return
  current = on ? 'en' : 'ko'
  document.documentElement.lang = current
  observer?.disconnect()
  observer = null
  walk(document.body, on)
  if (!on) return
  observer = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') fixText(m.target as Text, true)
      else if (m.type === 'attributes') fixAttrs(m.target as Element, true)
      else m.addedNodes.forEach((n) => walk(n, true))
    }
  })
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
}

export function savedLanguage() {
  try { return localStorage.getItem('cw:lang') ?? 'ko' } catch { return 'ko' }
}
