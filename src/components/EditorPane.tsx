import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { basicSetup } from 'codemirror';
import { markdown } from '@codemirror/lang-markdown';
import { EditorSelection } from '@codemirror/state';
import { EditorView, placeholder, type Command } from '@codemirror/view';
import {
  bold,
  h1,
  h2,
  h3,
  h4,
  h5,
  h6,
  image,
  italic,
  link,
  ol,
  quote,
  todo,
  ul
} from 'codemirror-markdown-commands';
import headingSvg from '@primer/octicons/build/svg/heading-16.svg?raw';
import boldSvg from '@primer/octicons/build/svg/bold-16.svg?raw';
import italicSvg from '@primer/octicons/build/svg/italic-16.svg?raw';
import listUnorderedSvg from '@primer/octicons/build/svg/list-unordered-16.svg?raw';
import listOrderedSvg from '@primer/octicons/build/svg/list-ordered-16.svg?raw';
import tasklistSvg from '@primer/octicons/build/svg/tasklist-16.svg?raw';
import quoteSvg from '@primer/octicons/build/svg/quote-16.svg?raw';
import codeSvg from '@primer/octicons/build/svg/code-16.svg?raw';
import fileCodeSvg from '@primer/octicons/build/svg/file-code-16.svg?raw';
import linkSvg from '@primer/octicons/build/svg/link-16.svg?raw';
import imageSvg from '@primer/octicons/build/svg/image-16.svg?raw';
import tableSvg from '@primer/octicons/build/svg/table-16.svg?raw';
import lightBulbSvg from '@primer/octicons/build/svg/light-bulb-16.svg?raw';
import horizontalRuleSvg from '@primer/octicons/build/svg/horizontal-rule-16.svg?raw';
import workflowSvg from '@primer/octicons/build/svg/workflow-16.svg?raw';
import chevronDownSvg from '@primer/octicons/build/svg/chevron-down-16.svg?raw';
import { IconUpload } from './icons';

interface EditorPaneProps {
  value: string;
  onChange: (value: string) => void;
  onImportFile: (file: File) => void;
  ref?: Ref<EditorPaneHandle>;
}

export interface EditorPaneHandle {
  scrollToHeading: (index: number) => void;
}

interface MarkdownAction {
  id: string;
  label: string;
  command: Command;
  icon?: string;
}

interface MarkdownTool {
  id: string;
  label: string;
  icon?: string;
  text?: string;
  command?: Command;
  actions?: MarkdownAction[];
  /** 表格使用行列选择器，而不是普通菜单 */
  picker?: 'table';
}

const wrapSelection = (before: string, after = before, placeholder = ''): Command => (view) => {
  const { state } = view;
  view.dispatch(
    state.changeByRange((range) => {
      const selected = state.sliceDoc(range.from, range.to);
      const content = selected || placeholder;
      const start = range.from + before.length;
      return {
        changes: { from: range.from, to: range.to, insert: before + content + after },
        range: EditorSelection.range(start, start + content.length)
      };
    })
  );
  view.focus();
  return true;
};

const blockCommand = (
  create: (selected: string) => { snippet: string; selectionStart?: number; selectionEnd?: number }
): Command => (view) => {
  const { state } = view;
  const range = state.selection.main;
  const { snippet, selectionStart = snippet.length, selectionEnd = selectionStart } = create(
    state.sliceDoc(range.from, range.to)
  );
  const before = state.sliceDoc(0, range.from);
  const after = state.sliceDoc(range.to);
  const prefix = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const suffix = !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const start = range.from + prefix.length + selectionStart;
  const end = range.from + prefix.length + selectionEnd;

  view.dispatch({
    changes: { from: range.from, to: range.to, insert: prefix + snippet + suffix },
    selection: EditorSelection.range(start, end)
  });
  view.focus();
  return true;
};

const inlineCode = wrapSelection('`', '`', '代码');
const inlineMath = wrapSelection('$', '$', 'E = mc^2');

const codeBlock = blockCommand((selected) => {
  const before = '```typescript\n';
  const content = selected || 'const message = "Hello, Markdown";';
  return {
    snippet: `${before}${content}\n\`\`\``,
    selectionStart: before.length,
    selectionEnd: before.length + content.length
  };
});

const mathBlock = blockCommand((selected) => {
  const before = '$$\n';
  const content = selected || 'E = mc^2';
  return {
    snippet: `${before}${content}\n$$`,
    selectionStart: before.length,
    selectionEnd: before.length + content.length
  };
});

/** rows 含表头行，因此最少 2 行（表头 + 分隔行）。 */
const insertTable = (rows: number, cols: number): Command => blockCommand(() => {
  const cell = (label: string) => Array.from({ length: cols }, (_, index) => `${label} ${index + 1}`);
  const header = `| ${cell('列').join(' | ')} |`;
  const divider = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`;
  const body = Array.from({ length: Math.max(1, rows - 2) }, () => `| ${cell('内容').join(' | ')} |`).join('\n');
  const snippet = body ? `${header}\n${divider}\n${body}` : `${header}\n${divider}`;
  const firstCell = header.indexOf('列 1');
  return {
    snippet,
    selectionStart: firstCell,
    selectionEnd: firstCell + (cols > 0 ? '列 1'.length : 0)
  };
});

const divider = blockCommand(() => ({ snippet: '---' }));

const mermaid = (source: string) => blockCommand(() => ({ snippet: `\`\`\`mermaid\n${source}\n\`\`\`` }));

const frontMatter: Command = (view) => {
  if (view.state.doc.sliceString(0, 4) === '---\n') {
    view.focus();
    return false;
  }
  const before = '---\ntitle: ';
  const title = '未命名文档';
  view.dispatch({
    changes: { from: 0, insert: `${before}${title}\ndescription: \n---\n\n` },
    selection: EditorSelection.range(before.length, before.length + title.length)
  });
  view.focus();
  return true;
};

const escapeMarkdown: Command = (view) => {
  const { state } = view;
  view.dispatch(
    state.changeByRange((range) => {
      const selected = state.sliceDoc(range.from, range.to);
      if (!selected) {
        return {
          changes: { from: range.from, insert: '\\' },
          range: EditorSelection.cursor(range.from + 1)
        };
      }
      const escaped = selected.replace(/([\\`*_{}\[\]()#+\-.!|>])/g, '\\$1');
      return {
        changes: { from: range.from, to: range.to, insert: escaped },
        range: EditorSelection.range(range.from, range.from + escaped.length)
      };
    })
  );
  view.focus();
  return true;
};

const MARKDOWN_TOOLS: MarkdownTool[] = [
  {
    id: 'heading',
    label: '标题',
    icon: headingSvg,
    actions: [
      { id: 'h1', label: '一级标题', command: h1 },
      { id: 'h2', label: '二级标题', command: h2 },
      { id: 'h3', label: '三级标题', command: h3 },
      { id: 'h4', label: '四级标题', command: h4 },
      { id: 'h5', label: '五级标题', command: h5 },
      { id: 'h6', label: '六级标题', command: h6 }
    ]
  },
  {
    id: 'format',
    label: '文本格式',
    icon: boldSvg,
    actions: [
      { id: 'bold', label: '粗体', command: bold, icon: boldSvg },
      { id: 'italic', label: '斜体', command: italic, icon: italicSvg }
    ]
  },
  {
    id: 'list',
    label: '列表',
    icon: listUnorderedSvg,
    actions: [
      { id: 'ul', label: '无序列表', command: ul, icon: listUnorderedSvg },
      { id: 'ol', label: '有序列表', command: ol, icon: listOrderedSvg },
      { id: 'todo', label: '任务列表', command: todo, icon: tasklistSvg }
    ]
  },
  { id: 'quote', label: '引用块', icon: quoteSvg, command: quote },
  {
    id: 'code',
    label: '代码',
    icon: codeSvg,
    actions: [
      { id: 'inline-code', label: '行内代码', command: inlineCode, icon: codeSvg },
      { id: 'code-block', label: '代码块', command: codeBlock, icon: fileCodeSvg }
    ]
  },
  { id: 'link', label: '链接', icon: linkSvg, command: link },
  { id: 'image', label: '图片', icon: imageSvg, command: image },
  { id: 'table', label: '表格', icon: tableSvg, picker: 'table' },
  {
    id: 'advanced',
    label: '高级技巧',
    icon: lightBulbSvg,
    actions: [
      { id: 'front-matter', label: '文档属性（Front Matter）', command: frontMatter },
      { id: 'escape', label: '转义所选 Markdown 符号', command: escapeMarkdown }
    ]
  },
  { id: 'divider', label: '分割线', icon: horizontalRuleSvg, command: divider },
  {
    id: 'math',
    label: '数学公式',
    text: '∑',
    actions: [
      { id: 'inline-math', label: '行内公式', command: inlineMath },
      { id: 'block-math', label: '块级公式', command: mathBlock }
    ]
  },
  {
    id: 'diagram',
    label: '图表绘制',
    icon: workflowSvg,
    actions: [
      {
        id: 'flowchart',
        label: '流程图（Flowchart）',
        command: mermaid('flowchart LR\n  A[开始] --> B[处理]\n  B --> C[结束]')
      },
      {
        id: 'sequence',
        label: '时序图（Sequence）',
        command: mermaid('sequenceDiagram\n  participant A as 用户\n  participant B as 系统\n  A->>B: 提交内容\n  B-->>A: 返回结果')
      },
      {
        id: 'class',
        label: '类图（Class）',
        command: mermaid(
          'classDiagram\n  class Article {\n    +String title\n    +render() String\n  }\n  class Theme {\n    +String name\n  }\n  Article --> Theme : 使用'
        )
      },
      {
        id: 'state',
        label: '状态图（State）',
        command: mermaid('stateDiagram-v2\n  [*] --> Draft\n  Draft --> Preview : 排版\n  Preview --> Published : 提交\n  Published --> [*]')
      },
      {
        id: 'gantt',
        label: '甘特图（Gantt）',
        command: mermaid(
          'gantt\n  title 内容排期\n  dateFormat YYYY-MM-DD\n  section 写作\n  初稿 :a1, 2026-01-01, 3d\n  修订 :a2, after a1, 2d\n  section 发布\n  排版 :a3, after a2, 1d'
        )
      },
      {
        id: 'pie',
        label: '饼图（Pie）',
        command: mermaid('pie title 内容分布\n  "已完成" : 60\n  "进行中" : 40')
      }
    ]
  }
];

function ToolIcon({ icon, text }: { icon?: string; text?: string }) {
  if (text) return <span className="md-tool-text" aria-hidden="true">{text}</span>;
  return <span className="md-tool-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon ?? '' }} />;
}

const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: '14px',
    backgroundColor: 'transparent'
  },
  '.cm-scroller': {
    fontFamily: '"SFMono-Regular", Consolas, "Liberation Mono", Menlo, "Microsoft YaHei", monospace',
    lineHeight: '1.8',
    padding: '12px 0 56px'
  },
  '.cm-content': {
    padding: '0 26px'
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    border: 'none',
    color: 'var(--muted)',
    paddingLeft: '10px'
  },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--accent) 6%, transparent)' },
  '.cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--accent) 6%, transparent)' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
    backgroundColor: 'color-mix(in srgb, var(--accent) 16%, transparent)'
  }
});

export function EditorPane({ value, onChange, onImportFile, ref }: EditorPaneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const [dragOver, setDragOver] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [tablePick, setTablePick] = useState({ rows: '3', cols: '3' });
  const [tableHover, setTableHover] = useState<{ rows: number; cols: number } | null>(null);

  onChangeRef.current = onChange;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const view = new EditorView({
      doc: value,
      parent: host,
      extensions: [
        basicSetup,
        markdown(),
        EditorView.lineWrapping,
        placeholder('开始输入 Markdown，或把 .md 文件拖进来…'),
        editorTheme,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        })
      ]
    });

    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
    }
  }, [value]);

  useImperativeHandle(ref, () => ({
    scrollToHeading(index: number) {
      const view = viewRef.current;
      if (!view) return;
      const position = findHeadingPositions(view.state.doc.toString())[index];
      if (position === undefined) return;
      view.dispatch({
        effects: EditorView.scrollIntoView(position, { y: 'start', yMargin: 12 })
      });
    }
  }), []);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!toolbarRef.current?.contains(event.target as Node)) setOpenMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenu(null);
        viewRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const run = (command: Command) => {
    const view = viewRef.current;
    if (!view) return;
    command(view);
    view.focus();
    setOpenMenu(null);
  };

  const clampPick = (value: string, min: number, max: number, fallback: number) => {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  };

  const applyTablePick = () => {
    const rows = clampPick(tablePick.rows, 2, 30, 3);
    const cols = clampPick(tablePick.cols, 1, 12, 3);
    setTablePick({ rows: String(rows), cols: String(cols) });
    run(insertTable(rows, cols));
    setTableHover(null);
  };

  return (
    <section className="pane pane-editor">
      <header className="pane-head">
        <div className="pane-title">
          <span className="pane-dot" aria-hidden="true" />
          Markdown 编辑器
        </div>
        <div className="pane-tools">
          <div className="markdown-toolbar" ref={toolbarRef} role="toolbar" aria-label="Markdown 快捷编辑">
            {MARKDOWN_TOOLS.map((tool) => (
              <div className="md-tool-wrap" key={tool.id}>
                <button
                  type="button"
                  className={`md-tool${openMenu === tool.id ? ' is-active' : ''}`}
                  title={tool.label}
                  aria-label={tool.label}
                  aria-haspopup={tool.actions || tool.picker ? 'menu' : undefined}
                  aria-expanded={tool.actions || tool.picker ? openMenu === tool.id : undefined}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    if (tool.actions || tool.picker) {
                      const next = openMenu === tool.id ? null : tool.id;
                      setOpenMenu(next);
                      setTableHover(null);
                    } else if (tool.command) {
                      run(tool.command);
                    }
                  }}
                >
                  <ToolIcon icon={tool.icon} text={tool.text} />
                  {tool.actions || tool.picker ? <ToolIcon icon={chevronDownSvg} /> : null}
                </button>

                {tool.actions && openMenu === tool.id ? (
                  <div className="md-menu" role="menu" aria-label={tool.label}>
                    {tool.actions.map((action) => (
                      <button
                        type="button"
                        role="menuitem"
                        key={action.id}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => run(action.command)}
                      >
                        {action.icon ? <ToolIcon icon={action.icon} /> : null}
                        <span>{action.label}</span>
                      </button>
                    ))}
                  </div>
                ) : null}

                {tool.picker === 'table' && openMenu === tool.id ? (
                  <div className="md-picker" role="dialog" aria-label="插入表格">
                    <div className="md-picker-head">
                      <span>选择行列</span>
                      <strong className="md-picker-size">
                        {tableHover ? `${tableHover.cols} × ${tableHover.rows}` : '拖选'}
                      </strong>
                    </div>

                    <div
                      className="md-picker-grid"
                      onMouseLeave={() => setTableHover(null)}
                    >
                      {Array.from({ length: 8 }).flatMap((_, row) =>
                        Array.from({ length: 8 }).map((__, col) => {
                          const active = !!tableHover && row < tableHover.rows && col < tableHover.cols;
                          return (
                            <button
                              type="button"
                              key={`${row}-${col}`}
                              className={`md-picker-cell${active ? ' is-on' : ''}`}
                              aria-label={`${col + 1} 列 ${row + 1} 行`}
                              onMouseDown={(event) => event.preventDefault()}
                              onMouseEnter={() => setTableHover({ rows: row + 1, cols: col + 1 })}
                              onClick={() => run(insertTable(row + 1, col + 1))}
                            />
                          );
                        })
                      )}
                    </div>

                    <div className="md-picker-custom">
                      <label>
                        行
                        <input
                          type="number"
                          min={2}
                          max={30}
                          value={tablePick.rows}
                          onChange={(event) => setTablePick((prev) => ({ ...prev, rows: event.target.value }))}
                          onBlur={() => setTablePick((prev) => ({ ...prev, rows: String(clampPick(prev.rows, 2, 30, 3)) }))}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') applyTablePick();
                          }}
                        />
                      </label>
                      <label>
                        列
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={tablePick.cols}
                          onChange={(event) => setTablePick((prev) => ({ ...prev, cols: event.target.value }))}
                          onBlur={() => setTablePick((prev) => ({ ...prev, cols: String(clampPick(prev.cols, 1, 12, 3)) }))}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') applyTablePick();
                          }}
                        />
                      </label>
                      <button type="button" className="md-picker-apply" onClick={applyTablePick}>
                        插入
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </header>

      <div
        className={`pane-body editor-body${dragOver ? ' is-dragover' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          setDragOver(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          const file = event.dataTransfer.files?.[0];
          if (file) onImportFile(file);
        }}
      >
        <div className="editor-host" ref={hostRef} />

        {dragOver ? (
          <div className="drag-overlay">
            <IconUpload width={30} height={30} />
            <span>松开以导入 Markdown 文件</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** 与大纲解析保持一致：跳过代码块，返回每个标题行的起始偏移量。 */
function findHeadingPositions(markdown: string): number[] {
  const positions: number[] = [];
  let inCode = false;
  let offset = 0;

  for (const line of markdown.split('\n')) {
    if (/^\s*```/.test(line)) {
      inCode = !inCode;
    } else if (!inCode && /^(#{1,6})\s+(.+)$/.test(line)) {
      positions.push(offset);
    }
    offset += line.length + 1;
  }

  return positions;
}
