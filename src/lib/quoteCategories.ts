/**
 * 名句分类枚举：
 * - 情：爱情、友情、亲情、离别与相思
 * - 景：山水、田园、四时、边塞与咏物写景
 * - 志：志向、家国、气节、勤学与进取
 * - 意气：豪情、旷达、洒脱与风骨
 * - 文章：读书、写作、治学与笔墨
 * - 哲思：人生感悟、时光与世态哲理
 */
export const QUOTE_TAGS = ['情', '景', '志', '意气', '文章', '哲思'] as const;

export type QuoteTag = (typeof QUOTE_TAGS)[number];

/** 首页名句推荐的分类偏好权重：更偏向写情、写景、写志。 */
export const QUOTE_TAG_WEIGHTS: Record<QuoteTag, number> = {
  情: 1.35,
  景: 1.3,
  志: 1.15,
  意气: 0.95,
  文章: 0.8,
  哲思: 0.85
};
