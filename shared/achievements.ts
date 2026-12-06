/** 업적·칭호: goals that unlock a title (shown next to the name) and a coin reward. */
export type AchStat = 'games' | 'wins' | 'weapons' | 'kills' | 'raidWins' | 'paintWins' | 'paint90' | 'rankPoints' | 'maps' | 'minigames' | 'attend' | 'themes' | 'seasonTier' | 'friends' | 'rankWins' | 'themeWins' | 'practiceBest'
export interface Achievement { id: string; emoji: string; name: string; desc: string; stat: AchStat; goal: number; title: string; coins: number }

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_battle', emoji: '⚔️', name: '첫 전투', desc: '전투를 1판 해요', stat: 'games', goal: 1, title: '새내기 화가', coins: 100 },
  { id: 'games_50', emoji: '🎖️', name: '전투 50판', desc: '전투를 50판 해요', stat: 'games', goal: 50, title: '베테랑', coins: 500 },
  { id: 'wins_10', emoji: '🏅', name: '승리 10번', desc: '전투에서 10번 이겨요', stat: 'wins', goal: 10, title: '승리의 붓', coins: 300 },
  { id: 'wins_100', emoji: '🏆', name: '승리 100번', desc: '전투에서 100번 이겨요', stat: 'wins', goal: 100, title: '전설의 화가', coins: 2000 },
  { id: 'kills_100', emoji: '🎯', name: '처치 100번', desc: '상대를 100번 쓰러뜨려요', stat: 'kills', goal: 100, title: '사냥꾼', coins: 800 },
  { id: 'weapons_10', emoji: '🖌️', name: '무기 10개', desc: '무기를 10개 그려요', stat: 'weapons', goal: 10, title: '무기 공방장', coins: 300 },
  { id: 'weapons_50', emoji: '🛠️', name: '무기 50개', desc: '무기를 50개 그려요', stat: 'weapons', goal: 50, title: '무기 장인', coins: 1500 },
  { id: 'raid_1', emoji: '👹', name: '괴물 사냥', desc: '보스 레이드에서 처음 이겨요', stat: 'raidWins', goal: 1, title: '괴물 사냥꾼', coins: 500 },
  { id: 'raid_10', emoji: '🐉', name: '보스 킬러', desc: '보스 레이드에서 10번 이겨요', stat: 'raidWins', goal: 10, title: '보스 킬러', coins: 2000 },
  { id: 'paint_1', emoji: '🖍️', name: '땅따먹기 승리', desc: '색칠 땅따먹기에서 이겨요', stat: 'paintWins', goal: 1, title: '페인트 마스터', coins: 300 },
  { id: 'paint_90', emoji: '🌈', name: '온 세상 칠하기', desc: '땅따먹기에서 우리 팀이 90% 이상 칠해요', stat: 'paint90', goal: 1, title: '온 세상을 칠한 자', coins: 1500 },
  { id: 'rank_win', emoji: '🥊', name: '랭크전 첫 승', desc: '랭크전에서 이겨요', stat: 'rankWins', goal: 1, title: '도전자', coins: 300 },
  { id: 'rank_gold', emoji: '🥇', name: '골드 달성', desc: '랭크전 골드 티어(1500 RP)', stat: 'rankPoints', goal: 1500, title: '골드 화가', coins: 1500 },
  { id: 'rank_master', emoji: '👑', name: '마스터 달성', desc: '랭크전 마스터 티어(2500 RP)', stat: 'rankPoints', goal: 2500, title: '마스터', coins: 5000 },
  { id: 'map_1', emoji: '🗺️', name: '지도 제작자', desc: '맵 제작소에서 맵을 저장해요', stat: 'maps', goal: 1, title: '지도 제작자', coins: 200 },
  { id: 'mini_20', emoji: '🎮', name: '놀이왕', desc: '미니게임 보상을 20번 받아요', stat: 'minigames', goal: 20, title: '놀이왕', coins: 400 },
  { id: 'attend_30', emoji: '📅', name: '개근상', desc: '출석 체크 30번', stat: 'attend', goal: 30, title: '개근상', coins: 1000 },
  { id: 'theme_10', emoji: '🍭', name: '주제 마스터', desc: '오늘의 주제로 10번 그려요', stat: 'themes', goal: 10, title: '주제 마스터', coins: 800 },
  { id: 'season_30', emoji: '🌟', name: '시즌 정복', desc: '시즌 패스 30단계', stat: 'seasonTier', goal: 30, title: '시즌 정복자', coins: 2000 },
  { id: 'theme_win', emoji: '👑', name: '오늘의 화가', desc: '오늘의 주제 전시관에서 하루 1위를 해요', stat: 'themeWins', goal: 1, title: '오늘의 화가', coins: 500 },
  { id: 'practice_300', emoji: '🎯', name: '연습장 강타', desc: '연습장 도전에서 300점 넘기기', stat: 'practiceBest', goal: 300, title: '연습벌레', coins: 300 },
  { id: 'friends_5', emoji: '👫', name: '친구 부자', desc: '친구 5명 사귀기', stat: 'friends', goal: 5, title: '인싸', coins: 300 },
]
