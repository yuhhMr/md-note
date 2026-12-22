import { useEffect, useMemo, useState } from 'react';
import type { LocalFolder } from '../lib/localDocs';

export type ExpansionState = 'collapsed' | 'expanded' | 'partial';

const EXPANDED_STORAGE_KEY = 'mdnote:file-explorer.expanded';

export interface FolderExpansionManager {
  expanded: Set<string>;
  allState: ExpansionState;
  allCollapsed: boolean;
  allExpanded: boolean;
  toggleAll: () => void;
  expandAll: () => void;
  collapseAll: () => void;
  toggleFolder: (id: string) => void;
  expandFolder: (id: string) => void;
  expandFolders: (ids: string[]) => void;
  toggleSubtree: (id: string) => void;
  getSubtreeState: (id: string) => ExpansionState;
}

function buildFolderMaps(folders: LocalFolder[]) {
  const parentById = new Map<string, string | null>();
  const childrenById = new Map<string, string[]>();

  folders.forEach((folder) => {
    parentById.set(folder.id, folder.parentId);
    if (!folder.parentId) return;
    const children = childrenById.get(folder.parentId);
    if (children) children.push(folder.id);
    else childrenById.set(folder.parentId, [folder.id]);
  });

  return { parentById, childrenById };
}

function getAncestors(id: string, parentById: Map<string, string | null>): string[] {
  const ancestors: string[] = [];
  const visited = new Set<string>([id]);
  let parentId = parentById.get(id) ?? null;

  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    ancestors.push(parentId);
    parentId = parentById.get(parentId) ?? null;
  }

  return ancestors;
}

function collectSubtree(id: string, childrenById: Map<string, string[]>): Set<string> {
  const ids = new Set<string>();
  const stack = [id];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || ids.has(current)) continue;
    ids.add(current);
    childrenById.get(current)?.forEach((childId) => stack.push(childId));
  }

  return ids;
}

/*
 * 展开状态必须保持父子自洽：子文件夹处于展开集合时，其所有祖先也必须在集合中。
 * 折叠父级会同步移除整个子树，避免隐藏的子级残留导致「全部展开 / 全部折叠」判断失真。
 */
function normalizeExpanded(
  input: Set<string>,
  parentById: Map<string, string | null>
): Set<string> {
  const result = new Set<string>();

  input.forEach((id) => {
    if (!parentById.has(id)) return;
    const ancestors = getAncestors(id, parentById);
    const allAncestorsExpanded = ancestors.every((ancestorId) => input.has(ancestorId));
    if (allAncestorsExpanded) result.add(id);
  });

  return result;
}

function sameSet(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const value of a) {
    if (!b.has(value)) return false;
  }
  return true;
}

function readStoredExpanded(): Set<string> {
  try {
    const value = JSON.parse(localStorage.getItem(EXPANDED_STORAGE_KEY) ?? '[]') as unknown;
    return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function addWithAncestors(
  target: Set<string>,
  id: string,
  parentById: Map<string, string | null>
): void {
  if (!parentById.has(id)) return;
  target.add(id);
  getAncestors(id, parentById).forEach((ancestorId) => target.add(ancestorId));
}

export function useFolderExpansion(folders: LocalFolder[]): FolderExpansionManager {
  const { parentById, childrenById } = useMemo(() => buildFolderMaps(folders), [folders]);
  const [expanded, setExpanded] = useState<Set<string>>(() =>
    normalizeExpanded(readStoredExpanded(), buildFolderMaps(folders).parentById)
  );

  // 文件夹增删后清理失效 ID，并修复父子互斥状态。
  useEffect(() => {
    setExpanded((current) => {
      const normalized = normalizeExpanded(current, parentById);
      return sameSet(current, normalized) ? current : normalized;
    });
  }, [parentById]);

  useEffect(() => {
    try {
      localStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify([...expanded]));
    } catch {
      // 展开状态不可写时不影响文件管理。
    }
  }, [expanded]);

  const allState: ExpansionState = folders.length === 0 || expanded.size === 0
    ? 'collapsed'
    : folders.every((folder) => expanded.has(folder.id))
      ? 'expanded'
      : 'partial';

  const getSubtreeState = (id: string): ExpansionState => {
    const ids = [...collectSubtree(id, childrenById)];
    if (!ids.some((folderId) => expanded.has(folderId))) return 'collapsed';
    if (ids.every((folderId) => expanded.has(folderId))) return 'expanded';
    return 'partial';
  };

  const collapseAll = () => setExpanded(new Set());

  const expandAll = () => {
    const next = new Set<string>();
    folders.forEach((folder) => next.add(folder.id));
    setExpanded(normalizeExpanded(next, parentById));
  };

  const toggleAll = () => {
    if (allState === 'collapsed') expandAll();
    else collapseAll();
  };

  const expandFolders = (ids: string[]) => {
    if (ids.length === 0) return;
    setExpanded((current) => {
      const next = new Set(current);
      ids.forEach((id) => addWithAncestors(next, id, parentById));
      return normalizeExpanded(next, parentById);
    });
  };

  const expandFolder = (id: string) => {
    expandFolders([id]);
  };

  const toggleFolder = (id: string) => {
    setExpanded((current) => {
      const normalized = normalizeExpanded(current, parentById);
      const next = new Set(normalized);
      if (next.has(id)) {
        collectSubtree(id, childrenById).forEach((folderId) => next.delete(folderId));
      } else {
        addWithAncestors(next, id, parentById);
      }
      return normalizeExpanded(next, parentById);
    });
  };

  const toggleSubtree = (id: string) => {
    setExpanded((current) => {
      const normalized = normalizeExpanded(current, parentById);
      const subtreeIds = collectSubtree(id, childrenById);
      const hasExpanded = [...subtreeIds].some((folderId) => normalized.has(folderId));
      const next = new Set(normalized);

      if (hasExpanded) {
        subtreeIds.forEach((folderId) => next.delete(folderId));
      } else {
        subtreeIds.forEach((folderId) => addWithAncestors(next, folderId, parentById));
      }

      return normalizeExpanded(next, parentById);
    });
  };

  return {
    expanded,
    allState,
    allCollapsed: allState === 'collapsed',
    allExpanded: allState === 'expanded',
    toggleAll,
    expandAll,
    collapseAll,
    toggleFolder,
    expandFolder,
    expandFolders,
    toggleSubtree,
    getSubtreeState
  };
}
