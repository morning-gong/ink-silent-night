import { ADVENT_ITEMS } from './advent'

export interface ClassicCouplet {
  readonly first: string
  readonly second: string
  readonly title: string
}

export const CLASSIC_COUPLETS: readonly ClassicCouplet[] = [
  { first: '雪落千山静', second: '灯明一树春', title: '雪夜' },
  { first: '墨染寒林瘦', second: '灯暖夜归人', title: '归人' },
  { first: '一念成形处', second: '一念散作烟', title: '聚散' },
  { first: '松风吹雪过', second: '金粟满枝头', title: '金粟' },
]

/**
 * 马善政毛笔楷书（Ma Shan Zheng）子集静态字符源。
 *
 * 覆盖全站使用 `--font-calligraphy` 渲染的静态文字：
 *   - 主标题、品牌词、礼签、印章与降临历倒数
 *   - 中文日期数字与单位
 *   - 视角 / 墨形 / 贺卡 / 指南标题及状态短语
 *   - 4 副经典联语 + 24 句降临历联语全部用字
 * 正文段落、错误降级说明与贺卡收件人输入使用 `--font-serif` 系统衬线体，不列入本子集。
 */
export const STATIC_UI_TEXTS: readonly string[] = [
  // 品牌与主标题
  '墨境·圣诞',
  '墨韵平安夜',
  '致你',
  '致',
  '墨',
  '一念成形，一念成烟。',

  // 节日与本地倒数
  '距平安夜还有天',
  '今夜平安夜',
  '圣诞快乐',

  // 中文日期数字与单位
  '〇一二三四五六七八九十年月日',

  // 视图、墨形、主题与核心状态
  '正视图',
  '侧视图',
  '俯视图',
  '树形',
  '龙卷风',
  '姜饼人',
  '雪花雨',
  '散墨',
  '凝形',
  '昼',
  '夜',
  '自动',
  '赏联',
  '降临历',
  '圣诞贺卡',
  '手势指南',
  '封缄保存',
  '初雪成树',
  '拆礼盒',
  '警笺',
]

export const FONT_ASCII_AND_PUNCTUATION =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz·—，。、！？：；（）「」『』《》 .,-:/|★☆•…'

export function collectFontSubsetChars(): string {
  const chunks: string[] = [
    FONT_ASCII_AND_PUNCTUATION,
    ...STATIC_UI_TEXTS,
    ...CLASSIC_COUPLETS.flatMap((c) => [c.title, c.first, c.second]),
    ...ADVENT_ITEMS.flatMap((item) => [item.title, item.first, item.second]),
  ]
  const seen = new Set<string>()
  for (const chunk of chunks) {
    for (const ch of chunk) {
      if (ch === '\n' || ch === '\r' || ch === '\t') continue
      seen.add(ch)
    }
  }
  return Array.from(seen)
    .sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!)
    .join('')
}
