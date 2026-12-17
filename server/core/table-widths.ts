import type { UASTNode, UASTTable, UASTTableRow, UASTTableCell } from './ast';

const CHAR_WIDTH = 8;
const CODE_CHAR_WIDTH = 7;
const MAX_IMAGE_WIDTH = 120;
const MIN_COLUMN_PCT = 8;
const MAX_COLUMN_PCT = 60;

/** 估算单元格偏好宽度，图片按固定上限处理，避免撑破版面。 */
function estimateCellWidth(node: UASTNode): number {
  switch (node.type) {
    case 'text':
      return node.value.length * CHAR_WIDTH;
    case 'inlineCode':
      return node.value.length * CODE_CHAR_WIDTH;
    case 'image':
      return MAX_IMAGE_WIDTH;
    case 'math':
      return node.value.length * CHAR_WIDTH;
    case 'heading':
    case 'paragraph':
    case 'blockquote':
    case 'list':
    case 'listItem':
    case 'link':
    case 'emphasis':
    case 'strong':
    case 'tableCell':
      return node.children.reduce((sum, child) => sum + estimateCellWidth(child), 0);
    default:
      return 0;
  }
}

export function computeColumnWidths(table: UASTTable): number[] {
  const colCount = Math.max(
    1,
    table.children.reduce((max, row) => Math.max(max, (row as UASTTableRow).children.length), 0)
  );

  const weights = new Array<number>(colCount).fill(0);
  for (const row of table.children) {
    const cells = (row as UASTTableRow).children as UASTTableCell[];
    for (let i = 0; i < cells.length; i++) {
      weights[i] = Math.max(weights[i], estimateCellWidth(cells[i]));
    }
  }

  weights.forEach((weight, i) => {
    if (weight <= 0) weights[i] = MIN_COLUMN_PCT * CHAR_WIDTH;
  });

  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total === 0) {
    return new Array<number>(colCount).fill(100 / colCount);
  }

  let percentages = weights.map((weight) => (weight / total) * 100);

  // 夹紧每列上下限后，把差额按比例摊给未触界的列，最多迭代 10 轮。
  for (let i = 0; i < 10; i++) {
    const clamped = percentages.map((p) => Math.max(MIN_COLUMN_PCT, Math.min(MAX_COLUMN_PCT, p)));
    const sum = clamped.reduce((acc, p) => acc + p, 0);
    if (Math.abs(sum - 100) < 0.1) {
      percentages = clamped;
      break;
    }

    const free = clamped
      .map((p, index) => ({ p, index }))
      .filter(({ p }) => p > MIN_COLUMN_PCT && p < MAX_COLUMN_PCT)
      .map(({ index }) => index);

    if (free.length === 0) {
      const scale = 100 / sum;
      percentages = clamped.map((p) => p * scale);
      break;
    }

    const excess = 100 - sum;
    const freeTotal = free.reduce((acc, index) => acc + clamped[index], 0);
    percentages = clamped.slice();
    for (const index of free) {
      percentages[index] += (excess * clamped[index]) / freeTotal;
    }
  }

  const rounded = percentages.map((p) => Math.round(p * 10) / 10);
  const sum = rounded.reduce((acc, p) => acc + p, 0);
  if (rounded.length > 0 && sum !== 100) {
    rounded[rounded.length - 1] += Math.round((100 - sum) * 10) / 10;
  }
  return rounded;
}
