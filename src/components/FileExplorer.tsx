import { useEffect, useMemo, useState, type DragEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  getAvailableName,
  getFolderTreeIds,
  type EntryKind,
  type LocalDoc,
  type LocalFolder
} from '../lib/localDocs';
import { Dialog } from './Dialog';
import {
  IconChevronDown,
  IconChevronRight,
  IconClose,
  IconCollapse,
  IconDoc,
  IconFilePlus,
  IconFolder,
  IconFolderOpen,
  IconFolderPlus,
  IconMore,
  IconPen,
  IconTrash
} from './icons';

interface FileExplorerProps {
  docs: LocalDoc[];
  folders: LocalFolder[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onClearSelection: () => void;
  onCreate: (kind: EntryKind, parentId: string | null, name: string) => string | null;
  onRename: (kind: EntryKind, id: string, name: string) => string | null;
  onDelete: (kind: EntryKind, id: string) => boolean;
  onMove: (kind: EntryKind, id: string, parentId: string | null) => void;
  onClose: () => void;
}

interface ExplorerNode {
  kind: EntryKind;
  id: string;
  name: string;
  parentId: string | null;
  depth: number;
}

type EditorState =
  | { mode: 'create'; kind: EntryKind; parentId: string | null; name: string }
  | { mode: 'rename'; kind: EntryKind; id: string; parentId: string | null; name: string };

interface ContextMenuState {
  x: number;
  y: number;
  node: ExplorerNode | null;
}

const EXPANDED_STORAGE_KEY = 'mdnote:file-explorer.expanded';
const ROOT_DROP_ID = '__root__';

export function FileExplorer({
  docs,
  folders,
  activeId,
  onSelect,
  onClearSelection,
  onCreate,
  onRename,
  onDelete,
  onMove,
  onClose
}: FileExplorerProps) {
  const [expanded, setExpanded] = useState<Set<string>>(readExpandedFolders);
  const [selected, setSelected] = useState<{ kind: EntryKind; id: string } | null>(
    activeId ? { kind: 'file', id: activeId } : null
  );
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [editorError, setEditorError] = useState('');
  const [dragNode, setDragNode] = useState<ExplorerNode | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [deleting, setDeleting] = useState<ExplorerNode | null>(null);

  const visibleNodes = useMemo(() => buildVisibleNodes(docs, folders, expanded), [docs, folders, expanded]);
  const invalidDropFolderIds = useMemo(
    () => dragNode?.kind === 'folder' ? getFolderTreeIds(folders, dragNode.id) : null,
    [dragNode, folders]
  );

  useEffect(() => {
    try {
      localStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify([...expanded]));
    } catch {
      // 展开状态不可写时不影响文件管理。
    }
  }, [expanded]);

  useEffect(() => {
    if (!activeId) {
      setSelected(null);
      return;
    }
    setSelected({ kind: 'file', id: activeId });
    const activeDoc = docs.find((doc) => doc.id === activeId);
    if (!activeDoc) return;

    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const ancestors: string[] = [];
    const visited = new Set<string>();
    let parentId = activeDoc.parentId;
    while (parentId && !visited.has(parentId)) {
      visited.add(parentId);
      ancestors.push(parentId);
      parentId = byId.get(parentId)?.parentId ?? null;
    }
    if (ancestors.length === 0) return;

    setExpanded((current) => {
      const next = new Set(current);
      ancestors.forEach((id) => next.add(id));
      return next;
    });
  }, [activeId]);

  useEffect(() => {
    if (!selected) return;
    const exists = selected.kind === 'file'
      ? docs.some((doc) => doc.id === selected.id)
      : folders.some((folder) => folder.id === selected.id);
    if (!exists) setSelected(null);
  }, [docs, folders, selected]);

  useEffect(() => {
    if (!contextMenu) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [contextMenu]);

  const getCreateParent = (): string | null => {
    if (selected?.kind === 'folder' && folders.some((folder) => folder.id === selected.id)) return selected.id;
    if (selected?.kind === 'file') return docs.find((doc) => doc.id === selected.id)?.parentId ?? null;
    return docs.find((doc) => doc.id === activeId)?.parentId ?? null;
  };

  const beginCreate = (kind: EntryKind, parentId: string | null) => {
    if (parentId) setExpanded((current) => new Set(current).add(parentId));
    setEditor({ mode: 'create', kind, parentId, name: getAvailableName(kind, parentId, docs, folders) });
    setEditorError('');
    setContextMenu(null);
  };

  const beginRename = (node: ExplorerNode) => {
    setEditor({ mode: 'rename', kind: node.kind, id: node.id, parentId: node.parentId, name: node.name });
    setEditorError('');
    setContextMenu(null);
  };

  const commitEditor = () => {
    if (!editor) return;
    const name = editor.name.trim();
    const error = editor.mode === 'create'
      ? onCreate(editor.kind, editor.parentId, name)
      : onRename(editor.kind, editor.id, name);
    if (error) {
      setEditorError(error);
      return;
    }
    setEditor(null);
    setEditorError('');
  };

  const toggleFolder = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectNode = (node: ExplorerNode) => {
    setSelected({ kind: node.kind, id: node.id });
    if (node.kind === 'file') onSelect(node.id);
    else toggleFolder(node.id);
  };

  const canDropOn = (targetParentId: string | null): boolean => {
    if (!dragNode) return false;
    if (dragNode.parentId === targetParentId) return false;
    if (dragNode.kind === 'folder' && targetParentId && invalidDropFolderIds?.has(targetParentId)) return false;
    return true;
  };

  const startDrag = (event: DragEvent<HTMLDivElement>, node: ExplorerNode) => {
    setDragNode(node);
    setSelected({ kind: node.kind, id: node.id });
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', `${node.kind}:${node.id}`);
  };

  const finishDrag = () => {
    setDragNode(null);
    setDropTarget(null);
  };

  const dragOverFolder = (event: DragEvent<HTMLDivElement>, node: ExplorerNode) => {
    event.stopPropagation();
    if (node.kind !== 'folder' || !canDropOn(node.id)) {
      setDropTarget(null);
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDropTarget(node.id);
  };

  const dropOnFolder = (event: DragEvent<HTMLDivElement>, node: ExplorerNode) => {
    event.preventDefault();
    event.stopPropagation();
    if (dragNode && node.kind === 'folder' && canDropOn(node.id)) {
      onMove(dragNode.kind, dragNode.id, node.id);
      setExpanded((current) => new Set(current).add(node.id));
    }
    finishDrag();
  };

  const openContextMenu = (event: ReactMouseEvent<HTMLElement>, node: ExplorerNode | null) => {
    if (event.target instanceof HTMLInputElement) return;
    event.preventDefault();
    event.stopPropagation();
    if (node) setSelected({ kind: node.kind, id: node.id });
    const rect = event.currentTarget.getBoundingClientRect();
    setContextMenu({
      x: event.clientX || rect.left,
      y: event.clientY || rect.bottom,
      node
    });
  };

  const runMenuAction = (action: () => void) => {
    action();
    setContextMenu(null);
  };

  const deletingFolderIds = deleting?.kind === 'folder' ? getFolderTreeIds(folders, deleting.id) : null;
  const deletingFileCount = deletingFolderIds
    ? docs.filter((doc) => doc.parentId && deletingFolderIds.has(doc.parentId)).length
    : 1;
  const deletingChildFolderCount = deletingFolderIds ? deletingFolderIds.size - 1 : 0;

  const renderNameEditor = () => {
    if (!editor) return null;
    return (
      <NameEditor
        value={editor.name}
        error={editorError}
        onChange={(name) => {
          setEditor({ ...editor, name });
          setEditorError('');
        }}
        onCommit={commitEditor}
        onCancel={() => {
          setEditor(null);
          setEditorError('');
        }}
      />
    );
  };

  return (
    <section className="file-explorer" aria-label="文件管理器">
      <div className="sidebar-head">
        <span>文件管理器</span>
        <div className="sidebar-head-actions">
          <button
            type="button"
            className="sidebar-icon-btn"
            title="新建文件"
            aria-label="新建文件"
            onClick={() => beginCreate('file', getCreateParent())}
          >
            <IconFilePlus width={14} height={14} />
          </button>
          <button
            type="button"
            className="sidebar-icon-btn"
            title="新建文件夹"
            aria-label="新建文件夹"
            onClick={() => beginCreate('folder', getCreateParent())}
          >
            <IconFolderPlus width={14} height={14} />
          </button>
          <button
            type="button"
            className="sidebar-icon-btn"
            title="全部折叠"
            aria-label="全部折叠"
            onClick={() => setExpanded(new Set())}
          >
            <IconCollapse width={14} height={14} />
          </button>
          <button type="button" className="sidebar-icon-btn" title="收起侧边栏" aria-label="收起侧边栏" onClick={onClose}>
            <IconClose width={14} height={14} />
          </button>
        </div>
      </div>

      <div
        className={`file-tree-scroll${dropTarget === ROOT_DROP_ID ? ' is-drop-root' : ''}`}
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest('.file-tree-row')) {
            setSelected(null);
            onClearSelection();
          }
        }}
        onContextMenu={(event) => openContextMenu(event, null)}
        onDragOver={(event) => {
          if (!canDropOn(null)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setDropTarget(ROOT_DROP_ID);
        }}
        onDrop={(event) => {
          event.preventDefault();
          if (dragNode && canDropOn(null)) onMove(dragNode.kind, dragNode.id, null);
          finishDrag();
        }}
      >
        <ul className="file-list" role="tree" aria-label="文件和文件夹">
          {editor?.mode === 'create' && editor.parentId === null ? (
            <li className="file-tree-entry is-editing" role="treeitem" aria-level={1}>
              <div className="file-tree-row" style={{ paddingLeft: 6 }}>
                <span className="file-tree-toggle is-placeholder" />
                {editor.kind === 'file' ? <IconDoc className="file-tree-kind-icon" /> : <IconFolder className="file-tree-kind-icon" />}
                {renderNameEditor()}
              </div>
            </li>
          ) : null}

          {visibleNodes.map((node) => {
            const isRenaming = editor?.mode === 'rename' && editor.kind === node.kind && editor.id === node.id;
            const isExpanded = node.kind === 'folder' && expanded.has(node.id);
            const isSelected = selected?.kind === node.kind && selected.id === node.id;
            return (
              <li
                key={`${node.kind}:${node.id}`}
                className={`file-tree-entry${node.kind === 'file' && node.id === activeId ? ' is-active' : ''}${isSelected ? ' is-selected' : ''}`}
                role="treeitem"
                aria-level={node.depth + 1}
                aria-selected={isSelected}
                aria-expanded={node.kind === 'folder' ? isExpanded : undefined}
              >
                <div
                  className={`file-tree-row${dropTarget === node.id ? ' is-drop-target' : ''}`}
                  style={{ paddingLeft: 6 + node.depth * 14 }}
                  draggable={!isRenaming}
                  onDragStart={(event) => startDrag(event, node)}
                  onDragEnd={finishDrag}
                  onDragOver={(event) => dragOverFolder(event, node)}
                  onDrop={(event) => dropOnFolder(event, node)}
                  onContextMenu={(event) => openContextMenu(event, node)}
                >
                  {node.kind === 'folder' ? (
                    <button
                      type="button"
                      className="file-tree-toggle"
                      aria-label={isExpanded ? `折叠 ${node.name}` : `展开 ${node.name}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelected({ kind: 'folder', id: node.id });
                        toggleFolder(node.id);
                      }}
                    >
                      {isExpanded ? <IconChevronDown /> : <IconChevronRight />}
                    </button>
                  ) : (
                    <span className="file-tree-toggle is-placeholder" />
                  )}

                  {isRenaming ? (
                    <>
                      {node.kind === 'file' ? <IconDoc className="file-tree-kind-icon" /> : <IconFolder className="file-tree-kind-icon" />}
                      {renderNameEditor()}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="file-item"
                        title={node.name}
                        onClick={() => selectNode(node)}
                        onDoubleClick={() => beginRename(node)}
                        onKeyDown={(event) => {
                          if (event.key === 'F2') {
                            event.preventDefault();
                            beginRename(node);
                          } else if (event.key === 'Delete') {
                            event.preventDefault();
                            setDeleting(node);
                          } else if (node.kind === 'folder' && event.key === 'ArrowRight' && !isExpanded) {
                            event.preventDefault();
                            toggleFolder(node.id);
                          } else if (node.kind === 'folder' && event.key === 'ArrowLeft' && isExpanded) {
                            event.preventDefault();
                            toggleFolder(node.id);
                          }
                        }}
                      >
                        {node.kind === 'file' ? (
                          <IconDoc width={14} height={14} />
                        ) : isExpanded ? (
                          <IconFolderOpen width={14} height={14} />
                        ) : (
                          <IconFolder width={14} height={14} />
                        )}
                        <span>{node.name}</span>
                      </button>
                      <button
                        type="button"
                        className="file-tree-more"
                        title="更多操作"
                        aria-label={`${node.name} 更多操作`}
                        onClick={(event) => openContextMenu(event, node)}
                      >
                        <IconMore width={14} height={14} />
                      </button>
                    </>
                  )}
                </div>

                {editor?.mode === 'create' && editor.parentId === node.id ? (
                  <div className="file-tree-row file-tree-create-child" style={{ paddingLeft: 20 + node.depth * 14 }}>
                    <span className="file-tree-toggle is-placeholder" />
                    {editor.kind === 'file' ? <IconDoc className="file-tree-kind-icon" /> : <IconFolder className="file-tree-kind-icon" />}
                    {renderNameEditor()}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        {visibleNodes.length === 0 && !editor ? <p className="sidebar-empty">暂无文件</p> : null}
        {dragNode && canDropOn(null) ? <div className="file-tree-root-hint">移到根目录</div> : null}
      </div>

      {contextMenu ? createPortal(
        <div
          className="file-context-layer"
          data-scheme={document.querySelector('.app')?.getAttribute('data-scheme') ?? 'light'}
          onMouseDown={() => setContextMenu(null)}
          onContextMenu={(event) => {
            event.preventDefault();
            setContextMenu(null);
          }}
        >
          <div
            className="file-context-menu"
            role="menu"
            style={{
              left: Math.max(8, Math.min(contextMenu.x, window.innerWidth - 190)),
              top: Math.max(8, Math.min(contextMenu.y, window.innerHeight - 250))
            }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            {contextMenu.node?.kind !== 'file' ? (
              <>
                <button type="button" role="menuitem" onClick={() => runMenuAction(() => beginCreate('file', contextMenu.node?.id ?? null))}>
                  <IconFilePlus />新建文件
                </button>
                <button type="button" role="menuitem" onClick={() => runMenuAction(() => beginCreate('folder', contextMenu.node?.id ?? null))}>
                  <IconFolderPlus />新建文件夹
                </button>
                {contextMenu.node ? <div className="file-context-divider" /> : null}
              </>
            ) : null}
            {contextMenu.node ? (
              <>
                <button type="button" role="menuitem" onClick={() => runMenuAction(() => beginRename(contextMenu.node!))}>
                  <IconPen />重命名
                </button>
                {contextMenu.node.parentId ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runMenuAction(() => {
                      const node = contextMenu.node!;
                      onMove(node.kind, node.id, null);
                    })}
                  >
                    <IconFolder />移到根目录
                  </button>
                ) : null}
                <div className="file-context-divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="is-danger"
                  onClick={() => runMenuAction(() => setDeleting(contextMenu.node))}
                >
                  <IconTrash />删除
                </button>
              </>
            ) : null}
          </div>
        </div>,
        document.body
      ) : null}

      {deleting ? (
        <Dialog
          title={`删除${deleting.kind === 'file' ? '文件' : '文件夹'}`}
          titleIcon={<IconTrash width={18} height={18} />}
          width={400}
          onClose={() => setDeleting(null)}
          footer={
            <>
              <button type="button" className="btn btn-quiet" onClick={() => setDeleting(null)}>取消</button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  if (onDelete(deleting.kind, deleting.id)) setDeleting(null);
                }}
              >
                删除
              </button>
            </>
          }
        >
          <div className="file-delete-message">
            <p>确定删除「{deleting.name}」吗</p>
            {deleting.kind === 'folder' && (deletingFileCount > 0 || deletingChildFolderCount > 0) ? (
              <p>将同时删除其中 {deletingChildFolderCount} 个文件夹和 {deletingFileCount} 个文件</p>
            ) : null}
            <span>此操作不可撤销</span>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}

interface NameEditorProps {
  value: string;
  error: string;
  onChange: (value: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}

function NameEditor({ value, error, onChange, onCommit, onCancel }: NameEditorProps) {
  return (
    <div className="file-tree-editor">
      <input
        className={`file-rename${error ? ' is-error' : ''}`}
        value={value}
        aria-label="名称"
        aria-invalid={Boolean(error)}
        autoFocus
        onFocus={(event) => event.target.select()}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onCommit}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            onCancel();
          }
        }}
      />
      {error ? <span className="file-tree-error">{error}</span> : null}
    </div>
  );
}

function buildVisibleNodes(docs: LocalDoc[], folders: LocalFolder[], expanded: Set<string>): ExplorerNode[] {
  const folderChildren = new Map<string | null, LocalFolder[]>();
  const docChildren = new Map<string | null, LocalDoc[]>();

  folders.forEach((folder) => {
    const children = folderChildren.get(folder.parentId) ?? [];
    children.push(folder);
    folderChildren.set(folder.parentId, children);
  });
  docs.forEach((doc) => {
    const children = docChildren.get(doc.parentId) ?? [];
    children.push(doc);
    docChildren.set(doc.parentId, children);
  });

  const compareNames = (left: { name: string }, right: { name: string }) =>
    left.name.localeCompare(right.name, 'zh-CN', { numeric: true, sensitivity: 'base' });
  folderChildren.forEach((children) => children.sort(compareNames));
  docChildren.forEach((children) => children.sort(compareNames));

  const nodes: ExplorerNode[] = [];
  const visited = new Set<string>();
  const walk = (parentId: string | null, depth: number) => {
    folderChildren.get(parentId)?.forEach((folder) => {
      if (visited.has(folder.id)) return;
      visited.add(folder.id);
      nodes.push({ kind: 'folder', id: folder.id, name: folder.name, parentId: folder.parentId, depth });
      if (expanded.has(folder.id)) walk(folder.id, depth + 1);
    });
    docChildren.get(parentId)?.forEach((doc) => {
      nodes.push({ kind: 'file', id: doc.id, name: doc.name, parentId: doc.parentId, depth });
    });
  };

  walk(null, 0);
  return nodes;
}

function readExpandedFolders(): Set<string> {
  try {
    const value = JSON.parse(localStorage.getItem(EXPANDED_STORAGE_KEY) ?? '[]') as unknown;
    return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}
