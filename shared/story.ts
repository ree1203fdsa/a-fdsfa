import type { AiDifficulty, WeaponType } from './constants.ts'

/** 스토리 모드: "물감이 사라진 세상" — 3 chapters, 12 stages. */
export interface Stage {
  id: number
  chapter: number
  title: string
  mapId: string
  intro: string
  outro: string
  difficulty: AiDifficulty
  enemies: WeaponType[]
  ally?: boolean
  boss?: boolean
  rule?: 'team' | 'paint' | 'raid'
  coins: number
  gems: number
}

export const CHAPTERS = [
  { id: 1, name: '1장 · 회색 마을', emoji: '🏘️' },
  { id: 2, name: '2장 · 얼어붙은 숲', emoji: '🌲' },
  { id: 3, name: '3장 · 물감 괴물의 성', emoji: '🏰' },
]

export const STAGES: Stage[] = [
  { id: 1, chapter: 1, title: '첫 붓질', mapId: 'arena', difficulty: 'easy', enemies: ['sword'], coins: 150, gems: 0,
    intro: '어느 날 세상의 색이 모두 사라졌어요. 회색이 된 마을에 회색 기사가 나타났어요! 내 붓으로 그린 무기로 막아 봐요.', outro: '기사가 쓰러지자 바닥에 작은 빨간 물감 방울이 돌아왔어요!' },
  { id: 2, chapter: 1, title: '회색 쌍둥이', mapId: 'park', difficulty: 'easy', enemies: ['dagger', 'dagger'], ally: true, coins: 200, gems: 0,
    intro: '놀이공원에 회색 쌍둥이가 숨어 있대요. 친구 AI가 도와줄 거예요!', outro: '회전목마가 다시 알록달록해졌어요.' },
  { id: 3, chapter: 1, title: '색을 되찾아라', mapId: 'candy', difficulty: 'normal', enemies: ['hammer'], rule: 'paint', coins: 250, gems: 0,
    intro: '사탕 나라의 바닥이 회색이에요. 우리 색으로 더 넓게 칠해서 되찾아요!', outro: '사탕 나라가 다시 달콤한 색으로 빛나요.' },
  { id: 4, chapter: 1, title: '회색 대장', mapId: 'castle', difficulty: 'normal', enemies: ['longsword', 'shield'], ally: true, coins: 400, gems: 5,
    intro: '회색 마을의 대장이 방패병과 함께 나타났어요. 1장의 마지막 싸움이에요!', outro: '대장이 떨어뜨린 지도에 "얼어붙은 숲"이 그려져 있어요…' },
  { id: 5, chapter: 2, title: '숲의 입구', mapId: 'forest', difficulty: 'normal', enemies: ['bow', 'spear'], ally: true, coins: 300, gems: 0,
    intro: '얼어붙은 숲에 들어서자 나무 뒤에서 화살이 날아와요! 숨어 있는 적을 찾아요.', outro: '숲 속에서 초록색이 조금씩 돌아오고 있어요.' },
  { id: 6, chapter: 2, title: '미끄러운 호수', mapId: 'ice', difficulty: 'normal', enemies: ['axe', 'gun'], ally: true, coins: 350, gems: 0,
    intro: '꽁꽁 언 호수 위에서는 미끄러워요. 방향을 미리 바꾸며 싸워요!', outro: '얼음 아래로 파란 물감이 흐르기 시작했어요.' },
  { id: 7, chapter: 2, title: '얼음 마법사', mapId: 'ice', difficulty: 'hard', enemies: ['staff', 'staff'], ally: true, coins: 450, gems: 0,
    intro: '얼음 마법사 둘이 서로를 치료하며 버텨요. 한 명씩 빠르게 쓰러뜨려요!', outro: '마법사의 지팡이에서 하늘색 물감이 쏟아져 나왔어요.' },
  { id: 8, chapter: 2, title: '숲의 수호자', mapId: 'forest', difficulty: 'hard', enemies: ['hammer'], boss: true, rule: 'raid', ally: true, coins: 700, gems: 10,
    intro: '숲을 얼린 거대한 수호자가 깨어났어요! 친구와 힘을 합쳐 쓰러뜨려요.', outro: '수호자가 녹아내리며 마지막 지도를 남겼어요. "물감 괴물의 성"…' },
  { id: 9, chapter: 3, title: '용암 다리', mapId: 'volcano', difficulty: 'hard', enemies: ['scythe', 'twinblades'], ally: true, coins: 500, gems: 0,
    intro: '성으로 가는 길은 용암 화산뿐이에요. 용암을 조심하며 건너요!', outro: '화산의 주황빛이 조금 더 밝아졌어요.' },
  { id: 10, chapter: 3, title: '우주 문지기', mapId: 'space', difficulty: 'expert', enemies: ['gun', 'bow'], ally: true, coins: 600, gems: 0,
    intro: '성의 문은 우주에 떠 있어요! 멀리서 쏘는 문지기들을 막아요.', outro: '별빛이 문을 열어 주었어요.' },
  { id: 11, chapter: 3, title: '마지막 색칠', mapId: 'castle', difficulty: 'expert', enemies: ['sword', 'hammer'], rule: 'paint', ally: true, coins: 700, gems: 5,
    intro: '성 안을 우리 색으로 칠하면 괴물의 힘이 약해져요. 더 넓게 칠해요!', outro: '성 안이 무지개색으로 물들었어요. 괴물이 화가 났어요!' },
  { id: 12, chapter: 3, title: '물감 괴물', mapId: 'castle', difficulty: 'legend', enemies: ['hammer'], boss: true, rule: 'raid', ally: true, coins: 1500, gems: 30,
    intro: '세상의 모든 색을 먹어 버린 물감 괴물! 마지막 싸움이에요. 세상에 색을 돌려줘요!', outro: '🎉 괴물이 쓰러지자 세상의 모든 색이 돌아왔어요! 당신은 진정한 컬러 워리어예요!' },
]
