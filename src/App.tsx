import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Navigate, Outlet, Route, Routes, useNavigate, useOutletContext } from 'react-router-dom';
import type { ThemeInfo, ViewMode } from '../shared/types';
import { workbenchApi } from './lib/workbenchApi';
import { copyRichHtml } from './lib/previewClipboard';
import { countStats } from './lib/markdownStatistics';
import { useDebouncedValue } from './hooks/useDebouncedValue';
import { useMermaid } from './hooks/useMermaid';
import { useAuthStore, type AccountUser } from './stores/authStore';
import { DocBar } from './components/DocBar';
import { EditorPane, type EditorPaneHandle } from './components/EditorPane';
import { EmptyWorkspace } from './components/EmptyWorkspace';
import { Header } from './components/Header';
import { LoginDialog } from './components/LoginDialog';
import { PreviewPane, type CopyKind } from './components/PreviewPane';
import { PublishDialog } from './components/PublishDialog';
import { ScrollRail } from './components/ScrollRail';
import { SettingsDialog } from './components/SettingsDialog';
import { Sidebar, type OutlineItem } from './components/Sidebar';
import { Toaster, type ToastItem } from './components/Toaster';
import {
  MAX_FOLDER_DEPTH,
  canCreateFolderAt,
  createDoc,
  createFolder,
  getAvailableName,
  getCopyName,
  getDocPath,
  getFolderDepth,
  getFolderSubtreeHeight,
  getFolderTreeIds,
  hasEntryNameConflict,
  isFolderInSubtree,
  loadDocs,
  removeDoc,
  saveDoc,
  saveDocs,
  validateEntryName,
  type EntryKind,
  type EntryRef,
  type LocalDoc
} from './lib/localDocs';
import { useNoticeStore } from './stores/noticeStore';
import readme from '../README.md?raw';

const STORAGE_KEYS = {
  markdown: 'mdnote:markdown.v2',
  theme: 'mdnote:theme',
  mode: 'mdnote:mode',
  follow: 'mdnote:follow',
  view: 'mdnote:view',
  sidebar: 'mdnote:sidebar'
};

/** 旧版本草稿键，用于一次性迁移用户自己写过的内容。 */
const LEGACY_MARKDOWN_KEY = 'mdnote:markdown';

/** 默认示例文档直接复用 README，不在代码里重复维护一份 Markdown。 */
const DEFAULT_MARKDOWN = readme;

/** 旧版本内置的示例文档特征，用于区分「示例文案」和「用户自己的草稿」。 */
const LEGACY_SAMPLE_HEADING = '# 欢迎使用墨笺';
const LEGACY_SAMPLE_HINTS = ['拖入 .md 文件即可导入', '未登录也可以排版与复制'];

type DialogKind = 'publish' | null;

interface LoginOutletContext {
  onLoggedIn: (user: AccountUser) => void;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Workbench />}>
        <Route path="login" element={<LoginRoute />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function Workbench() {
  const navigate = useNavigate();
  const [initialDocs] = useState(() => loadDocs(readInitialMarkdown()));
  const initialDoc = initialDocs.docs.find((doc) => doc.id === initialDocs.activeId);
  const [docs, setDocs] = useState(initialDocs.docs);
  const [folders, setFolders] = useState(initialDocs.folders);
  const [activeId, setActiveId] = useState(initialDocs.activeId);
  const [sidebarOpen, setSidebarOpen] = useState(() => readStorage(STORAGE_KEYS.sidebar) !== '0');
  const [markdown, setMarkdown] = useState(initialDoc?.content ?? '');
  const [themeId, setThemeId] = useState(() => readStorage(STORAGE_KEYS.theme) ?? 'default');
  const [mode, setMode] = useState<'phone' | 'desktop'>(() =>
    readStorage(STORAGE_KEYS.mode) === 'desktop' ? 'desktop' : 'phone'
  );
  const [filename, setFilename] = useState(initialDoc?.name ?? '');
  const [follow, setFollow] = useState(() => readStorage(STORAGE_KEYS.follow) !== '0');
  const [view, setView] = useState<ViewMode>(() => readViewMode(readStorage(STORAGE_KEYS.view)));

  const [themes, setThemes] = useState<ThemeInfo[]>([]);
  const user = useAuthStore((state) => state.user);
  const refreshAuth = useAuthStore((state) => state.refreshAuth);
  const logoutAction = useAuthStore((state) => state.logout);
  const draft = useAuthStore((state) => state.draft);
  const refreshNotices = useNoticeStore((state) => state.refresh);
  const resetNotices = useNoticeStore((state) => state.reset);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [html, setHtml] = useState('');
  const [loading, setLoading] = useState(false);
  const [renderError, setRenderError] = useState('');
  const [copying, setCopying] = useState<CopyKind | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const editorRef = useRef<EditorPaneHandle>(null);
  const saveFailedRef = useRef(false);

  const debouncedMarkdown = useDebouncedValue(markdown, 300);
  const mermaid = useMermaid(markdown);
  const theme = useMemo(() => themes.find((item) => item.id === themeId), [themes, themeId]);
  const stats = useMemo(() => countStats(markdown), [markdown]);

  const notify = useCallback((text: string, type: ToastItem['type'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, text, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 2800);
  }, []);

  const saveCurrentDoc = useCallback((): boolean => {
    if (!activeId) return true;
    const current = docs.find((doc) => doc.id === activeId);
    if (!current) return false;
    if (current.name === filename && current.content === markdown) return true;

    const updated = { ...current, name: filename, content: markdown, updatedAt: Date.now() };
    const nextDocs = docs.map((doc) => (doc.id === activeId ? updated : doc));
    const saved = saveDoc(updated) && saveDocs({ docs: nextDocs, folders, activeId });
    if (!saved) return false;
    setDocs(nextDocs);
    return true;
  }, [activeId, docs, filename, folders, markdown]);

  const saveDocEntry = useCallback((id: string): boolean => {
    if (id === activeId) return saveCurrentDoc();
    const target = docs.find((doc) => doc.id === id);
    if (!target) return false;
    return saveDoc(target) && saveDocs({ docs, folders, activeId });
  }, [activeId, docs, folders, saveCurrentDoc]);

  const handleSaveEntry = useCallback((id: string) => {
    if (saveDocEntry(id)) {
      saveFailedRef.current = false;
      notify('已保存', 'success');
    } else {
      notify('保存失败，请检查浏览器存储空间', 'error');
    }
  }, [notify, saveDocEntry]);

  const handleSave = useCallback(() => {
    if (activeId) handleSaveEntry(activeId);
  }, [activeId, handleSaveEntry]);

  useEffect(() => {
    workbenchApi
      .themes()
      .then(setThemes)
      .catch(() => notify('主题列表加载失败', 'error'));
    void refreshAuth();
  }, [notify, refreshAuth]);

  // 登录后拉取未读消息，退出后清空本地通知状态。
  useEffect(() => {
    if (user) void refreshNotices();
    else resetNotices();
  }, [user, refreshNotices, resetNotices]);

  // 本地草稿与偏好设置
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEYS.markdown, markdown);
        localStorage.setItem(STORAGE_KEYS.theme, themeId);
        localStorage.setItem(STORAGE_KEYS.mode, mode);
        localStorage.setItem(STORAGE_KEYS.follow, follow ? '1' : '0');
        localStorage.setItem(STORAGE_KEYS.view, view);
        localStorage.setItem(STORAGE_KEYS.sidebar, sidebarOpen ? '1' : '0');
      } catch {
        // 隐私模式下 localStorage 可能不可用，忽略即可。
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [markdown, themeId, mode, follow, view, sidebarOpen]);

  // 自动保存当前正文和轻量索引，避免文档增多后重复序列化所有内容。
  useEffect(() => {
    if (!activeId) return;
    const current = docs.find((doc) => doc.id === activeId);
    if (!current || (current.name === filename && current.content === markdown)) return;

    const timer = window.setTimeout(() => {
      if (saveCurrentDoc()) {
        saveFailedRef.current = false;
        return;
      }
      if (!saveFailedRef.current) {
        saveFailedRef.current = true;
        notify('保存失败，请检查浏览器存储空间', 'error');
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [activeId, docs, filename, markdown, notify, saveCurrentDoc]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!activeId || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      handleSave();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeId, handleSave]);

  useEffect(() => {
    const flush = () => {
      saveCurrentDoc();
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [saveCurrentDoc]);

  // 预览渲染：mermaid 图片就绪后会重新触发
  useEffect(() => {
    if (!activeId || !debouncedMarkdown.trim()) {
      setHtml('');
      setRenderError('');
      return;
    }

    const controller = new AbortController();
    let alive = true;
    setLoading(true);

    workbenchApi
      .convert(
        {
          markdown: debouncedMarkdown,
          theme: themeId,
          platform: 'wechat',
          mermaid: mermaid.images,
          scrollWrappers: true
        },
        controller.signal
      )
      .then((result) => {
        if (!alive) return;
        setHtml(result.html);
        setRenderError('');
      })
      .catch((cause: unknown) => {
        if (!alive || (cause instanceof DOMException && cause.name === 'AbortError')) return;
        setRenderError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
      controller.abort();
    };
  }, [debouncedMarkdown, themeId, mermaid.images, activeId]);

  const importFiles = useCallback(
    async (files: File[], targetParentId?: string | null) => {
      if (targetParentId && !folders.some((folder) => folder.id === targetParentId)) {
        notify('目标文件夹不存在', 'error');
        return;
      }
      const parentId = targetParentId !== undefined
        ? targetParentId
        : docs.find((doc) => doc.id === activeId)?.parentId ?? null;
      let nextDocs = syncCurrentDoc(docs, activeId, filename, markdown);
      const current = nextDocs.find((doc) => doc.id === activeId);
      if (current) saveDoc(current);
      let lastDoc: LocalDoc | null = null;

      for (const file of files) {
        if (!/\.(md|markdown|txt)$/i.test(file.name)) {
          notify(`已跳过 ${file.name}，仅支持 .md / .markdown / .txt 文件`, 'error');
          continue;
        }
        if (hasEntryNameConflict(nextDocs, folders, parentId, file.name)) {
          notify(`当前目录已存在同名文件「${file.name}」`, 'error');
          continue;
        }
        try {
          const content = await file.text();
          const doc = createDoc(file.name, content, parentId);
          nextDocs = [...nextDocs, doc];
          saveDoc(doc);
          lastDoc = doc;
          notify(`已导入 ${file.name}`, 'success');
        } catch {
          notify(`读取 ${file.name} 失败`, 'error');
        }
      }

      if (!lastDoc) return;
      setDocs(nextDocs);
      setActiveId(lastDoc.id);
      setMarkdown(lastDoc.content);
      setFilename(lastDoc.name);
      saveDocs({ docs: nextDocs, folders, activeId: lastDoc.id });
    },
    [notify, docs, folders, activeId, filename, markdown]
  );

  const importsFile = useCallback(
    (file: File) => {
      void importFiles([file]);
    },
    [importFiles]
  );

  const handleCopy = useCallback(
    async (kind: CopyKind) => {
      setCopying(kind);
      try {
        const result = await workbenchApi.convert({
          markdown,
          theme: themeId,
          platform: 'wechat',
          mermaid: mermaid.images,
          // 通用 HTML 去掉横向滚动容器，粘贴到任何富文本编辑器里都能正常显示。
          scrollWrappers: kind === 'wechat'
        });

        await copyRichHtml(result.html);
        notify(kind === 'wechat' ? '公众号排版已复制' : '通用 HTML 已复制', 'success');
      } catch (cause) {
        notify(cause instanceof Error ? cause.message : String(cause), 'error');
      } finally {
        setCopying(null);
      }
    },
    [markdown, themeId, mermaid.images, notify]
  );

  const defaultTitle = useMemo(() => extractTitle(markdown), [markdown]);

  const outline = useMemo<OutlineItem[]>(() => parseOutline(markdown), [markdown]);
  const activeDoc = useMemo(() => docs.find((item) => item.id === activeId), [docs, activeId]);
  const activeFilePath = useMemo(
    () => (activeDoc ? getDocPath({ ...activeDoc, name: filename }, folders) : filename),
    [activeDoc, folders, filename]
  );
  const hasActiveDoc = Boolean(activeDoc);

  const switchDoc = (id: string) => {
    if (id === activeId) return;
    const nextDocs = syncCurrentDoc(docs, activeId, filename, markdown);
    const target = nextDocs.find((doc) => doc.id === id);
    if (!target) return;

    const current = nextDocs.find((doc) => doc.id === activeId);
    if (current) saveDoc(current);
    setDocs(nextDocs);
    setActiveId(id);
    setMarkdown(target.content);
    setFilename(target.name);
    saveDocs({ docs: nextDocs, folders, activeId: id });
  };

  const clearActiveDoc = () => {
    if (!activeId) return;
    const nextDocs = syncCurrentDoc(docs, activeId, filename, markdown);
    const current = nextDocs.find((doc) => doc.id === activeId);
    if (current) saveDoc(current);
    setDocs(nextDocs);
    setActiveId(null);
    setMarkdown('');
    setFilename('');
    setHtml('');
    setLoading(false);
    setRenderError('');
    saveDocs({ docs: nextDocs, folders, activeId: null });
  };

  const createEntry = (kind: EntryKind, parentId: string | null, rawName: string): string | null => {
    const name = rawName.trim();
    const nameError = validateEntryName(name);
    if (nameError) return nameError;
    if (parentId && !folders.some((folder) => folder.id === parentId)) return '目标文件夹不存在';
    if (kind === 'folder' && !canCreateFolderAt(folders, parentId)) {
      return `文件夹最多支持 ${MAX_FOLDER_DEPTH} 层嵌套`;
    }
    if (hasEntryNameConflict(docs, folders, parentId, name)) return '同一目录已存在同名文件或文件夹';

    const syncedDocs = syncCurrentDoc(docs, activeId, filename, markdown);
    const current = syncedDocs.find((doc) => doc.id === activeId);
    if (current) saveDoc(current);

    if (kind === 'folder') {
      const folder = createFolder(name, parentId);
      const nextFolders = [...folders, folder];
      setDocs(syncedDocs);
      setFolders(nextFolders);
      saveDocs({ docs: syncedDocs, folders: nextFolders, activeId });
      notify('已新建文件夹', 'success');
      return null;
    }

    const doc = createDoc(name, '', parentId);
    const nextDocs = [...syncedDocs, doc];
    setDocs(nextDocs);
    setActiveId(doc.id);
    setMarkdown('');
    setFilename(doc.name);
    saveDoc(doc);
    saveDocs({ docs: nextDocs, folders, activeId: doc.id });
    notify('已新建文件', 'success');
    return null;
  };

  const createRootDoc = () => {
    const error = createEntry('file', null, getAvailableName('file', null, docs, folders));
    if (error) notify(error, 'error');
  };

  const renameEntry = (kind: EntryKind, id: string, rawName: string): string | null => {
    const name = rawName.trim();
    const nameError = validateEntryName(name);
    if (nameError) return nameError;

    const entry = kind === 'file'
      ? docs.find((doc) => doc.id === id)
      : folders.find((folder) => folder.id === id);
    if (!entry) return '文件或文件夹不存在';
    if (hasEntryNameConflict(docs, folders, entry.parentId, name, { kind, id })) {
      return '同一目录已存在同名文件或文件夹';
    }
    if (entry.name === name) return null;

    if (kind === 'file') {
      const nextDocs = docs.map((doc) => (doc.id === id ? { ...doc, name, updatedAt: Date.now() } : doc));
      setDocs(nextDocs);
      if (id === activeId) setFilename(name);
      saveDocs({ docs: nextDocs, folders, activeId });
    } else {
      const nextFolders = folders.map((folder) => (folder.id === id ? { ...folder, name } : folder));
      setFolders(nextFolders);
      saveDocs({ docs, folders: nextFolders, activeId });
    }
    return null;
  };

  const deleteEntries = (entries: EntryRef[]): boolean => {
    const requestedFileIds = new Set(entries.filter((entry) => entry.kind === 'file').map((entry) => entry.id));
    const requestedFolderIds = new Set(entries.filter((entry) => entry.kind === 'folder').map((entry) => entry.id));
    const removedFolderIds = new Set<string>();
    requestedFolderIds.forEach((id) => {
      if (!folders.some((folder) => folder.id === id)) return;
      getFolderTreeIds(folders, id).forEach((folderId) => removedFolderIds.add(folderId));
    });
    const removedDocIds = new Set<string>();
    docs.forEach((doc) => {
      if (requestedFileIds.has(doc.id) || (doc.parentId && removedFolderIds.has(doc.parentId))) {
        removedDocIds.add(doc.id);
      }
    });
    if (removedDocIds.size === 0 && removedFolderIds.size === 0) return false;

    const syncedDocs = syncCurrentDoc(docs, activeId, filename, markdown);
    const current = syncedDocs.find((doc) => doc.id === activeId);
    if (current && activeId && !removedDocIds.has(activeId)) saveDoc(current);

    const nextDocs = syncedDocs.filter((doc) => !removedDocIds.has(doc.id));
    const nextFolders = folders.filter((folder) => !removedFolderIds.has(folder.id));
    let nextActive: string | null = activeId;
    if (activeId && removedDocIds.has(activeId)) {
      const nextDoc = nextDocs[0];
      nextActive = nextDoc?.id ?? null;
      setMarkdown(nextDoc?.content ?? '');
      setFilename(nextDoc?.name ?? '');
    }

    setDocs(nextDocs);
    setFolders(nextFolders);
    setActiveId(nextActive);
    saveDocs({ docs: nextDocs, folders: nextFolders, activeId: nextActive });
    removedDocIds.forEach(removeDoc);
    if (entries.length > 1) {
      notify(`已删除 ${entries.length} 项`, 'success');
    } else {
      notify(entries[0]?.kind === 'folder' ? '文件夹已删除' : '文件已删除', 'success');
    }
    return true;
  };

  const moveEntries = (entries: EntryRef[], parentId: string | null) => {
    if (parentId && !folders.some((folder) => folder.id === parentId)) {
      notify('目标文件夹不存在', 'error');
      return;
    }

    const uniqueEntries = new Map<string, EntryRef>();
    entries.forEach((entry) => uniqueEntries.set(`${entry.kind}:${entry.id}`, entry));
    const candidates = [...uniqueEntries.values()].filter((entry) => {
      const parent = entry.kind === 'file'
        ? docs.find((doc) => doc.id === entry.id)?.parentId
        : folders.find((folder) => folder.id === entry.id)?.parentId;
      return parent !== undefined && parent !== parentId;
    });
    if (candidates.length === 0) return;

    const folderEntryIds = new Set(candidates.filter((entry) => entry.kind === 'folder').map((entry) => entry.id));
    const folderParents = new Map(folders.map((folder) => [folder.id, folder.parentId]));
    const moved = candidates.filter((entry) => {
      let cursorParentId = entry.kind === 'file'
        ? docs.find((doc) => doc.id === entry.id)?.parentId ?? null
        : folderParents.get(entry.id) ?? null;
      const visited = new Set<string>();
      while (cursorParentId && !visited.has(cursorParentId)) {
        if (folderEntryIds.has(cursorParentId)) return false;
        visited.add(cursorParentId);
        cursorParentId = folderParents.get(cursorParentId) ?? null;
      }
      return true;
    });
    if (moved.length === 0) return;

    const targetDepth = getFolderDepth(folders, parentId);
    for (const entry of moved) {
      if (entry.kind !== 'folder') continue;
      if (parentId && isFolderInSubtree(folders, parentId, entry.id)) {
        notify('不能移动到自身或其子文件夹', 'error');
        return;
      }
      if (targetDepth + getFolderSubtreeHeight(folders, entry.id) > MAX_FOLDER_DEPTH) {
        notify(`文件夹最多支持 ${MAX_FOLDER_DEPTH} 层嵌套`, 'error');
        return;
      }
    }

    const movingNames = new Set<string>();
    for (const entry of moved) {
      const name = entry.kind === 'file'
        ? docs.find((doc) => doc.id === entry.id)?.name
        : folders.find((folder) => folder.id === entry.id)?.name;
      if (!name) continue;
      const normalized = name.trim().toLocaleLowerCase();
      if (movingNames.has(normalized) ||
        hasEntryNameConflict(docs, folders, parentId, name, { kind: entry.kind, id: entry.id })) {
        notify('目标目录已存在同名文件或文件夹', 'error');
        return;
      }
      movingNames.add(normalized);
    }

    const movedFileIds = new Set(moved.filter((entry) => entry.kind === 'file').map((entry) => entry.id));
    const movedFolderIds = new Set(moved.filter((entry) => entry.kind === 'folder').map((entry) => entry.id));
    const nextDocs = movedFileIds.size > 0
      ? docs.map((doc) => (movedFileIds.has(doc.id) ? { ...doc, parentId } : doc))
      : docs;
    const nextFolders = movedFolderIds.size > 0
      ? folders.map((folder) => (movedFolderIds.has(folder.id) ? { ...folder, parentId } : folder))
      : folders;

    setDocs(nextDocs);
    setFolders(nextFolders);
    saveDocs({ docs: nextDocs, folders: nextFolders, activeId });
    notify(moved.length > 1 ? `已移动 ${moved.length} 项` : '已移动', 'success');
  };

  const duplicateDoc = (id: string) => {
    const syncedDocs = syncCurrentDoc(docs, activeId, filename, markdown);
    const source = syncedDocs.find((doc) => doc.id === id);
    if (!source) return;
    const name = getCopyName(source.name, source.parentId, syncedDocs, folders);
    const copy = createDoc(name, source.content, source.parentId);
    const nextDocs = [...syncedDocs, copy];
    const current = syncedDocs.find((doc) => doc.id === activeId);
    if (current) saveDoc(current);
    setDocs(nextDocs);
    setActiveId(copy.id);
    setMarkdown(copy.content);
    setFilename(copy.name);
    saveDoc(copy);
    saveDocs({ docs: nextDocs, folders, activeId: copy.id });
    notify('已创建副本', 'success');
  };

  const exportDoc = (id: string) => {
    const syncedDocs = syncCurrentDoc(docs, activeId, filename, markdown);
    const doc = syncedDocs.find((item) => item.id === id);
    if (!doc) return;
    const blob = new Blob([doc.content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = /\.(md|markdown|txt)$/i.test(doc.name) ? doc.name : `${doc.name}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    notify(`已导出 ${doc.name}`, 'success');
  };

  const jumpToHeading = (index: number) => {
    const screen = document.querySelector('.device-screen');
    const headings = screen?.querySelectorAll('h1,h2,h3,h4,h5,h6');
    headings?.[index]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    editorRef.current?.scrollToHeading(index);
  };

  const logout = async () => {
    try {
      await logoutAction();
      notify('已退出登录', 'success');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : String(cause), 'error');
    }
  };

  const handleLoggedIn = useCallback((loggedInUser: AccountUser) => {
    notify(`欢迎，${loggedInUser.nickname}`, 'success');
  }, [notify]);

  // 界面跟随主题：文章主题的主色与明暗同步到工作台；关闭后回到默认纸感界面。
  const scheme = follow && theme?.scheme === 'dark' ? 'dark' : 'paper';
  const appStyle = follow && theme?.accent
    ? ({ '--accent': theme.accent } as CSSProperties)
    : undefined;

  return (
    <div className="app" data-scheme={scheme} style={appStyle}>
      <Header
        themes={themes}
        themeId={themeId}
        follow={follow}
        user={user}
        notify={notify}
        onThemeChange={setThemeId}
        onToggleFollow={setFollow}
        onOpenLogin={() => {
          void navigate('/login');
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onLogout={logout}
      />

      <div className="app-body">
        {sidebarOpen ? (
          <Sidebar
            docs={docs}
            folders={folders}
            activeId={activeId}
            outline={outline}
            onSelect={switchDoc}
            onClearSelection={clearActiveDoc}
            onCreate={createEntry}
            onRename={renameEntry}
            onDelete={deleteEntries}
            onMove={moveEntries}
            onDuplicate={duplicateDoc}
            onExport={exportDoc}
            onImportFiles={(files, parentId) => {
              void importFiles(files, parentId);
            }}
            onSave={handleSaveEntry}
            onCloseDocument={clearActiveDoc}
            notify={notify}
            onJump={jumpToHeading}
          />
        ) : null}

        <div className="app-main">
          <DocBar
            filename={filename}
            filePath={activeFilePath}
            words={stats.words}
            chars={stats.chars}
            view={view}
            sidebarOpen={sidebarOpen}
            onViewChange={setView}
            onToggleSidebar={() => setSidebarOpen((current) => !current)}
            onImportFile={importsFile}
          />

          <main className={`studio view-${view}${hasActiveDoc ? '' : ' is-empty'}`}>
            {hasActiveDoc ? (
              <>
                {view !== 'preview' ? (
                  <EditorPane ref={editorRef} value={markdown} onChange={setMarkdown} onImportFile={importsFile} />
                ) : null}

                {view !== 'focus' ? (
                  <PreviewPane
                    html={html}
                    theme={theme}
                    mode={mode}
                    loading={loading}
                    renderError={renderError}
                    mermaidPending={mermaid.pending}
                    mermaidErrors={Object.values(mermaid.errors)}
                    copying={copying}
                    onModeChange={setMode}
                    onCopy={handleCopy}
                  />
                ) : null}
                <ScrollRail mode={view} device={mode} />
              </>
            ) : (
              <EmptyWorkspace onCreate={createRootDoc} onImportFile={importsFile} notify={notify} />
            )}
          </main>
        </div>
      </div>

      <Toaster items={toasts} />

      <Outlet context={{ onLoggedIn: handleLoggedIn }} />

      {dialog === 'publish' ? (
        <PublishDialog
          markdown={markdown}
          themeId={themeId}
          mermaid={mermaid.images}
          defaultTitle={defaultTitle}
          draft={draft}
          notify={notify}
          onClose={() => setDialog(null)}
        />
      ) : null}

      {settingsOpen ? (
        <SettingsDialog
          view={view}
          mode={mode}
          onViewChange={setView}
          onModeChange={setMode}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
    </div>
  );
}

function LoginRoute() {
  const navigate = useNavigate();
  const { onLoggedIn } = useOutletContext<LoginOutletContext>();

  const close = useCallback(() => {
    void navigate('/', { replace: true });
  }, [navigate]);

  return <LoginDialog onClose={close} onLoggedIn={onLoggedIn} />;
}

function syncCurrentDoc(docs: LocalDoc[], activeId: string | null, filename: string, markdown: string): LocalDoc[] {
  return docs.map((doc) => {
    if (doc.id !== activeId || (doc.name === filename && doc.content === markdown)) return doc;
    return { ...doc, name: filename, content: markdown, updatedAt: Date.now() };
  });
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 解析 Markdown 标题（跳过代码块），用于侧边栏大纲。 */
function parseOutline(markdown: string): OutlineItem[] {
  const items: OutlineItem[] = [];
  let inCode = false;

  for (const line of markdown.split('\n')) {
    if (/^\s*```/.test(line)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;

    const match = /^(#{1,6})\s+(.+)$/.exec(line);
    if (!match) continue;

    items.push({
      level: match[1].length,
      text: match[2].replace(/[*_`~]/g, '').trim(),
      index: items.length
    });
  }

  return items;
}

/**
 * 本地草稿优先；旧键里的内容若是用户自己写的就迁移过来，
 * 若只是旧版示例文案则直接换成 README。
 */
function readInitialMarkdown(): string {
  const current = readStorage(STORAGE_KEYS.markdown);
  if (current && current.trim()) return current;

  const legacy = readStorage(LEGACY_MARKDOWN_KEY);
  if (legacy && legacy.trim() && !isLegacySample(legacy)) {
    return legacy;
  }

  return DEFAULT_MARKDOWN;
}

function isLegacySample(markdown: string): boolean {
  const text = markdown.trimStart();
  return text.startsWith(LEGACY_SAMPLE_HEADING) || LEGACY_SAMPLE_HINTS.some((hint) => text.includes(hint));
}

function readViewMode(value: string | null): ViewMode {
  return value === 'focus' || value === 'preview' ? value : 'split';
}

function extractTitle(markdown: string): string {
  const heading = /^#\s+(.+)$/m.exec(markdown);
  if (heading) return heading[1].trim();
  const title = /^---[\s\S]*?^title:\s*(.+)$/m.exec(markdown);
  if (title) return title[1].trim();
  return '未命名文档';
}
