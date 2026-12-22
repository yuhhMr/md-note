import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent
} from 'react';
import { createPortal } from 'react-dom';
import {
  MAX_FOLDER_DEPTH,
  canCreateFolderAt,
  getAvailableName,
  getDocPath,
  getFolderTreeIds,
  type EntryKind,
  type EntryRef,
  type LocalDoc,
  type LocalFolder
} from '../lib/localDocs';
import { useFolderExpansion } from '../hooks/useFolderExpansion';
import { Dialog } from './Dialog';
import {
  IconChevronDown,
  IconChevronRight,
  IconClose,
  IconCollapse,
  IconCopy,
  IconDoc,
  IconDownload,
  IconExpand,
  IconFilePlus,
  IconFolder,
  IconFolderOpen,
  IconFolderPlus,
  IconLink,
  IconMore,
  IconPen,
  IconSave,
  IconSearch,
  IconTrash
} from './icons';

interface FileExplorerProps {
  docs: LocalDoc[];
  folders: LocalFolder[];
  activeId: string | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelect: (id: string) => void;
  onClearSelection: () => void;
  onCreate: (kind: EntryKind, parentId: string | null, name: string) => string | null;
  onRename: (kind: EntryKind, id: string, name: string) => string | null;
  onDelete: (entries: EntryRef[]) => boolean;
  onMove: (entries: EntryRef[], parentId: string | null) => void;
  onDuplicate: (id: string) => void;
  onExport: (id: string) => void;
  onImportFiles: (files: File[], parentId: string | null) => void;
  onSave: (id: string) => void;
  onCloseDocument: () => void;
  notify: (text: string, type?: 'success' | 'error' | 'info') => void;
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
  node: ExplorerNode;
}

interface TooltipState {
  text: string;
  x: number;
  y: number;
}

const ROOT_DROP_ID = '__root__';

export function FileExplorer({
  docs,
  folders,
  activeId,
  collapsed,
  onToggleCollapse,
  onSelect,
  onClearSelection,
  onCreate,
  onRename,
  onDelete,
  onMove,
  onDuplicate,
  onExport,
  onImportFiles,
  onSave,
  onCloseDocument,
  notify
}: FileExplorerProps) {
  const {
    expanded,
    allCollapsed,
    toggleAll,
    toggleFolder,
    expandFolder,
    expandFolders,
    toggleSubtree,
    getSubtreeState
  } = useFolderExpansion(folders);
  const [selection, setSelection] = useState<Set<string>>(() =>
    activeId ? new Set([nodeKey('file', activeId)]) : new Set()
  );
  const [cursor, setCursor] = useState<EntryRef | null>(() =>
    activeId ? { kind: 'file', id: activeId } : null
  );
  const [anchorKey, setAnchorKey] = useState<string | null>(() =>
    activeId ? nodeKey('file', activeId) : null
  );
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [editorError, setEditorError] = useState('');
  const [dragNodes, setDragNodes] = useState<ExplorerNode[]>([]);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [deleting, setDeleting] = useState<EntryRef[] | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const treeRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const blurTimerRef = useRef<number | null>(null);
  const focusSearchOnOpenRef = useRef(false);

  const clearBlurTimer = () => {
    if (blurTimerRef.current === null) return;
    window.clearTimeout(blurTimerRef.current);
    blurTimerRef.current = null;
  };

  useEffect(() => {
    if (!searchOpen || collapsed || !focusSearchOnOpenRef.current) return;
    focusSearchOnOpenRef.current = false;
    searchRef.current?.focus();
    searchRef.current?.select();
  }, [searchOpen, collapsed]);

  useEffect(() => clearBlurTimer, []);

  const showTooltip = (event: ReactMouseEvent<HTMLElement>, text: string) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const estimatedWidth = Math.min(220, Math.max(60, text.length * 12 + 16));
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - estimatedWidth - 8));
    const below = rect.bottom + 34 <= window.innerHeight;
    setTooltip({
      text,
      x: left,
      y: below ? rect.bottom + 6 : Math.max(8, rect.top - 32)
    });
  };

  const hideTooltip = () => setTooltip(null);

  const searching = query.trim().length > 0;
  const visibleNodes = useMemo(
    () => searching ? buildFilteredNodes(docs, folders, query) : buildVisibleNodes(docs, folders, expanded),
    [docs, folders, expanded, query, searching]
  );
  const invalidDropFolderIds = useMemo(() => {
    if (!dragNodes.some((node) => node.kind === 'folder')) return null;
    const ids = new Set<string>();
    dragNodes.forEach((node) => {
      if (node.kind !== 'folder') return;
      getFolderTreeIds(folders, node.id).forEach((id) => ids.add(id));
    });
    return ids;
  }, [dragNodes, folders]);

  useEffect(() => {
    if (!activeId) {
      setCursor(null);
      setSelection(new Set());
      setAnchorKey(null);
      return;
    }
    const key = nodeKey('file', activeId);
    setCursor({ kind: 'file', id: activeId });
    setSelection(new Set([key]));
    setAnchorKey(key);

    const activeDoc = docs.find((doc) => doc.id === activeId);
    if (activeDoc) {
      const byId = new Map(folders.map((folder) => [folder.id, folder]));
      const ancestors: string[] = [];
      const visited = new Set<string>();
      let parentId = activeDoc.parentId;
      while (parentId && !visited.has(parentId)) {
        visited.add(parentId);
        ancestors.push(parentId);
        parentId = byId.get(parentId)?.parentId ?? null;
      }
      if (ancestors.length > 0) expandFolders(ancestors);
    }

    window.requestAnimationFrame(() => {
      const button = treeRef.current?.querySelector<HTMLButtonElement>(`[data-node-key="${key}"]`);
      button?.scrollIntoView({ block: 'nearest' });
    });
  }, [activeId]);

  useEffect(() => {
    const entryExists = (entry: EntryRef) =>
      entry.kind === 'file'
        ? docs.some((doc) => doc.id === entry.id)
        : folders.some((folder) => folder.id === entry.id);

    setSelection((current) => {
      if (current.size === 0) return current;
      const next = new Set<string>();
      current.forEach((key) => {
        if (entryExists(parseNodeKey(key))) next.add(key);
      });
      return next.size === current.size ? current : next;
    });
    if (cursor && !entryExists(cursor)) setCursor(null);
    if (anchorKey && !entryExists(parseNodeKey(anchorKey))) setAnchorKey(null);
  }, [docs, folders, cursor, anchorKey]);

  useEffect(() => {
    if (!contextMenu) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [contextMenu]);

  const getCreateParent = (): string | null => {
    if (cursor?.kind === 'folder' && folders.some((folder) => folder.id === cursor.id)) return cursor.id;
    if (cursor?.kind === 'file') return docs.find((doc) => doc.id === cursor.id)?.parentId ?? null;
    return docs.find((doc) => doc.id === activeId)?.parentId ?? null;
  };

  const beginCreate = (kind: EntryKind, parentId: string | null) => {
    if (kind === 'folder' && !canCreateFolderAt(folders, parentId)) {
      notify(`文件夹最多支持 ${MAX_FOLDER_DEPTH} 层嵌套`, 'error');
      setContextMenu(null);
      return;
    }
    if (parentId) expandFolder(parentId);
    setEditor({ mode: 'create', kind, parentId, name: getAvailableName(kind, parentId, docs, folders) });
    setEditorError('');
    setContextMenu(null);
  };

  const beginRename = (node: ExplorerNode) => {
    const key = nodeKey(node.kind, node.id);
    setSelection(new Set([key]));
    setAnchorKey(key);
    setCursor({ kind: node.kind, id: node.id });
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

  const focusNode = (node: ExplorerNode) => {
    const key = nodeKey(node.kind, node.id);
    window.requestAnimationFrame(() => {
      const button = treeRef.current?.querySelector<HTMLButtonElement>(`[data-node-key="${key}"]`);
      button?.focus();
      button?.scrollIntoView({ block: 'nearest' });
    });
  };

  const selectSingle = (node: ExplorerNode) => {
    const key = nodeKey(node.kind, node.id);
    setSelection(new Set([key]));
    setAnchorKey(key);
    setCursor({ kind: node.kind, id: node.id });
  };

  const activateNode = (node: ExplorerNode) => {
    selectSingle(node);
    if (node.kind === 'file') onSelect(node.id);
    else if (!searching) toggleFolder(node.id);
  };

  const handleNodeClick = (event: ReactMouseEvent<HTMLButtonElement>, node: ExplorerNode) => {
    const key = nodeKey(node.kind, node.id);

    if (event.shiftKey && anchorKey) {
      const anchorIndex = visibleNodes.findIndex((item) => nodeKey(item.kind, item.id) === anchorKey);
      const targetIndex = visibleNodes.findIndex((item) => nodeKey(item.kind, item.id) === key);
      if (anchorIndex >= 0 && targetIndex >= 0) {
        const start = Math.min(anchorIndex, targetIndex);
        const end = Math.max(anchorIndex, targetIndex);
        const next = new Set<string>();
        for (let index = start; index <= end; index += 1) {
          next.add(nodeKey(visibleNodes[index].kind, visibleNodes[index].id));
        }
        setSelection(next);
        setCursor({ kind: node.kind, id: node.id });
        return;
      }
    }

    if (event.ctrlKey || event.metaKey) {
      setSelection((current) => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
      setAnchorKey(key);
      setCursor({ kind: node.kind, id: node.id });
      return;
    }

    activateNode(node);
  };

  const changeQuery = (value: string) => {
    setQuery(value);
    if (value === query) return;
    setSelection(new Set());
    setCursor(null);
    setAnchorKey(null);
  };

  const openSearch = () => {
    clearBlurTimer();
    if (collapsed) onToggleCollapse();
    if (!searchOpen) {
      focusSearchOnOpenRef.current = true;
      setSearchOpen(true);
    } else {
      searchRef.current?.focus();
      searchRef.current?.select();
    }
  };

  const closeSearch = () => {
    clearBlurTimer();
    focusSearchOnOpenRef.current = false;
    if (query) changeQuery('');
    setSearchOpen(false);
  };

  const handleSearchBlur = (event: ReactFocusEvent<HTMLDivElement>) => {
    const nextTarget = event.relatedTarget as Node | null;
    if (nextTarget && searchBoxRef.current?.contains(nextTarget)) return;
    clearBlurTimer();
    // 略微延迟关闭，确保点击搜索结果时 click 先完成，再收起并恢复完整列表。
    blurTimerRef.current = window.setTimeout(() => {
      blurTimerRef.current = null;
      if (searchBoxRef.current?.contains(document.activeElement)) return;
      closeSearch();
    }, 100);
  };

  const canDropOn = (targetParentId: string | null): boolean => {
    if (dragNodes.length === 0) return false;
    if (targetParentId && invalidDropFolderIds?.has(targetParentId)) return false;
    return dragNodes.some((node) => node.parentId !== targetParentId);
  };

  const startDrag = (event: DragEvent<HTMLDivElement>, node: ExplorerNode) => {
    const key = nodeKey(node.kind, node.id);
    hideTooltip();
    if (!selection.has(key)) selectSingle(node);
    const candidates = selection.has(key) && selection.size > 1
      ? visibleNodes.filter((item) => selection.has(nodeKey(item.kind, item.id)))
      : [node];
    const nodes = normalizeDragNodes(candidates, folders);
    setDragNodes(nodes);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', nodes.map((item) => nodeKey(item.kind, item.id)).join('\n'));
  };

  const finishDrag = () => {
    setDragNodes([]);
    setDropTarget(null);
  };

  const autoScroll = (event: DragEvent<HTMLElement>) => {
    const container = treeRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const edge = 32;
    if (event.clientY < rect.top + edge) container.scrollTop -= 14;
    else if (event.clientY > rect.bottom - edge) container.scrollTop += 14;
  };

  const dragOverNode = (event: DragEvent<HTMLDivElement>, node: ExplorerNode) => {
    if (isExternalFileDrag(event)) {
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = 'copy';
      const targetParentId = node.kind === 'folder' ? node.id : node.parentId;
      setDropTarget(targetParentId ?? ROOT_DROP_ID);
      autoScroll(event);
      return;
    }

    event.stopPropagation();
    autoScroll(event);
    const targetParentId = node.kind === 'folder' ? node.id : node.parentId;
    if (!canDropOn(targetParentId)) {
      setDropTarget(null);
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDropTarget(node.kind === 'folder' ? node.id : (node.parentId ?? ROOT_DROP_ID));
  };

  const dropOnNode = (event: DragEvent<HTMLDivElement>, node: ExplorerNode) => {
    event.preventDefault();
    event.stopPropagation();
    const targetParentId = node.kind === 'folder' ? node.id : node.parentId;

    if (isExternalFileDrag(event)) {
      const files = Array.from(event.dataTransfer.files ?? []);
      if (files.length > 0) onImportFiles(files, targetParentId);
      finishDrag();
      return;
    }

    if (dragNodes.length > 0 && canDropOn(targetParentId)) {
      const entries = dragNodes
        .filter((item) => item.parentId !== targetParentId)
        .map((item) => ({ kind: item.kind, id: item.id }));
      if (entries.length > 0) onMove(entries, targetParentId);
      if (targetParentId) expandFolder(targetParentId);
    }
    finishDrag();
  };

  const openContextMenu = (event: ReactMouseEvent<HTMLElement>, node: ExplorerNode) => {
    if (event.target instanceof HTMLInputElement) return;
    event.preventDefault();
    event.stopPropagation();
    const key = nodeKey(node.kind, node.id);
    if (!selection.has(key)) selectSingle(node);
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip(null);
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

  const requestDelete = (entries: EntryRef[]) => {
    if (entries.length === 0) return;
    setDeleting(entries);
    setContextMenu(null);
  };

  const copyPath = async (node: ExplorerNode) => {
    const path = node.kind === 'file'
      ? (() => {
        const doc = docs.find((item) => item.id === node.id);
        return doc ? getDocPath(doc, folders) : node.name;
      })()
      : getFolderPath(node.id, folders);
    try {
      await navigator.clipboard.writeText(path);
      notify('已复制路径', 'success');
    } catch {
      notify('复制路径失败', 'error');
    }
  };

  const handleTreeKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.target instanceof HTMLInputElement) return;

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      openSearch();
      return;
    }

    if (visibleNodes.length === 0) return;
    const currentKey = cursor ? nodeKey(cursor.kind, cursor.id) : null;
    const currentIndex = currentKey
      ? visibleNodes.findIndex((node) => nodeKey(node.kind, node.id) === currentKey)
      : -1;

    const moveTo = (nextIndex: number, extendSelection = false) => {
      const node = visibleNodes[nextIndex];
      if (!node) return;
      const key = nodeKey(node.kind, node.id);
      if (extendSelection && anchorKey) {
        const anchorIndex = visibleNodes.findIndex((item) => nodeKey(item.kind, item.id) === anchorKey);
        if (anchorIndex >= 0) {
          const start = Math.min(anchorIndex, nextIndex);
          const end = Math.max(anchorIndex, nextIndex);
          const next = new Set<string>();
          for (let index = start; index <= end; index += 1) {
            next.add(nodeKey(visibleNodes[index].kind, visibleNodes[index].id));
          }
          setSelection(next);
          setCursor({ kind: node.kind, id: node.id });
          focusNode(node);
          return;
        }
      }
      selectSingle(node);
      focusNode(node);
    };

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        moveTo(currentIndex < 0 ? 0 : Math.min(visibleNodes.length - 1, currentIndex + 1), event.shiftKey);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveTo(currentIndex < 0 ? visibleNodes.length - 1 : Math.max(0, currentIndex - 1), event.shiftKey);
        break;
      case 'Home':
        event.preventDefault();
        moveTo(0, event.shiftKey);
        break;
      case 'End':
        event.preventDefault();
        moveTo(visibleNodes.length - 1, event.shiftKey);
        break;
      case 'ArrowRight': {
        if (currentIndex < 0) break;
        const node = visibleNodes[currentIndex];
        if (node.kind !== 'folder' || searching) break;
        event.preventDefault();
        if (!expanded.has(node.id)) toggleFolder(node.id);
        else if (visibleNodes[currentIndex + 1]?.parentId === node.id) moveTo(currentIndex + 1);
        break;
      }
      case 'ArrowLeft': {
        if (currentIndex < 0) break;
        const node = visibleNodes[currentIndex];
        if (node.kind === 'folder' && !searching && expanded.has(node.id)) {
          event.preventDefault();
          toggleFolder(node.id);
          break;
        }
        if (!node.parentId) break;
        const parent = visibleNodes.find((item) => item.kind === 'folder' && item.id === node.parentId);
        if (parent) {
          event.preventDefault();
          selectSingle(parent);
          focusNode(parent);
        }
        break;
      }
      case 'Enter': {
        if (currentIndex < 0) break;
        event.preventDefault();
        activateNode(visibleNodes[currentIndex]);
        break;
      }
      case 'F2': {
        if (currentIndex < 0 || selection.size > 1) break;
        event.preventDefault();
        beginRename(visibleNodes[currentIndex]);
        break;
      }
      case 'Delete': {
        if (selection.size > 0) {
          event.preventDefault();
          requestDelete([...selection].map(parseNodeKey));
        }
        break;
      }
    }
  };

  const handleTreeDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (isExternalFileDrag(event)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      setDropTarget(ROOT_DROP_ID);
      autoScroll(event);
      return;
    }
    if (!canDropOn(null)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDropTarget(ROOT_DROP_ID);
    autoScroll(event);
  };

  const handleTreeDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (isExternalFileDrag(event)) {
      const files = Array.from(event.dataTransfer.files ?? []);
      if (files.length > 0) onImportFiles(files, null);
      finishDrag();
      return;
    }
    if (dragNodes.length > 0 && canDropOn(null)) {
      const entries = dragNodes
        .filter((node) => node.parentId !== null)
        .map((node) => ({ kind: node.kind, id: node.id }));
      if (entries.length > 0) onMove(entries, null);
    }
    finishDrag();
  };

  const handleTreeDragLeave = (event: DragEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null;
    if (!next || !event.currentTarget.contains(next)) setDropTarget(null);
  };

  const menuNode = contextMenu?.node ?? null;
  const menuTargets: EntryRef[] = menuNode
    ? (selection.has(nodeKey(menuNode.kind, menuNode.id)) && selection.size > 0
      ? [...selection].map(parseNodeKey)
      : [{ kind: menuNode.kind, id: menuNode.id }])
    : [];
  const isBatchMenu = Boolean(menuNode) && menuTargets.length > 1;
  const createParent = getCreateParent();
  const folderCreateAllowed = canCreateFolderAt(folders, createParent);
  const menuFolderCreateAllowed = menuNode?.kind === 'folder' && canCreateFolderAt(folders, menuNode.id);
  const menuSubtreeState = menuNode?.kind === 'folder' ? getSubtreeState(menuNode.id) : null;
  const canMoveTargetsToRoot = menuTargets.some((target) => {
    if (target.kind === 'file') return Boolean(docs.find((doc) => doc.id === target.id)?.parentId);
    return Boolean(folders.find((folder) => folder.id === target.id)?.parentId);
  });

  const deletingSummary = useMemo(() => {
    if (!deleting) return null;
    const fileIds = new Set(deleting.filter((entry) => entry.kind === 'file').map((entry) => entry.id));
    const folderIds = new Set(deleting.filter((entry) => entry.kind === 'folder').map((entry) => entry.id));
    const removedFolderIds = new Set<string>();
    folderIds.forEach((id) => {
      if (!folders.some((folder) => folder.id === id)) return;
      getFolderTreeIds(folders, id).forEach((folderId) => removedFolderIds.add(folderId));
    });
    const removedDocIds = new Set<string>();
    docs.forEach((doc) => {
      if (fileIds.has(doc.id) || (doc.parentId && removedFolderIds.has(doc.parentId))) {
        removedDocIds.add(doc.id);
      }
    });
    const selectedFolderCount = [...folderIds].filter((id) => folders.some((folder) => folder.id === id)).length;
    const selectedFileCount = [...fileIds].filter((id) => docs.some((doc) => doc.id === id)).length;
    return {
      childFolderCount: Math.max(0, removedFolderIds.size - selectedFolderCount),
      childFileCount: Math.max(0, removedDocIds.size - selectedFileCount)
    };
  }, [deleting, docs, folders]);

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

  const deletingSingleName = deleting && deleting.length === 1
    ? (deleting[0].kind === 'file'
      ? docs.find((doc) => doc.id === deleting[0].id)?.name
      : folders.find((folder) => folder.id === deleting[0].id)?.name) ?? ''
    : '';
  const deletingParts: string[] = [];
  if (deletingSummary?.childFolderCount) deletingParts.push(`${deletingSummary.childFolderCount} 个文件夹`);
  if (deletingSummary?.childFileCount) deletingParts.push(`${deletingSummary.childFileCount} 个文件`);

  return (
    <section
      className={`file-explorer${collapsed ? ' is-collapsed' : ''}`}
      aria-label="文件管理器"
      onKeyDown={handleTreeKeyDown}
    >
      <div className="sidebar-head">
        <button
          type="button"
          className="sidebar-head-toggle"
          aria-expanded={!collapsed}
          onMouseEnter={(event) => showTooltip(event, collapsed ? '展开文件管理器' : '收起文件管理器')}
          onMouseLeave={hideTooltip}
          onClick={() => {
            if (!collapsed) closeSearch();
            onToggleCollapse();
          }}
        >
          <IconChevronRight />
          <span>文件管理器</span>
        </button>
        <div className="sidebar-head-actions">
          {collapsed ? null : (
            <>
              <button
                type="button"
                className="sidebar-icon-btn"
                aria-label="新建文件"
                onMouseEnter={(event) => showTooltip(event, '新建文件')}
                onMouseLeave={hideTooltip}
                onClick={() => beginCreate('file', getCreateParent())}
              >
                <IconFilePlus width={14} height={14} />
              </button>
              <button
                type="button"
                className={`sidebar-icon-btn${folderCreateAllowed ? '' : ' is-disabled'}`}
                aria-label="新建文件夹"
                aria-disabled={!folderCreateAllowed}
                onMouseEnter={(event) => showTooltip(
                  event,
                  folderCreateAllowed ? '新建文件夹' : `文件夹最多嵌套 ${MAX_FOLDER_DEPTH} 层`
                )}
                onMouseLeave={hideTooltip}
                onClick={() => {
                  if (folderCreateAllowed) beginCreate('folder', createParent);
                }}
              >
                <IconFolderPlus width={14} height={14} />
              </button>
              <button
                type="button"
                className="sidebar-icon-btn"
                aria-label={allCollapsed ? '全部展开' : '全部折叠'}
                onMouseEnter={(event) => showTooltip(event, allCollapsed ? '全部展开' : '全部折叠')}
                onMouseLeave={hideTooltip}
                onClick={() => {
                  hideTooltip();
                  toggleAll();
                }}
              >
                {allCollapsed
                  ? <IconExpand width={14} height={14} />
                  : <IconCollapse width={14} height={14} />}
              </button>
            </>
          )}
          <button
            type="button"
            className={`sidebar-icon-btn${searchOpen ? ' is-active' : ''}`}
            aria-label="搜索文件"
            aria-pressed={searchOpen}
            onMouseEnter={(event) => showTooltip(event, '搜索文件')}
            onMouseLeave={hideTooltip}
            onClick={() => {
              hideTooltip();
              if (searchOpen) closeSearch();
              else openSearch();
            }}
          >
            <IconSearch width={14} height={14} />
          </button>
        </div>
      </div>

      {!collapsed && searchOpen ? (
        <div className="file-search" ref={searchBoxRef} onBlur={handleSearchBlur}>
          <IconSearch width={13} height={13} />
          <input
            ref={searchRef}
            value={query}
            placeholder="搜索文件"
            aria-label="搜索文件"
            onChange={(event) => changeQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                if (query) changeQuery('');
                else closeSearch();
              } else if (event.key === 'ArrowDown' && visibleNodes.length > 0) {
                event.preventDefault();
                const first = visibleNodes[0];
                selectSingle(first);
                focusNode(first);
              } else if (event.key === 'Enter' && searching && visibleNodes.length > 0) {
                event.preventDefault();
                const first = visibleNodes[0];
                activateNode(first);
                focusNode(first);
              }
            }}
          />
          {query ? (
            <button
              type="button"
              className="file-search-clear"
              aria-label="清空搜索"
              onMouseEnter={(event) => showTooltip(event, '清空搜索')}
              onMouseLeave={hideTooltip}
              onClick={() => {
                changeQuery('');
                searchRef.current?.focus();
              }}
            >
              <IconClose width={12} height={12} />
            </button>
          ) : null}
        </div>
      ) : null}

      {collapsed ? null : (
        <>
          <div
            ref={treeRef}
            className={`file-tree-scroll${dropTarget === ROOT_DROP_ID ? ' is-drop-root' : ''}`}
            onClick={(event) => {
              if (!(event.target as HTMLElement).closest('.file-tree-row')) {
                setSelection(new Set());
                setCursor(null);
                setAnchorKey(null);
                hideTooltip();
                onClearSelection();
              }
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              hideTooltip();
            }}
            onScroll={hideTooltip}
            onDragOver={handleTreeDragOver}
            onDrop={handleTreeDrop}
            onDragLeave={handleTreeDragLeave}
          >
            <ul className="file-list" role="tree" aria-label="文件和文件夹" aria-multiselectable="true">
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
                const key = nodeKey(node.kind, node.id);
                const isRenaming = editor?.mode === 'rename' && editor.kind === node.kind && editor.id === node.id;
                const isExpanded = node.kind === 'folder' && (searching || expanded.has(node.id));
                const isSelected = selection.has(key);
                return (
                  <li
                    key={key}
                    className={`file-tree-entry${node.kind === 'file' && node.id === activeId ? ' is-active' : ''}${isSelected ? ' is-selected' : ''}`}
                    role="treeitem"
                    aria-level={node.depth + 1}
                    aria-selected={isSelected}
                    aria-expanded={node.kind === 'folder' ? isExpanded : undefined}
                  >
                    <div
                      className={`file-tree-row${dropTarget === node.id && node.kind === 'folder' ? ' is-drop-target' : ''}`}
                      style={{ paddingLeft: 6 + node.depth * 14 }}
                      draggable={!isRenaming}
                      onDragStart={(event) => startDrag(event, node)}
                      onDragEnd={finishDrag}
                      onDragOver={(event) => dragOverNode(event, node)}
                      onDrop={(event) => dropOnNode(event, node)}
                      onContextMenu={(event) => openContextMenu(event, node)}
                    >
                      {node.kind === 'folder' ? (
                        searching ? (
                          <span className="file-tree-toggle is-placeholder" />
                        ) : (
                          <button
                            type="button"
                            className="file-tree-toggle"
                            aria-label={isExpanded ? `折叠 ${node.name}` : `展开 ${node.name}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelection(new Set([key]));
                              setAnchorKey(key);
                              setCursor({ kind: 'folder', id: node.id });
                              toggleFolder(node.id);
                            }}
                          >
                            {isExpanded ? <IconChevronDown /> : <IconChevronRight />}
                          </button>
                        )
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
                            data-node-key={key}
                            onMouseEnter={(event) => showTooltip(event, node.name)}
                            onMouseLeave={hideTooltip}
                            onMouseDown={hideTooltip}
                            onClick={(event) => handleNodeClick(event, node)}
                            onDoubleClick={() => beginRename(node)}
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
                            aria-label={`${node.name} 更多操作`}
                            onMouseEnter={(event) => showTooltip(event, '更多操作')}
                            onMouseLeave={hideTooltip}
                            onMouseDown={hideTooltip}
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
            {visibleNodes.length === 0 && !editor ? (
              <p className="sidebar-empty">{searching ? '没有匹配的文件' : '暂无文件'}</p>
            ) : null}
            {dragNodes.length > 0 && canDropOn(null) ? <div className="file-tree-root-hint">移到根目录</div> : null}
            {dragNodes.length === 0 && dropTarget === ROOT_DROP_ID ? (
              <div className="file-tree-root-hint">松开以导入文件</div>
            ) : null}
          </div>
        </>
      )}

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
              left: Math.max(8, Math.min(contextMenu.x, window.innerWidth - 214)),
              top: Math.max(8, Math.min(contextMenu.y, window.innerHeight - 420))
            }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            {isBatchMenu ? (
              <>
                <div className="file-context-summary">已选择 {menuTargets.length} 项</div>
                {canMoveTargetsToRoot ? (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runMenuAction(() => onMove(menuTargets, null))}
                    >
                      <IconFolder />
                      <span className="file-context-label">移到根目录</span>
                    </button>
                    <div className="file-context-divider" />
                  </>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  className="is-danger"
                  onClick={() => runMenuAction(() => requestDelete(menuTargets))}
                >
                  <IconTrash />
                  <span className="file-context-label">删除选中项</span>
                  <span className="file-context-shortcut">Delete</span>
                </button>
              </>
            ) : menuNode ? (
              <>
                {menuNode.kind === 'folder' ? (
                  <>
                    <button type="button" role="menuitem" onClick={() => runMenuAction(() => beginCreate('file', menuNode.id))}>
                      <IconFilePlus />
                      <span className="file-context-label">新建文件</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={menuFolderCreateAllowed ? undefined : 'is-disabled'}
                      aria-disabled={!menuFolderCreateAllowed}
                      onClick={() => {
                        if (menuFolderCreateAllowed) runMenuAction(() => beginCreate('folder', menuNode.id));
                      }}
                    >
                      <IconFolderPlus />
                      <span className="file-context-label">新建文件夹</span>
                      {!menuFolderCreateAllowed ? <span className="file-context-shortcut">已达上限</span> : null}
                    </button>
                    <div className="file-context-divider" />
                    <button type="button" role="menuitem" onClick={() => runMenuAction(() => toggleSubtree(menuNode.id))}>
                      {menuSubtreeState === 'collapsed' ? <IconExpand /> : <IconCollapse />}
                      <span className="file-context-label">
                        {menuSubtreeState === 'collapsed' ? '全部展开' : '全部折叠'}
                      </span>
                    </button>
                  </>
                ) : null}

                {menuNode.kind === 'file' ? (
                  <>
                    <button type="button" role="menuitem" onClick={() => runMenuAction(() => onSelect(menuNode.id))}>
                      <IconFolderOpen />
                      <span className="file-context-label">打开</span>
                      <span className="file-context-shortcut">Enter</span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => runMenuAction(() => onSave(menuNode.id))}>
                      <IconSave />
                      <span className="file-context-label">保存</span>
                      {menuNode.id === activeId ? <span className="file-context-shortcut">Ctrl S</span> : null}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={menuNode.id === activeId ? undefined : 'is-disabled'}
                      aria-disabled={menuNode.id !== activeId}
                      onClick={() => {
                        if (menuNode.id === activeId) runMenuAction(onCloseDocument);
                      }}
                    >
                      <IconClose />
                      <span className="file-context-label">关闭</span>
                      {menuNode.id === activeId ? null : <span className="file-context-shortcut">未打开</span>}
                    </button>
                    <div className="file-context-divider" />
                  </>
                ) : null}

                <button type="button" role="menuitem" onClick={() => runMenuAction(() => beginRename(menuNode))}>
                  <IconPen />
                  <span className="file-context-label">重命名</span>
                  <span className="file-context-shortcut">F2</span>
                </button>

                {menuNode.kind === 'file' ? (
                  <>
                    <button type="button" role="menuitem" onClick={() => runMenuAction(() => onDuplicate(menuNode.id))}>
                      <IconCopy />
                      <span className="file-context-label">创建副本</span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => runMenuAction(() => onExport(menuNode.id))}>
                      <IconDownload />
                      <span className="file-context-label">导出为 Markdown</span>
                    </button>
                  </>
                ) : null}

                <button type="button" role="menuitem" onClick={() => runMenuAction(() => { void copyPath(menuNode); })}>
                  <IconLink />
                  <span className="file-context-label">复制路径</span>
                </button>

                {menuNode.parentId ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runMenuAction(() => onMove([{ kind: menuNode.kind, id: menuNode.id }], null))}
                  >
                    <IconFolder />
                    <span className="file-context-label">移到根目录</span>
                  </button>
                ) : null}

                <div className="file-context-divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="is-danger"
                  onClick={() => runMenuAction(() => requestDelete([{ kind: menuNode.kind, id: menuNode.id }]))}
                >
                  <IconTrash />
                  <span className="file-context-label">删除</span>
                  <span className="file-context-shortcut">Delete</span>
                </button>
              </>
            ) : null}
          </div>
        </div>,
        document.body
      ) : null}

      {tooltip && !contextMenu ? createPortal(
        <div
          className="file-tooltip"
          data-scheme={document.querySelector('.app')?.getAttribute('data-scheme') ?? 'light'}
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          {tooltip.text}
        </div>,
        document.body
      ) : null}

      {deleting ? (
        <Dialog
          title={deleting.length > 1
            ? `删除 ${deleting.length} 项`
            : `删除${deleting[0].kind === 'file' ? '文件' : '文件夹'}`}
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
                  if (onDelete(deleting)) setDeleting(null);
                }}
              >
                删除
              </button>
            </>
          }
        >
          <div className="file-delete-message">
            <p className="file-delete-target">
              {deleting.length > 1 ? `删除选中的 ${deleting.length} 项？` : `删除「${deletingSingleName}」？`}
            </p>
            {deletingParts.length > 0 ? (
              <p className="file-delete-summary">含 {deletingParts.join('、')}</p>
            ) : null}
            <span className="file-delete-warning">删除后不可恢复</span>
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

function nodeKey(kind: EntryKind, id: string): string {
  return `${kind}:${id}`;
}

function parseNodeKey(key: string): EntryRef {
  const index = key.indexOf(':');
  return { kind: key.slice(0, index) as EntryKind, id: key.slice(index + 1) };
}

function isExternalFileDrag(event: DragEvent<HTMLElement>): boolean {
  return Array.from(event.dataTransfer.types).includes('Files');
}

function getFolderPath(folderId: string, folders: LocalFolder[]): string {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const names: string[] = [];
  const visited = new Set<string>();
  let current = byId.get(folderId);

  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    names.unshift(current.name);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return names.join(' / ');
}

function normalizeDragNodes(nodes: ExplorerNode[], folders: LocalFolder[]): ExplorerNode[] {
  const folderIds = new Set(nodes.filter((node) => node.kind === 'folder').map((node) => node.id));
  if (folderIds.size === 0) return nodes;

  const parentById = new Map(folders.map((folder) => [folder.id, folder.parentId]));
  return nodes.filter((node) => {
    const visited = new Set<string>();
    let parentId = node.parentId;
    while (parentId && !visited.has(parentId)) {
      if (folderIds.has(parentId)) return false;
      visited.add(parentId);
      parentId = parentById.get(parentId) ?? null;
    }
    return true;
  });
}

function compareNames(left: { name: string }, right: { name: string }) {
  return left.name.localeCompare(right.name, 'zh-CN', { numeric: true, sensitivity: 'base' });
}

function groupChildren(docs: LocalDoc[], folders: LocalFolder[]) {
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

  folderChildren.forEach((children) => children.sort(compareNames));
  docChildren.forEach((children) => children.sort(compareNames));
  return { folderChildren, docChildren };
}

function buildVisibleNodes(docs: LocalDoc[], folders: LocalFolder[], expanded: Set<string>): ExplorerNode[] {
  const { folderChildren, docChildren } = groupChildren(docs, folders);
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

function buildFilteredNodes(docs: LocalDoc[], folders: LocalFolder[], rawQuery: string): ExplorerNode[] {
  const query = rawQuery.trim().toLocaleLowerCase();
  if (!query) return [];
  const { folderChildren, docChildren } = groupChildren(docs, folders);
  const matches = (name: string) => name.toLocaleLowerCase().includes(query);
  const visited = new Set<string>();

  const walk = (parentId: string | null, depth: number, force: boolean): { nodes: ExplorerNode[]; matched: boolean } => {
    const nodes: ExplorerNode[] = [];
    let matched = false;

    folderChildren.get(parentId)?.forEach((folder) => {
      if (visited.has(folder.id)) return;
      visited.add(folder.id);
      const selfMatched = matches(folder.name);
      const subtree = (force || selfMatched) ? walk(folder.id, depth + 1, true) : walk(folder.id, depth + 1, false);
      if (force || selfMatched || subtree.matched) {
        nodes.push({ kind: 'folder', id: folder.id, name: folder.name, parentId: folder.parentId, depth });
        nodes.push(...subtree.nodes);
        matched = true;
      }
    });

    docChildren.get(parentId)?.forEach((doc) => {
      const selfMatched = matches(doc.name);
      if (force || selfMatched) {
        nodes.push({ kind: 'file', id: doc.id, name: doc.name, parentId: doc.parentId, depth });
        if (selfMatched) matched = true;
      }
    });

    return { nodes, matched: force ? true : matched };
  };

  return walk(null, 0, false).nodes;
}


