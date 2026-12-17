import { parseMarkdown } from './parser';
import { renderDocument } from './renderer';
import { inlineForPlatform } from './inline';
import { getThemeCss, getThemeInfo } from './themes';
import { ensureMathJax } from './mathjax';
import type { ConvertRequest, ConvertResponse, Platform } from '../../shared/types';

/** 公众号会剥掉 class / id，并把 position 之类内联样式丢弃。 */
function postProcessWechat(html: string): string {
  let output = html;

  output = output.replace(/\sid="[^"]*"/g, '');
  output = output.replace(/\sclass="[^"]*"/g, '');
  output = output.replace(/<math\s[^>]*xmlns="[^"]*"\s*/g, (match) =>
    match.replace(/\s*xmlns="[^"]*"/, '')
  );

  output = output.replace(/(?<!background-)position:\s*[^;]+;?/g, '');
  output = output.replace(/z-index:\s*[^;]+;?/g, '');
  output = output.replace(/float:\s*[^;]+;?/g, '');

  output = output.replace(/\sbackground-\s+(?=\w)/g, ' ');
  output = output.replace(/background-\s*;/g, '');

  output = cleanMathJax(output);

  return output.replace(/\sstyle=""/g, '');
}

/** MathJax 专有标签/属性在公众号里会被丢弃，这里提前清理成安全结构。 */
function cleanMathJax(html: string): string {
  let output = html;

  // 块级公式：mjx-container[display=true] → section
  output = output.replace(
    /<mjx-container([^>]*) display="true"([^>]*)>([\s\S]*?)<\/mjx-container>/g,
    (_match, before: string, after: string, contents: string) => {
      const attrs = `${before}${after}`;
      const style = /\sstyle="[^"]*"/.test(attrs)
        ? ''
        : ' style="display:block;margin:16px 0;text-align:center;max-width:100%;overflow-x:auto;"';
      return `<section${attrs}${style}>${contents}</section>`;
    }
  );

  // 行内公式：剩余 mjx-container → span
  output = output.replace(
    /<mjx-container([^>]*)>([\s\S]*?)<\/mjx-container>/g,
    (_match, attrs: string, contents: string) => {
      const style = /\sstyle="[^"]*"/.test(attrs) ? '' : ' style="display:inline-block;max-width:100%;"';
      return `<span${attrs}${style}>${contents}</span>`;
    }
  );

  output = output.replace(/\s(jax|display|tabindex|ctxtmenu_counter|role|focusable|aria-hidden|overflow)="[^"]*"/g, '');
  output = output.replace(/\sdata-mjx-[^=]*="[^"]*"/g, '');
  output = output.replace(/\sdata-mml-[^=]*="[^"]*"/g, '');
  output = output.replace(/\sdata-latex="[^"]*"/g, '');
  output = output.replace(/class="mjx-solid"/g, 'fill="none" stroke-width="70"');
  output = output.replace(/<mjx-break[^>]*>[\s\S]*?<\/mjx-break>/g, '');
  output = output.replace(/<mjx-assistive-mml[\s\S]*?<\/mjx-assistive-mml>/g, '');

  return output;
}

/** 从 frontmatter 或第一个标题取标题。 */
export function extractTitle(markdown: string, frontmatter: Record<string, unknown> = {}): string {
  if (typeof frontmatter.title === 'string' && frontmatter.title.trim()) {
    return frontmatter.title.trim();
  }
  const heading = /^#\s+(.+)$/m.exec(markdown);
  if (heading) return heading[1].trim();
  return '未命名文档';
}

/** markdown → 平台 HTML（预览、复制、草稿共用同一条渲染链路）。 */
export async function renderArticle(request: ConvertRequest): Promise<ConvertResponse> {
  // 公式渲染器按需初始化，首次转换时等待就绪。
  await ensureMathJax();

  const platform: Platform = request.platform ?? 'wechat';
  const theme = getThemeInfo(request.theme);
  const { ast, frontmatter } = parseMarkdown(request.markdown, { mermaid: request.mermaid });

  const html = renderDocument(ast, {
    className: 'publish-theme',
    macStyle: true,
    scrollWrappers: platform === 'wechat' ? (request.scrollWrappers ?? true) : false,
    blockquoteIconColor: theme.id === 'default' ? undefined : theme.accent
  });

  let output = inlineForPlatform(html, getThemeCss(theme.id), platform);
  if (platform === 'wechat') {
    output = postProcessWechat(output);
  } else {
    output = output.replace(/\sid="[^"]*"/g, '');
  }

  return { html: output, title: extractTitle(request.markdown, frontmatter) };
}
