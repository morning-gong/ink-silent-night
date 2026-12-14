/**
 * 24 日降临历与本地圣诞倒数逻辑（纯函数，无 DOM 依赖）。
 *
 * 挂饰造型按 6 种写意意象轮替：铃铛、拐杖糖、松果、袜子、天使、驯鹿。
 * 支持通过 `?date=YYYY-MM-DD` 覆盖日期，便于评测不同节日阶段。
 */

export type AdventMotif = 'bell' | 'cane' | 'cone' | 'sock' | 'angel' | 'reindeer'

export const ADVENT_MOTIFS: readonly AdventMotif[] = [
  'bell',
  'cane',
  'cone',
  'sock',
  'angel',
  'reindeer',
]

export interface AdventItem {
  readonly day: number
  readonly motif: AdventMotif
  readonly title: string
  readonly first: string
  readonly second: string
  readonly blessing: string
}

export const ADVENT_ITEMS: readonly AdventItem[] = [
  { day: 1, motif: 'bell', title: '初雪', first: '初雪落松枝', second: '寒梅一点红', blessing: '初雪落枝头，愿你岁末安暖' },
  { day: 2, motif: 'cane', title: '凝霜', first: '松枝凝白霜', second: '竹影入寒窗', blessing: '松枝染霜色，添一分清甜' },
  { day: 3, motif: 'cone', title: '松韵', first: '古松生清音', second: '寒枝挂月明', blessing: '听松风清响，万事皆从容' },
  { day: 4, motif: 'sock', title: '灯暖', first: '寒炉温茶暖', second: '长夜待星明', blessing: '炉边夜话长，好梦正悄然' },
  { day: 5, motif: 'angel', title: '素羽', first: '素羽垂云色', second: '金星照雪夜', blessing: '微光落心间，所行皆坦途' },
  { day: 6, motif: 'reindeer', title: '踏雪', first: '林深闻鹿鸣', second: '踏雪入星云', blessing: '踏雪而来，携来冬日清欢' },
  { day: 7, motif: 'bell', title: '清铃', first: '风过金铃响', second: '霜落万山静', blessing: '一声清铃响，拂去半岁尘' },
  { day: 8, motif: 'cane', title: '冬灯', first: '冬夜明暖灯', second: '墨纸生春意', blessing: '寒夜有暖灯，心头常清欢' },
  { day: 9, motif: 'cone', title: '岁寒', first: '岁寒松影瘦', second: '霜重墨色浓', blessing: '经霜犹苍翠，静待春信至' },
  { day: 10, motif: 'sock', title: '寄雪', first: '心意寄飞雪', second: '窗前看月明', blessing: '把心愿寄给飞雪与星辉' },
  { day: 11, motif: 'angel', title: '星夜', first: '夜色清如雪', second: '星光落玉枝', blessing: '愿你眼里有星，心怀澄明' },
  { day: 12, motif: 'reindeer', title: '白鹿', first: '白鹿踏林过', second: '灯火照归人', blessing: '风雪夜归时，总有一盏灯' },
  { day: 13, motif: 'bell', title: '遥寄', first: '铃声随风远', second: '墨韵寄归人', blessing: '山川虽相隔，祝愿入墨来' },
  { day: 14, motif: 'cane', title: '佳音', first: '点墨成佳音', second: '折枝寄冬安', blessing: '纸短情意长，冬安胜往昔' },
  { day: 15, motif: 'cone', title: '松香', first: '林间落松影', second: '雪窗生清香', blessing: '拾一枚松果，藏住山林气' },
  { day: 16, motif: 'sock', title: '守夜', first: '寒夜守微灯', second: '静待春风来', blessing: '冬夜虽漫长，黎明自生香' },
  { day: 17, motif: 'angel', title: '祈安', first: '素羽护清梦', second: '金星缀玉枝', blessing: '愿岁岁常安，事事皆顺意' },
  { day: 18, motif: 'reindeer', title: '星途', first: '白鹿踏霜月', second: '星光伴夜行', blessing: '纵有长风起，星河引前路' },
  { day: 19, motif: 'bell', title: '和鸣', first: '风铃和远雪', second: '灯影满林香', blessing: '清音绕画梁，岁暮生欢喜' },
  { day: 20, motif: 'cane', title: '朱印', first: '一点朱砂印', second: '千重岁寒心', blessing: '朱印落纸上，红暖岁寒天' },
  { day: 21, motif: 'cone', title: '冬深', first: '冬深春意近', second: '松烟墨色浓', blessing: '长夜尽头处，春意正萌动' },
  { day: 22, motif: 'sock', title: '红绳', first: '红绳寄墨签', second: '静待佳音来', blessing: '折一纸礼签，祝你常喜乐' },
  { day: 23, motif: 'angel', title: '烛照', first: '星明千山雪', second: '灯照夜风微', blessing: '明日平安夜，今宵先温茶' },
  { day: 24, motif: 'reindeer', title: '平安', first: '千门灯火暖', second: '一树墨韵安', blessing: '平安夜漫长，愿你岁岁平安' },
]

export interface AdventSummary {
  month: number
  day: number
  unlockedCount: number
  todayDay: number | null
  isChristmasEve: boolean
  isHolidaySeason: boolean
  showCountdown: boolean
  daysUntilEve: number
  statusText: string
  collectedDays: number[]
  activeDay: number | null
}

export function getAdventItem(day: number): AdventItem | undefined {
  return ADVENT_ITEMS.find((item) => item.day === day)
}

export function resolveAdventState(
  date: Date = new Date(),
  collectedDays: readonly number[] = [],
  activeDay: number | null = null,
): AdventSummary {
  const month = date.getMonth() + 1
  const day = date.getDate()
  const isDecember = month === 12

  let unlockedCount = 24
  let todayDay: number | null = null
  let isChristmasEve = false
  let showCountdown = false
  let daysUntilEve = 0
  let statusText = '墨韵平安夜'

  if (isDecember) {
    if (day >= 1 && day <= 23) {
      unlockedCount = day
      todayDay = day
      showCountdown = true
      daysUntilEve = 24 - day
      statusText = `距平安夜还有 ${daysUntilEve} 天`
    } else if (day === 24) {
      unlockedCount = 24
      todayDay = 24
      isChristmasEve = true
      showCountdown = true
      daysUntilEve = 0
      statusText = '今夜平安夜'
    } else {
      unlockedCount = 24
      todayDay = null
      showCountdown = false
      daysUntilEve = 0
      statusText = '圣诞快乐'
    }
  }

  const normalizedCollected = Array.from(
    new Set(
      collectedDays.filter(
        (item) => Number.isInteger(item) && item >= 1 && item <= unlockedCount,
      ),
    ),
  ).sort((a, b) => a - b)

  const normalizedActive =
    activeDay !== null && Number.isInteger(activeDay) && activeDay >= 1 && activeDay <= unlockedCount
      ? activeDay
      : null

  return {
    month,
    day,
    unlockedCount,
    todayDay,
    isChristmasEve,
    isHolidaySeason: isDecember,
    showCountdown,
    daysUntilEve,
    statusText,
    collectedDays: normalizedCollected,
    activeDay: normalizedActive,
  }
}

export function parseDateOverride(search: string): Date | null {
  if (!search) return null
  const query = search.startsWith('?') ? search.slice(1) : search
  const raw = new URLSearchParams(query).get('date')
  if (!raw) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const candidate = new Date(year, month - 1, day, 12, 0, 0, 0)
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day
  ) {
    return null
  }
  return candidate
}

export const ADVENT_STORAGE_KEY = 'ink-silent-night:advent'

function getSafeLocalStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function loadCollectedDays(
  storage?: Pick<Storage, 'getItem'> | null,
): number[] {
  try {
    const target = storage === undefined ? getSafeLocalStorage() : storage
    if (!target) return []
    const raw = target.getItem(ADVENT_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return Array.from(
      new Set(parsed.filter((item): item is number => Number.isInteger(item) && item >= 1 && item <= 24)),
    ).sort((a, b) => a - b)
  } catch {
    return []
  }
}

export function saveCollectedDays(
  days: readonly number[],
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const target = storage === undefined ? getSafeLocalStorage() : storage
    if (!target) return
    const clean = Array.from(
      new Set(days.filter((item) => Number.isInteger(item) && item >= 1 && item <= 24)),
    ).sort((a, b) => a - b)
    target.setItem(ADVENT_STORAGE_KEY, JSON.stringify(clean))
  } catch {
    // 隐私模式或存储配额满时静默降级
  }
}
