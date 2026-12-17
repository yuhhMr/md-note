export type UASTNode =
  | UASTDocument
  | UASTHeading
  | UASTParagraph
  | UASTCodeBlock
  | UASTBlockquote
  | UASTList
  | UASTListItem
  | UASTTable
  | UASTTableRow
  | UASTTableCell
  | UASTImage
  | UASTLink
  | UASTEmphasis
  | UASTStrong
  | UASTInlineCode
  | UASTText
  | UASTBreak
  | UASTThematicBreak
  | UASTMath;

export interface UASTBase {
  type: string;
}

export interface UASTDocument extends UASTBase {
  type: 'document';
  children: UASTNode[];
}

export interface UASTHeading extends UASTBase {
  type: 'heading';
  level: 1 | 2 | 3 | 4 | 5 | 6;
  children: UASTNode[];
}

export interface UASTParagraph extends UASTBase {
  type: 'paragraph';
  children: UASTNode[];
}

export interface UASTCodeBlock extends UASTBase {
  type: 'codeBlock';
  lang?: string;
  meta?: string;
  value: string;
}

export interface UASTBlockquote extends UASTBase {
  type: 'blockquote';
  children: UASTNode[];
}

export interface UASTList extends UASTBase {
  type: 'list';
  ordered: boolean;
  start?: number;
  children: UASTNode[];
}

export interface UASTListItem extends UASTBase {
  type: 'listItem';
  children: UASTNode[];
}

export interface UASTTable extends UASTBase {
  type: 'table';
  align: Array<'left' | 'center' | 'right' | null>;
  children: UASTNode[];
}

export interface UASTTableRow extends UASTBase {
  type: 'tableRow';
  children: UASTNode[];
}

export interface UASTTableCell extends UASTBase {
  type: 'tableCell';
  children: UASTNode[];
}

export interface UASTImage extends UASTBase {
  type: 'image';
  url: string;
  alt: string;
  title?: string;
}

export interface UASTLink extends UASTBase {
  type: 'link';
  url: string;
  title?: string;
  children: UASTNode[];
}

export interface UASTEmphasis extends UASTBase {
  type: 'emphasis';
  children: UASTNode[];
}

export interface UASTStrong extends UASTBase {
  type: 'strong';
  children: UASTNode[];
}

export interface UASTInlineCode extends UASTBase {
  type: 'inlineCode';
  value: string;
}

export interface UASTText extends UASTBase {
  type: 'text';
  value: string;
}

export interface UASTBreak extends UASTBase {
  type: 'break';
}

export interface UASTThematicBreak extends UASTBase {
  type: 'thematicBreak';
}

export interface UASTMath extends UASTBase {
  type: 'math';
  value: string;
  inline: boolean;
}

export interface ArticleMeta {
  title: string;
  digest?: string;
  author?: string;
  theme?: string;
  macStyle?: boolean;
  scrollWrappers?: boolean;
}
