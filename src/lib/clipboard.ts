/** 把渲染后的 HTML 以富文本形式写入剪贴板，失败时退化为纯文本。 */
export async function copyRichHtml(html: string): Promise<void> {
  if (!html.trim()) {
    throw new Error('渲染结果为空');
  }

  try {
    const rich = new Blob([html], { type: 'text/html' });
    const plain = new Blob([html], { type: 'text/plain' });
    await navigator.clipboard.write([
      new ClipboardItem({ 'text/html': rich, 'text/plain': plain })
    ]);
  } catch {
    await navigator.clipboard.writeText(html);
  }
}

/** 从预览 DOM 里取出代码块文本（&nbsp; 与 <br> 需要还原）。 */
export function readCodeText(code: HTMLElement): string {
  const temp = document.createElement('div');
  temp.innerHTML = code.innerHTML.replace(/<br\s*\/?>/gi, '\n');
  return (temp.textContent ?? '').replace(/\u00A0/g, ' ');
}
