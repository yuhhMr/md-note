import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import matter from 'gray-matter';
import type { Node, Parent } from 'unist';
import type {
  Root,
  Heading,
  Paragraph,
  Code,
  Blockquote,
  List,
  ListItem,
  Table,
  TableRow,
  TableCell,
  Image,
  Link,
  InlineCode,
  Text
} from 'mdast';
import type { Math as MathNode, InlineMath } from 'mdast-util-math';
import { hashMermaid } from '../../shared/mermaid';
import type { UASTNode, UASTDocument } from './ast';

export interface ParseResult {
  ast: UASTDocument;
  frontmatter: Record<string, unknown>;
}

export interface ParseOptions {
  /**
   * mermaid 源码 hash → PNG data URI。
   * 服务端没有 DOM，图表由浏览器预先渲染好，这里只做替换。
   */
  mermaid?: Record<string, string>;
}

export function parseMarkdown(source: string, options: ParseOptions = {}): ParseResult {
  const { content: body, data } = matter(source);
  const mdast = unified().use(remarkParse).use(remarkGfm).use(remarkMath).parse(body) as Root;
  return {
    ast: {
      type: 'document',
      children: mdast.children
        .map((child) => transformNode(child, options))
        .filter((node): node is UASTNode => node !== null)
    },
    frontmatter: (data ?? {}) as Record<string, unknown>
  };
}

function transformNode(node: Node, options: ParseOptions): UASTNode | null {
  switch (node.type) {
    case 'heading':
      return transformHeading(node as Heading, options);
    case 'paragraph':
      return transformParagraph(node as Paragraph, options);
    case 'code':
      return transformCode(node as Code, options);
    case 'blockquote':
      return transformBlockquote(node as Blockquote, options);
    case 'list':
      return transformList(node as List, options);
    case 'listItem':
      return transformListItem(node as ListItem, options);
    case 'table':
      return transformTable(node as Table, options);
    case 'tableRow':
      return transformTableRow(node as TableRow, options);
    case 'tableCell':
      return transformTableCell(node as TableCell, options);
    case 'image':
      return transformImage(node as Image);
    case 'link':
      return transformLink(node as Link, options);
    case 'emphasis':
      return { type: 'emphasis', children: transformChildren(node as Parent, options) };
    case 'strong':
      return { type: 'strong', children: transformChildren(node as Parent, options) };
    case 'inlineCode':
      return { type: 'inlineCode', value: (node as InlineCode).value };
    case 'text':
      return transformText(node as Text);
    case 'math':
      return { type: 'math', value: (node as MathNode).value, inline: false };
    case 'inlineMath':
      return { type: 'math', value: (node as InlineMath).value, inline: true };
    case 'break':
      return { type: 'break' };
    case 'thematicBreak':
      return { type: 'thematicBreak' };
    default:
      return null;
  }
}

function transformChildren(parent: Parent, options: ParseOptions): UASTNode[] {
  return parent.children
    .map((child) => transformNode(child, options))
    .filter((node): node is UASTNode => node !== null);
}

function transformHeading(node: Heading, options: ParseOptions): UASTNode {
  const level = Math.min(Math.max(node.depth, 1), 6) as 1 | 2 | 3 | 4 | 5 | 6;
  return { type: 'heading', level, children: transformChildren(node, options) };
}

function transformParagraph(node: Paragraph, options: ParseOptions): UASTNode {
  return { type: 'paragraph', children: transformChildren(node, options) };
}

function transformCode(node: Code, options: ParseOptions): UASTNode {
  const lang = node.lang ?? undefined;

  // mermaid 由浏览器渲染成图片后回传，命中则直接作为图片节点输出。
  if (lang === 'mermaid') {
    const image = options.mermaid?.[hashMermaid(node.value)];
    if (typeof image === 'string' && image) {
      return { type: 'image', url: image, alt: 'mermaid diagram' };
    }
  }

  return {
    type: 'codeBlock',
    lang,
    meta: node.meta ?? undefined,
    value: node.value
  };
}

function transformBlockquote(node: Blockquote, options: ParseOptions): UASTNode {
  return { type: 'blockquote', children: transformChildren(node, options) };
}

function transformList(node: List, options: ParseOptions): UASTNode {
  return {
    type: 'list',
    ordered: node.ordered ?? false,
    start: node.start ?? undefined,
    children: transformChildren(node, options)
  };
}

function transformListItem(node: ListItem, options: ParseOptions): UASTNode {
  return { type: 'listItem', children: transformChildren(node, options) };
}

function transformTable(node: Table, options: ParseOptions): UASTNode {
  return {
    type: 'table',
    align: node.align ?? [],
    children: transformChildren(node, options)
  };
}

function transformTableRow(node: TableRow, options: ParseOptions): UASTNode {
  return { type: 'tableRow', children: transformChildren(node, options) };
}

function transformTableCell(node: TableCell, options: ParseOptions): UASTNode {
  return { type: 'tableCell', children: transformChildren(node, options) };
}

function transformImage(node: Image): UASTNode {
  return {
    type: 'image',
    url: node.url,
    alt: node.alt ?? '',
    title: node.title ?? undefined
  };
}

function transformLink(node: Link, options: ParseOptions): UASTNode {
  return {
    type: 'link',
    url: node.url,
    title: node.title ?? undefined,
    children: transformChildren(node, options)
  };
}

function transformText(node: Text): UASTNode {
  return { type: 'text', value: node.value };
}
