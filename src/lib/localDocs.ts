export type EntryKind = 'file' | 'folder';

/** 文件夹最大嵌套层数：根目录为第 0 层，一级文件夹为第 1 层。 */
export const MAX_FOLDER_DEPTH = 6;

export interface EntryRef {
  kind: EntryKind;
  id: string;
}

export interface LocalDoc {
  id: string;
  name: string;
  content: string;
  updatedAt: number;
  parentId: string | null;
}

export interface LocalFolder {
  id: string;
  name: string;
  parentId: string | null;
}

export interface DocsState {
  docs: LocalDoc[];
  folders: LocalFolder[];
  activeId: string | null;
}

interface StoredDoc extends Omit<LocalDoc, 'content'> {
  content?: string;
}

interface StoredDocsState extends Omit<DocsState, 'docs'> {
  docs: StoredDoc[];
}

const STORAGE_KEY = 'mdnote:docs.v2';
const LEGACY_STORAGE_KEY = 'mdnote:docs.v1';
const DOC_CONTENT_PREFIX = 'mdnote:docs.v2.content:';

/** 索引只保存结构，正文按文档独立存储，避免每次编辑都序列化全部文件。 */
export function loadDocs(seedContent: string): DocsState {
  const stored = readStoredDocs();
  if (stored) {
    const migrated = renameDefaultDoc(stored, seedContent);
    if (migrated !== stored) saveDocs(migrated);
    return migrated;
  }

  const legacy = readLegacyDocs();
  if (legacy) {
    const migrated = renameDefaultDoc(legacy, seedContent);
    saveDocs(migrated);
    migrated.docs.forEach(saveDoc);
    return migrated;
  }

  const doc = createDoc('README.md', seedContent);
  return { docs: [doc], folders: [], activeId: doc.id };
}

export function saveDocs(state: DocsState): boolean {
  const stored: StoredDocsState = {
    ...state,
    docs: state.docs.map(({ content: _content, ...doc }) => doc)
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    return true;
  } catch {
    // 隐私模式下写入失败，本次会话仍可继续编辑。
    return false;
  }
}

export function saveDoc(doc: LocalDoc): boolean {
  try {
    localStorage.setItem(DOC_CONTENT_PREFIX + doc.id, doc.content);
    return true;
  } catch {
    // 存储空间不足时保留内存中的内容，不打断编辑。
    return false;
  }
}

export function removeDoc(id: string): void {
  try {
    localStorage.removeItem(DOC_CONTENT_PREFIX + id);
  } catch {
    // 无法清理正文缓存不影响索引更新。
  }
}

export function createDoc(name = '未命名.md', content = '', parentId: string | null = null): LocalDoc {
  return {
    id: crypto.randomUUID(),
    name,
    content,
    updatedAt: Date.now(),
    parentId
  };
}

export function createFolder(name = '新建文件夹', parentId: string | null = null): LocalFolder {
  return {
    id: crypto.randomUUID(),
    name,
    parentId
  };
}

export function validateEntryName(name: string): string | null {
  const value = name.trim();
  if (!value) return '名称不能为空';
  if (value === '.' || value === '..') return '名称无效';
  if (value.length > 255) return '名称不能超过 255 个字符';
  if (/[\\/:*?"<>|\u0000-\u001f]/.test(value)) return '名称包含不支持的字符';
  return null;
}

export function hasEntryNameConflict(
  docs: LocalDoc[],
  folders: LocalFolder[],
  parentId: string | null,
  name: string,
  exclude?: { kind: EntryKind; id: string }
): boolean {
  const normalized = name.trim().toLocaleLowerCase();
  const matches = (entryParentId: string | null, entryName: string) =>
    entryParentId === parentId && entryName.trim().toLocaleLowerCase() === normalized;

  return docs.some((doc) =>
    exclude?.kind === 'file' && exclude.id === doc.id ? false : matches(doc.parentId, doc.name)
  ) || folders.some((folder) =>
    exclude?.kind === 'folder' && exclude.id === folder.id ? false : matches(folder.parentId, folder.name)
  );
}

export function getAvailableName(
  kind: EntryKind,
  parentId: string | null,
  docs: LocalDoc[],
  folders: LocalFolder[]
): string {
  const base = kind === 'file' ? '未命名' : '新建文件夹';
  const extension = kind === 'file' ? '.md' : '';
  const siblingNames = new Set(
    [...docs, ...folders]
      .filter((entry) => entry.parentId === parentId)
      .map((entry) => entry.name.trim().toLocaleLowerCase())
  );
  let index = 1;
  let name = `${base}${extension}`;

  while (siblingNames.has(name.toLocaleLowerCase())) {
    index += 1;
    name = `${base} ${index}${extension}`;
  }
  return name;
}

export function getCopyName(
  name: string,
  parentId: string | null,
  docs: LocalDoc[],
  folders: LocalFolder[]
): string {
  const trimmed = name.trim();
  const dot = trimmed.lastIndexOf('.');
  const base = dot > 0 ? trimmed.slice(0, dot) : trimmed;
  const extension = dot > 0 ? trimmed.slice(dot) : '';
  let index = 1;
  let candidate = `${base} 副本${extension}`;

  while (hasEntryNameConflict(docs, folders, parentId, candidate)) {
    index += 1;
    candidate = `${base} 副本 ${index}${extension}`;
  }
  return candidate;
}

export function isFolderInSubtree(folders: LocalFolder[], candidateId: string, ancestorId: string): boolean {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const visited = new Set<string>();
  let currentId: string | null = candidateId;

  while (currentId && !visited.has(currentId)) {
    if (currentId === ancestorId) return true;
    visited.add(currentId);
    currentId = byId.get(currentId)?.parentId ?? null;
  }
  return false;
}

/** 返回目标文件夹当前所在层级；null（根目录）返回 0。 */
export function getFolderDepth(folders: LocalFolder[], folderId: string | null): number {
  if (!folderId) return 0;
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const visited = new Set<string>();
  let cursor: string | null = folderId;
  let depth = 0;

  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const folder = byId.get(cursor);
    if (!folder) break;
    depth += 1;
    cursor = folder.parentId;
  }

  return depth;
}

export function canCreateFolderAt(folders: LocalFolder[], parentId: string | null): boolean {
  return getFolderDepth(folders, parentId) < MAX_FOLDER_DEPTH;
}

/** 文件夹子树高度（包含自身）：没有子文件夹时为 1。 */
export function getFolderSubtreeHeight(folders: LocalFolder[], rootId: string): number {
  const children = new Map<string, string[]>();
  folders.forEach((folder) => {
    if (!folder.parentId) return;
    const list = children.get(folder.parentId);
    if (list) list.push(folder.id);
    else children.set(folder.parentId, [folder.id]);
  });

  const visited = new Set<string>();
  let height = 0;
  const walk = (id: string, level: number) => {
    if (visited.has(id)) return;
    visited.add(id);
    height = Math.max(height, level);
    children.get(id)?.forEach((childId) => walk(childId, level + 1));
  };
  walk(rootId, 1);
  return height;
}

export function getFolderTreeIds(folders: LocalFolder[], rootId: string): Set<string> {
  const children = new Map<string | null, LocalFolder[]>();
  folders.forEach((folder) => {
    const siblings = children.get(folder.parentId) ?? [];
    siblings.push(folder);
    children.set(folder.parentId, siblings);
  });

  const ids = new Set<string>([rootId]);
  const queue = [rootId];
  for (let index = 0; index < queue.length; index += 1) {
    children.get(queue[index])?.forEach((folder) => {
      if (ids.has(folder.id)) return;
      ids.add(folder.id);
      queue.push(folder.id);
    });
  }
  return ids;
}

export function getDocPath(doc: LocalDoc, folders: LocalFolder[]): string {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const names = [doc.name];
  const visited = new Set<string>();
  let parentId = doc.parentId;

  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const folder = byId.get(parentId);
    if (!folder) break;
    names.unshift(folder.name);
    parentId = folder.parentId;
  }
  return names.join(' / ');
}

function renameDefaultDoc(state: DocsState, seedContent: string): DocsState {
  const doc = state.docs.find((item) => item.name === '未命名.md' && item.content === seedContent);
  if (!doc || hasEntryNameConflict(state.docs, state.folders, doc.parentId, 'README.md', { kind: 'file', id: doc.id })) {
    return state;
  }
  return {
    ...state,
    docs: state.docs.map((item) => (item.id === doc.id ? { ...item, name: 'README.md' } : item))
  };
}

function readStoredDocs(): DocsState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDocsState>;
    if (!Array.isArray(parsed.docs)) return null;
    const storedDocs = parsed.docs.filter(isStoredDoc);

    const folders = normalizeFolders(Array.isArray(parsed.folders) ? parsed.folders.filter(isFolder) : []);
    const folderIds = new Set(folders.map((folder) => folder.id));
    const docs = storedDocs.map((doc) => ({
      id: doc.id,
      name: doc.name,
      updatedAt: doc.updatedAt,
      parentId: doc.parentId && folderIds.has(doc.parentId) ? doc.parentId : null,
      content: localStorage.getItem(DOC_CONTENT_PREFIX + doc.id) ?? doc.content ?? ''
    }));
    const activeId = docs.some((doc) => doc.id === parsed.activeId) ? String(parsed.activeId) : docs[0]?.id ?? null;
    return { docs, folders, activeId };
  } catch {
    return null;
  }
}

function readLegacyDocs(): DocsState | null {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DocsState>;
    const docs = Array.isArray(parsed.docs)
      ? parsed.docs.filter(isLegacyDoc).map((doc) => ({ ...doc, parentId: null }))
      : [];
    if (docs.length === 0) return null;
    const activeId = docs.some((doc) => doc.id === parsed.activeId) ? String(parsed.activeId) : docs[0].id;
    return { docs, folders: [], activeId };
  } catch {
    return null;
  }
}

function normalizeFolders(folders: LocalFolder[]): LocalFolder[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  return folders.map((folder) => {
    let parentId = folder.parentId && byId.has(folder.parentId) ? folder.parentId : null;
    if (parentId) {
      const visited = new Set([folder.id]);
      let cursor: string | null = parentId;
      while (cursor) {
        if (visited.has(cursor)) {
          parentId = null;
          break;
        }
        visited.add(cursor);
        cursor = byId.get(cursor)?.parentId ?? null;
      }
    }
    return { ...folder, parentId };
  });
}

function isStoredDoc(value: unknown): value is StoredDoc {
  if (!value || typeof value !== 'object') return false;
  const doc = value as Partial<StoredDoc>;
  return typeof doc.id === 'string' && typeof doc.name === 'string' && typeof doc.updatedAt === 'number';
}

function isLegacyDoc(value: unknown): value is Omit<LocalDoc, 'parentId'> {
  if (!value || typeof value !== 'object') return false;
  const doc = value as Partial<LocalDoc>;
  return typeof doc.id === 'string' && typeof doc.name === 'string' && typeof doc.content === 'string';
}

function isFolder(value: unknown): value is LocalFolder {
  if (!value || typeof value !== 'object') return false;
  const folder = value as Partial<LocalFolder>;
  return typeof folder.id === 'string' && typeof folder.name === 'string' &&
    (typeof folder.parentId === 'string' || folder.parentId === null);
}
