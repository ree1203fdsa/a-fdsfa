import { TOOLS, SLOT_EXPANSION } from './constants.ts'
import { SEASON_ITEMS } from './season.ts'

export interface ItemSeed {
  id: string
  category: 'TOOL' | 'COSMETIC' | 'PROFILE' | 'SLOT'
  slot?: string
  name: string
  description: string
  price: number
  effect: Record<string, unknown>
  sortOrder: number
  limited?: boolean
  /** Only from the season pass: never sold in the shop. */
  seasonOnly?: boolean
  /** price in 보석 (then `price` is ignored) */
  gemPrice?: number
}

const c = (slot: string, key: string, name: string, price: number, effect: Record<string, unknown>, description = ''): ItemSeed => ({
  id: `cos_${slot}_${key}`, category: 'COSMETIC', slot, name, price, effect, description, sortOrder: price,
})
const p = (slot: string, key: string, name: string, price: number, effect: Record<string, unknown>, description = ''): ItemSeed => ({
  id: `pro_${slot}_${key}`, category: 'PROFILE', slot, name, price, effect, description, sortOrder: price,
})

export const ITEM_SEEDS: ItemSeed[] = [
  ...TOOLS.map((t, i) => ({
    id: t.itemId, category: 'TOOL' as const, name: t.name, description: t.desc, price: t.price,
    effect: { tool: t.id }, sortOrder: i,
  })),
  {
    id: SLOT_EXPANSION.itemId, category: 'SLOT', name: '보관함 확장', price: SLOT_EXPANSION.price,
    description: `무기 보관함을 ${SLOT_EXPANSION.amount}칸 늘려요.`, effect: { slots: SLOT_EXPANSION.amount }, sortOrder: 0,
  },
  c('hair', 'spiky', '삐죽 머리', 300, { shape: 'spiky', color: '#3a2a1f' }),
  c('hair', 'bob', '단발 머리', 300, { shape: 'bob', color: '#6b3e26' }),
  c('hair', 'pony', '포니테일', 500, { shape: 'pony', color: '#e0a030' }),
  c('hair', 'rainbow', '무지개 머리', 1500, { shape: 'spiky', color: 'rainbow' }),
  c('face', 'smile', '활짝 웃음', 200, { eyes: 'happy', mouth: 'smile' }),
  c('face', 'cool', '쿨한 표정', 300, { eyes: 'line', mouth: 'flat' }),
  c('face', 'wink', '윙크', 400, { eyes: 'wink', mouth: 'smile' }),
  c('top', 'hoodie', '후드티', 400, { color: '#2e86ff' }),
  c('top', 'armor', '기사 갑옷', 1200, { color: '#c0c4cc', metal: true }),
  c('top', 'stripe', '줄무늬 티', 300, { color: '#ff5fa2' }),
  c('bottom', 'jeans', '청바지', 300, { color: '#2a4d8f' }),
  c('bottom', 'shorts', '반바지', 250, { color: '#ffb347' }),
  c('shoes', 'sneakers', '운동화', 300, { color: '#ffffff' }),
  c('shoes', 'boots', '부츠', 500, { color: '#5a3a22' }),
  c('gloves', 'red', '빨간 장갑', 250, { color: '#ff4d4d' }),
  c('gloves', 'gold', '금색 장갑', 1000, { color: '#ffd23f', metal: true }),
  c('hat', 'cap', '야구 모자', 300, { shape: 'cap', color: '#ff4d4d' }),
  c('hat', 'crown', '왕관', 2000, { shape: 'crown', color: '#ffd23f' }),
  c('hat', 'wizard', '마법사 모자', 800, { shape: 'wizard', color: '#7b5cff' }),
  c('hat', 'bunny', '토끼 귀', 600, { shape: 'bunny', color: '#ffffff' }),
  c('glasses', 'round', '동그란 안경', 300, { shape: 'round', color: '#111111' }),
  c('glasses', 'sun', '선글라스', 500, { shape: 'sun', color: '#111111' }),
  c('accessory', 'scarf', '목도리', 400, { shape: 'scarf', color: '#ff9f1c' }),
  c('accessory', 'bell', '방울', 300, { shape: 'bell', color: '#ffd23f' }),
  c('color', 'mint', '민트 피부', 300, { color: '#a8f0d0' }),
  c('color', 'pink', '분홍 피부', 300, { color: '#ffc7dd' }),
  c('color', 'sky', '하늘 피부', 300, { color: '#bfe3ff' }),
  c('color', 'lavender', '라벤더 피부', 300, { color: '#d9c8ff' }),
  c('back', 'cape', '망토', 800, { shape: 'cape', color: '#ff4d4d' }),
  c('back', 'wings', '천사 날개', 2500, { shape: 'wings', color: '#ffffff' }),
  c('back', 'bag', '책가방', 400, { shape: 'bag', color: '#3ddc84' }),
  c('victory', 'confetti', '꽃가루 승리', 600, { effect: 'confetti' }),
  c('victory', 'fireworks', '불꽃놀이 승리', 1500, { effect: 'fireworks' }),
  c('victory', 'rainbow', '무지개 승리', 2000, { effect: 'rainbow' }),

  // ── added: more looks ──
  c('hair', 'mohawk', '불꽃 모히칸', 600, { shape: 'mohawk', color: '#ff4d4d' }),
  c('hair', 'curly', '뽀글 머리', 500, { shape: 'curly', color: '#8b5a2b' }),
  c('hair', 'long', '찰랑 긴 머리', 600, { shape: 'long', color: '#f3e2a8' }),
  c('hair', 'mint', '민트 단발', 700, { shape: 'bob', color: '#3ddc84' }),
  c('face', 'angry', '불타는 눈빛', 300, { eyes: 'angry', mouth: 'open' }),
  c('face', 'cute', '초롱초롱', 500, { eyes: 'big', mouth: 'grin' }),
  c('face', 'smirk', '자신만만', 400, { eyes: 'cool', mouth: 'smirk' }),
  c('top', 'gold', '황금 갑옷', 2500, { color: '#ffc21a', metal: true }),
  c('top', 'tux', '턱시도', 900, { color: '#12131c' }),
  c('top', 'jersey', '빨간 유니폼', 400, { color: '#ff3b4e' }),
  c('top', 'rainbow', '무지개 티', 1800, { color: 'rainbow' }),
  c('bottom', 'camo', '군복 바지', 400, { color: '#4a6b3a' }),
  c('bottom', 'white', '흰 바지', 300, { color: '#f2f2f7' }),
  c('bottom', 'purple', '보라 바지', 350, { color: '#7b5cff' }),
  c('shoes', 'red', '빨간 운동화', 350, { color: '#ff3b4e' }),
  c('shoes', 'gold', '황금 부츠', 1500, { color: '#ffc21a', metal: true }),
  c('shoes', 'rainbow', '무지개 신발', 1200, { color: 'rainbow' }),
  c('gloves', 'black', '검은 장갑', 250, { color: '#1c1c24' }),
  c('gloves', 'white', '흰 장갑', 250, { color: '#ffffff' }),
  c('gloves', 'iron', '강철 건틀릿', 1200, { color: '#c0c4cc', metal: true }),
  c('hat', 'beanie', '털모자', 400, { shape: 'beanie', color: '#2e86ff' }),
  c('hat', 'tophat', '신사 모자', 900, { shape: 'tophat', color: '#1c1c24' }),
  c('hat', 'horns', '악마 뿔', 1200, { shape: 'horns', color: '#ff3b4e' }),
  c('hat', 'halo', '천사 고리', 2200, { shape: 'halo', color: '#ffd23f' }),
  c('hat', 'helmet', '기사 투구', 1500, { shape: 'helmet', color: '#c0c4cc' }),
  c('hat', 'headphones', '헤드폰', 700, { shape: 'headphones', color: '#7b5cff' }),
  c('hat', 'flowers', '꽃 화관', 600, { shape: 'flowers', color: 'mixed' }),
  c('hat', 'party', '파티 고깔', 350, { shape: 'party', color: '#ff5fa2' }),
  c('hat', 'cat', '고양이 귀', 500, { shape: 'cat', color: '#1c1c24' }),
  c('glasses', 'star', '별 안경', 600, { shape: 'star', color: '#ffd23f' }),
  c('glasses', 'heart', '하트 안경', 500, { shape: 'heart', color: '#ff5fa2' }),
  c('glasses', 'visor', '사이버 바이저', 900, { shape: 'visor', color: '#4fb8ff' }),
  c('glasses', 'monocle', '외알 안경', 800, { shape: 'monocle', color: '#ffc21a' }),
  c('glasses', 'threed', '3D 안경', 400, { shape: 'threed', color: '#ffffff' }),
  c('accessory', 'necklace', '보석 목걸이', 900, { shape: 'necklace', color: '#2e86ff' }),
  c('accessory', 'bowtie', '나비넥타이', 350, { shape: 'bowtie', color: '#ff3b4e' }),
  c('accessory', 'tie', '넥타이', 300, { shape: 'tie', color: '#2e86ff' }),
  c('accessory', 'medal', '챔피언 메달', 1500, { shape: 'medal', color: '#ffc21a' }),
  c('color', 'gold', '황금 피부', 2000, { color: '#ffd76a' }),
  c('color', 'zombie', '좀비 피부', 600, { color: '#9fd88a' }),
  c('back', 'jetpack', '제트팩', 2000, { shape: 'jetpack', color: '#c0c4cc' }),
  c('back', 'dragon', '드래곤 날개', 2800, { shape: 'dragon', color: '#a3162a' }),
  c('back', 'sword', '등에 멘 대검', 900, { shape: 'sword', color: '#3a2a1f' }),
  c('back', 'tail', '공룡 꼬리', 700, { shape: 'tail', color: '#3ddc84' }),
  c('back', 'bluecape', '파란 망토', 800, { shape: 'cape', color: '#2e86ff' }),
  c('victory', 'stars', '별빛 승리', 900, { effect: 'stars' }),
  c('victory', 'hearts', '하트 승리', 900, { effect: 'hearts' }),
  c('victory', 'lightning', '번개 승리', 1800, { effect: 'lightning' }),
  p('frame', 'gold', '금색 테두리', 800, { color: '#ffd23f' }),
  p('frame', 'rainbow', '무지개 테두리', 1500, { color: 'rainbow' }),
  p('frame', 'neon', '네온 테두리', 1200, { color: '#ff3df2', glow: true }),
  p('background', 'sky', '하늘 배경', 300, { gradient: ['#a0e7ff', '#e8f7ff'] }),
  p('background', 'sunset', '노을 배경', 500, { gradient: ['#ff9f1c', '#ff5fa2'] }),
  p('background', 'space', '우주 배경', 900, { gradient: ['#0b1840', '#3a1c71'] }),
  p('title', 'artist', '꼬마 화가', 200, { text: '꼬마 화가' }),
  p('title', 'smith', '무기 장인', 800, { text: '무기 장인' }),
  p('title', 'legend', '전설의 화가', 3000, { text: '전설의 화가' }),
  p('decoration', 'stars', '반짝이 별', 400, { emoji: '⭐' }),
  p('decoration', 'hearts', '하트 뿅뿅', 400, { emoji: '💖' }),
  p('decoration', 'fire', '불꽃', 600, { emoji: '🔥' }),
]

// 시즌 패스 한정 꾸미기
ITEM_SEEDS.push(...SEASON_ITEMS.map((it, i) => ({
  id: it.id, category: 'COSMETIC' as const, slot: it.slot, name: it.name, price: 0, effect: it.effect,
  description: `시즌 패스 ${it.tier}단계 보상 (상점에서 팔지 않아요)`, sortOrder: 9000 + i, limited: true, seasonOnly: true,
})))

// 보석 상점 한정 꾸미기
export const GEM_ITEMS: { id: string; slot: string; name: string; gemPrice: number; effect: Record<string, unknown> }[] = [
  { id: 'cos_glasses_gem_visor', slot: 'glasses', name: '무지개 바이저', gemPrice: 25, effect: { shape: 'visor', color: 'rainbow' } },
  { id: 'cos_hat_gem_halo', slot: 'hat', name: '천사 링', gemPrice: 30, effect: { shape: 'halo', color: '#ffe680' } },
  { id: 'cos_back_gem_jetpack', slot: 'back', name: '황금 제트팩', gemPrice: 60, effect: { shape: 'jetpack', color: '#ffc21a', metal: true } },
  { id: 'cos_hat_gem_crown', slot: 'hat', name: '무지개 왕관', gemPrice: 80, effect: { shape: 'crown', color: 'rainbow' } },
]
ITEM_SEEDS.push(...GEM_ITEMS.map((it, i) => ({
  id: it.id, category: 'COSMETIC' as const, slot: it.slot, name: it.name, price: 0, gemPrice: it.gemPrice, effect: it.effect,
  description: '보석 상점에서만 살 수 있어요.', sortOrder: 8000 + i, limited: true,
})))

/** 보석 → 코인 바꾸기 */
export const GEM_EXCHANGE = [
  { gems: 10, coins: 500 },
  { gems: 50, coins: 2800 },
] as const

// 펫: little companions that follow you (in 색칠 땅따먹기 they splash paint every few seconds)
ITEM_SEEDS.push(
  c('pet', 'slime', '물감 슬라임', 600, { shape: 'slime', color: '#3ddc84' }, '통통 튀는 슬라임. 땅따먹기에서 바닥을 칠해 줘요.'),
  c('pet', 'cat', '고양이', 800, { shape: 'cat', color: '#ffb347' }, '졸졸 따라오는 고양이 친구'),
  c('pet', 'dog', '강아지', 800, { shape: 'dog', color: '#c68a5a' }, '꼬리를 흔드는 강아지 친구'),
  c('pet', 'octo', '문어', 1200, { shape: 'octo', color: '#ff5fa2' }, '먹물 대신 물감을 뿜는 문어'),
  c('pet', 'dragon', '아기 용', 2000, { shape: 'dragon', color: '#7b5cff' }, '작은 날개로 날아다니는 아기 용'),
)
