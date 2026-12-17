/** 中英文混排的粗略字数统计：中文按字计，英文/数字按词计。 */
export function countStats(text: string): { words: number; chars: number } {
  const trimmed = text.trim();
  if (!trimmed) return { words: 0, chars: 0 };

  const cjk = (trimmed.match(/[\u4e00-\u9fa5\u3040-\u30ff\u3131-\u318e]/g) ?? []).length;
  const latin = (trimmed.match(/[A-Za-z0-9_]+/g) ?? []).length;
  return { words: cjk + latin, chars: text.length };
}
