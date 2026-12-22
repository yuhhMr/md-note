import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import java from 'highlight.js/lib/languages/java';
import cpp from 'highlight.js/lib/languages/cpp';
import c from 'highlight.js/lib/languages/c';
import python from 'highlight.js/lib/languages/python';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import sql from 'highlight.js/lib/languages/sql';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import go from 'highlight.js/lib/languages/go';
import yaml from 'highlight.js/lib/languages/yaml';
import markdownLang from 'highlight.js/lib/languages/markdown';
import { renderMathJax } from './mathjax';
import { computeColumnWidths } from './table-widths';
import type {
  UASTDocument,
  UASTNode,
  UASTParagraph,
  UASTTable,
  UASTTableCell,
  UASTTableRow
} from './ast';

// 只注册常用语言：highlight.js 全量包在 Node 冷启动时接近 3 秒。
const LANGUAGES = {
  javascript,
  typescript,
  java,
  cpp,
  c,
  python,
  bash,
  json,
  sql,
  xml,
  html: xml,
  css,
  go,
  yaml,
  markdown: markdownLang
} as const;

for (const [name, definition] of Object.entries(LANGUAGES)) {
  hljs.registerLanguage(name, definition);
}

export interface RenderOptions {
  className?: string;
  macStyle?: boolean;
  /** 代码块、表格外套横向滚动容器，公众号粘贴路径需要 */
  scrollWrappers?: boolean;
  /** 引用块左上角提示图标颜色，不传则不输出图标 */
  blockquoteIconColor?: string;
}

export function renderDocument(doc: UASTDocument, options: RenderOptions = {}): string {
  const className = options.className ?? 'publish-theme';
  const body = doc.children.map((child) => renderNode(child, options)).join('');
  return `<section class="${className}">\n${body}\n</section>`;
}

export function renderNode(node: UASTNode, options: RenderOptions = {}): string {
  switch (node.type) {
    case 'document':
      return renderDocument(node, options);
    case 'heading':
      return `<h${node.level}>${renderChildren(node.children, options)}</h${node.level}>`;
    case 'paragraph':
      return renderParagraph(node, options);
    case 'codeBlock':
      return renderCodeBlock(node.lang, node.value, options);
    case 'blockquote': {
      const icon = options.blockquoteIconColor
        ? blockquoteIcon(options.blockquoteIconColor)
        : '';
      return `<blockquote>${icon}${renderChildren(node.children, options)}</blockquote>`;
    }
    case 'list': {
      const tag = node.ordered ? 'ol' : 'ul';
      return `<${tag}>${renderChildren(node.children, options)}</${tag}>`;
    }
    case 'listItem':
      return `<li>${renderChildren(node.children, options)}</li>`;
    case 'table':
      return renderTable(node as UASTTable, options);
    case 'tableRow':
      return `<tr>${renderChildren(node.children, options)}</tr>`;
    case 'tableCell': {
      const style = options.scrollWrappers
        ? ' style="white-space:nowrap;word-break:normal;"'
        : '';
      return `<td${style}>${renderChildren(node.children, options)}</td>`;
    }
    case 'image': {
      const src = sanitizeImageUrl(node.url);
      if (!src) return escapeHtml(node.alt);
      return `<img src="${escapeHtml(src)}" alt="${escapeHtml(node.alt)}"${node.title ? ` title="${escapeHtml(node.title)}"` : ''} />`;
    }
    case 'link': {
      const href = sanitizeLinkUrl(node.url);
      if (!href) return renderChildren(node.children, options);
      const external = /^(?:https?:)?\/\//i.test(href);
      const externalAttrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a href="${escapeHtml(href)}"${externalAttrs}${node.title ? ` title="${escapeHtml(node.title)}"` : ''}>${renderChildren(node.children, options)}</a>`;
    }
    case 'emphasis':
      return `<em>${renderChildren(node.children, options)}</em>`;
    case 'strong':
      return `<strong>${renderChildren(node.children, options)}</strong>`;
    case 'inlineCode':
      return `<code>${escapeHtml(node.value)}</code>`;
    case 'text':
      return escapeHtml(node.value).replace(/\n/g, '<br />');
    case 'break':
      return '<br />';
    case 'thematicBreak':
      return '<hr />';
    case 'math':
      return renderMath(node.value, node.inline);
    default:
      return '';
  }
}

function renderChildren(children: UASTNode[], options: RenderOptions): string {
  return children.map((child) => renderNode(child, options)).join('');
}

function renderParagraph(node: UASTParagraph, options: RenderOptions): string {
  // remark-math 把 $$...$$ 解析成独立段落里的单个 math 节点，这里还原成块级公式。
  if (node.children.length === 1 && node.children[0].type === 'math') {
    return renderMath(node.children[0].value, false);
  }
  return `<p>${renderChildren(node.children, options)}</p>`;
}

function renderTable(node: UASTTable, options: RenderOptions): string {
  const [headerRow, ...bodyRows] = node.children;
  const widths = computeColumnWidths(node);
  const colgroup = `<colgroup>${widths.map((w) => `<col style="width:${w}%;">`).join('')}</colgroup>`;

  const cellStyle = options.scrollWrappers ? ' style="white-space:nowrap;word-break:normal;"' : '';
  const renderHeaderCell = (cell: UASTNode) =>
    `<th${cellStyle}>${renderChildren((cell as UASTTableCell).children, options)}</th>`;
  const renderRow = (row: UASTNode) =>
    `<tr>${renderChildren((row as UASTTableRow).children, options)}</tr>`;

  const header = `<tr>${(headerRow as UASTTableRow).children.map(renderHeaderCell).join('')}</tr>`;
  const tableStyle = options.scrollWrappers
    ? 'width:auto;min-width:100%;table-layout:auto;'
    : 'width:100%;table-layout:fixed;';
  const table = `<table style="${tableStyle}">${colgroup}<tbody>${header}${bodyRows
    .map((row) => renderRow(row))
    .join('')}</tbody></table>`;

  if (!options.scrollWrappers) return table;

  const outerStyle = 'display:block;overflow-x:auto;-webkit-overflow-scrolling:touch;max-width:100%;';
  const innerStyle = 'display:inline-block;min-width:100%;';
  return `<section style="${outerStyle}"><section style="${innerStyle}">${table}</section></section>`;
}

function blockquoteIcon(color: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;line-height:1;">` +
    `<path d="M12 2a5 5 0 0 0-5 5c0 1.9 1.1 3.6 2.7 4.5.3.2.5.5.5.9V18a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-5.6c0-.4.2-.7.5-.9A5 5 0 0 0 17 7a5 5 0 0 0-5-5Zm-1 16h2v2h-2v-2Z"/></svg>`;
  return `<span class="publish-blockquote-icon" style="display:block;margin-bottom:8px;line-height:1;color:${escapeHtml(color)};">${svg}</span>`;
}

function renderCodeBlock(lang: string | undefined, value: string, options: RenderOptions): string {
  const macStyle = options.macStyle ?? true;
  const language = lang ?? 'text';

  let highlighted = lang && hljs.getLanguage(lang)
    ? hljs.highlight(value, { language: lang }).value
    : escapeHtml(value);
  highlighted = replaceCodeWhitespace(highlighted);

  const header = macStyle
    ? `<div class="code-header" style="display:block;padding:0;white-space:nowrap;"><span style="display:inline-block;width:50%;vertical-align:middle;text-align:left;padding:10px 0 10px 16px;box-sizing:border-box;line-height:1;">${macTrafficLights()}</span><span class="code-lang" style="display:inline-block;width:50%;vertical-align:middle;text-align:right;padding:10px 16px 10px 0;box-sizing:border-box;line-height:1;">${escapeHtml(language)}</span></div>`
    : '';

  const preStyle = options.scrollWrappers
    ? 'overflow-x:auto;-webkit-overflow-scrolling:touch;'
    : 'overflow-x:visible;';
  const codeStyle = options.scrollWrappers
    ? 'white-space:nowrap;word-wrap:normal;word-break:normal;overflow:visible;'
    : 'white-space:pre-wrap;word-wrap:break-word;word-break:break-all;overflow:hidden;';

  return `<section class="publish-code-block">${header}<pre style="${preStyle}"><code class="hljs language-${escapeHtml(language)}" style="${codeStyle}">${highlighted}</code></pre></section>`;
}

/**
 * 公众号保存草稿时会丢掉标签之间的纯空白文本节点，导致代码高亮的空格消失。
 * 处理方式（与 doocs/md 一致）：
 * 1. 把相邻 `<span>` 之间的空白移进后一个 span；
 * 2. 文本节点里的空白统一写成 `&nbsp;` 实体（微信会过滤字面量与 U+00A0）。
 */
function replaceCodeWhitespace(html: string): string {
  let formatted = html;

  formatted = formatted.replace(
    /(<span[^>]*>[^<]*<\/span>)(\s+)(<span[^>]*>[^<]*<\/span>)/g,
    (_match, first: string, spaces: string, second: string) =>
      first + second.replace(/^(<span[^>]*>)/, `$1${spaces}`)
  );

  formatted = formatted.replace(/(\s+)(<span[^>]*>)/g, (_match, spaces: string, span: string) =>
    span.replace(/^(<span[^>]*>)/, `$1${spaces}`)
  );

  formatted = formatted.replace(/\t/g, '    ');

  return formatted.replace(/(>[^<]+)|(^[^<]+)/g, (text) =>
    text.replace(/\r\n|\r|\n/g, '<br/>').replace(/[ \u00A0]/g, '&nbsp;')
  );
}

/** 公式统一走 LaTeX → MathJax SVG，公众号与知乎共用同一份输出。 */
function renderMath(value: string, inline: boolean): string {
  try {
    return renderMathJax(value, inline);
  } catch {
    // 渲染兜底：保留 LaTeX 原文（含定界符），避免公式被静默吞掉。
    const tag = inline ? 'span' : 'div';
    return `<${tag} class="math">${escapeHtml(inline ? `$${value}$` : `$$${value}$$`)}</${tag}>`;
  }
}

function macTrafficLights(): string {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="52" height="12" viewBox="0 0 52 12" aria-hidden="true" style="display:inline-block;vertical-align:middle;line-height:1;margin-right:8px;flex-shrink:0;">' +
    '<circle cx="6" cy="6" r="5.5" fill="#ff5f57" />' +
    '<circle cx="6" cy="6" r="5.5" fill="none" stroke="#e0443e" stroke-width="0.5" />' +
    '<circle cx="26" cy="6" r="5.5" fill="#febc2e" />' +
    '<circle cx="26" cy="6" r="5.5" fill="none" stroke="#f09b13" stroke-width="0.5" />' +
    '<circle cx="46" cy="6" r="5.5" fill="#28c840" />' +
    '<circle cx="46" cy="6" r="5.5" fill="none" stroke="#1aab29" stroke-width="0.5" />' +
    '</svg>'
  );
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 去除空白与控制字符后再判断协议，避免 `java\nscript:` 之类的绕过。 */
function compactUrl(value: string): string {
  return value.trim().replace(/[\u0000-\u001f\u007f\s]+/g, '');
}

/** Markdown 链接只允许 http(s)、mailto、tel 以及相对/锚点地址。 */
export function sanitizeLinkUrl(raw: string): string | null {
  const value = raw.trim();
  const compact = compactUrl(value);
  if (!compact) return null;

  const schemeMatch = /^([^/?#]*):/.exec(compact);
  if (!schemeMatch) return value;

  const scheme = schemeMatch[1].toLowerCase();
  return scheme === 'http' || scheme === 'https' || scheme === 'mailto' || scheme === 'tel'
    ? value
    : null;
}

/** 图片只允许 http(s)、安全位图 data URI 以及相对路径，禁止 SVG data URI 等主动内容。 */
export function sanitizeImageUrl(raw: string): string | null {
  const value = raw.trim();
  const compact = compactUrl(value);
  if (!compact) return null;

  if (/^data:/i.test(compact)) {
    return /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/]+={0,2}$/i.test(compact)
      ? value
      : null;
  }

  const schemeMatch = /^([^/?#]*):/.exec(compact);
  if (!schemeMatch) return value;

  const scheme = schemeMatch[1].toLowerCase();
  return scheme === 'http' || scheme === 'https' ? value : null;
}
