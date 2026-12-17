/** mermaid 源码 → 渲染结果索引，前后端必须使用同一套 hash。 */
export function hashMermaid(source: string): string {
  const normalized = source.trim();
  let hash = 5381;
  for (let i = 0; i < normalized.length; i++) {
    hash = ((hash << 5) + hash + normalized.charCodeAt(i)) | 0;
  }
  return `${(hash >>> 0).toString(36)}${normalized.length.toString(36)}`;
}

/** 从 markdown 里按顺序取出所有 ```mermaid 代码块。 */
export function extractMermaidBlocks(markdown: string): string[] {
  const blocks: string[] = [];
  const fence = /^[ \t]*```[ \t]*mermaid[ \t]*\r?\n([\s\S]*?)^[ \t]*```[ \t]*$/gm;
  let match: RegExpExecArray | null;
  while ((match = fence.exec(markdown)) !== null) {
    blocks.push(match[1].trim());
  }
  return blocks;
}
