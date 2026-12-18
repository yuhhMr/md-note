import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Navigate, Outlet, Route, Routes, useNavigate, useOutletContext } from 'react-router-dom';
import type { ThemeInfo, ViewMode } from '../shared/types';
import { workbenchApi } from './lib/workbenchApi';
import { copyRichHtml } from './lib/previewClipboard';
import { countStats } from './lib/markdownStatistics';
import { useDebouncedValue } from './hooks/useDebouncedValue';
import { useMermaid } from './hooks/useMermaid';
import { useAuthStore, type AccountUser } from './stores/authStore';
import { DocBar } from './components/DocBar';
import { EditorPane } from './components/EditorPane';
import { Header } from './components/Header';
import { LoginDialog } from './components/LoginDialog';
import { PreviewPane, type CopyKind } from './components/PreviewPane';
import { PublishDialog } from './components/PublishDialog';
import { ScrollRail } from './components/ScrollRail';
import { SettingsDialog } from './components/SettingsDialog';
import { Sidebar, type OutlineItem } from './components/Sidebar';
import { Toaster, type ToastItem } from './components/Toaster';
import { createDoc, loadDocs, saveDocs } from './lib/localDocs';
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
  const initialDoc = initialDocs.docs.find((doc) => doc.id === initialDocs.activeId) ?? initialDocs.docs[0];
  const [docs, setDocs] = useState(initialDocs.docs);
  const [activeId, setActiveId] = useState(initialDocs.activeId);
  const [sidebarOpen, setSidebarOpen] = useState(() => readStorage(STORAGE_KEYS.sidebar) !== '0');
  const [markdown, setMarkdown] = useState(initialDoc.content);
  const [themeId, setThemeId] = useState(() => readStorage(STORAGE_KEYS.theme) ?? 'default');
  const [mode, setMode] = useState<'phone' | 'desktop'>(() =>
    readStorage(STORAGE_KEYS.mode) === 'desktop' ? 'desktop' : 'phone'
  );
  const [filename, setFilename] = useState(initialDoc.name);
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

  // 当前文档内容随编辑写入多文档存储
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = docs.map((doc) =>
        doc.id === activeId ? { ...doc, name: filename, content: markdown, updatedAt: Date.now() } : doc
      );
      saveDocs({ docs: next, activeId });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [markdown, filename, activeId, docs]);

  // 预览渲染：mermaid 图片就绪后会重新触发
  useEffect(() => {
    if (!debouncedMarkdown.trim()) {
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
  }, [debouncedMarkdown, themeId, mermaid.images]);

  const importsFile = useCallback(
    async (file: File) => {
      if (!/\.(md|markdown|txt)$/i.test(file.name)) {
        notify('请选择 .md / .markdown 文件', 'error');
        return;
      }
      try {
        setMarkdown(await file.text());
        setFilename(file.name);
        notify(`已导入 ${file.name}`, 'success');
      } catch {
        notify('读取文件失败', 'error');
      }
    },
    [notify]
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

  const switchDoc = (id: string) => {
    if (id === activeId) return;
    const nextDocs = docs.map((doc) =>
      doc.id === activeId ? { ...doc, name: filename, content: markdown, updatedAt: Date.now() } : doc
    );
    const target = nextDocs.find((doc) => doc.id === id);
    if (!target) return;

    setDocs(nextDocs);
    setActiveId(id);
    setMarkdown(target.content);
    setFilename(target.name);
    saveDocs({ docs: nextDocs, activeId: id });
  };

  const createLocalDoc = () => {
    const doc = createDoc(`未命名 ${docs.length + 1}.md`, '');
    const nextDocs = [
      ...docs.map((item) =>
        item.id === activeId ? { ...item, name: filename, content: markdown, updatedAt: Date.now() } : item
      ),
      doc
    ];

    setDocs(nextDocs);
    setActiveId(doc.id);
    setMarkdown('');
    setFilename(doc.name);
    saveDocs({ docs: nextDocs, activeId: doc.id });
    notify('已新建文件', 'success');
  };

  const renameLocalDoc = (id: string, name: string) => {
    const nextDocs = docs.map((doc) => (doc.id === id ? { ...doc, name } : doc));
    setDocs(nextDocs);
    if (id === activeId) setFilename(name);
    saveDocs({ docs: nextDocs, activeId });
  };

  const deleteLocalDoc = (id: string) => {
    if (docs.length <= 1) {
      notify('至少保留一个文件', 'error');
      return;
    }

    const nextDocs = docs.filter((doc) => doc.id !== id);
    let nextActive = activeId;
    if (id === activeId) {
      nextActive = nextDocs[0].id;
      setMarkdown(nextDocs[0].content);
      setFilename(nextDocs[0].name);
    }

    setDocs(nextDocs);
    setActiveId(nextActive);
    saveDocs({ docs: nextDocs, activeId: nextActive });
    notify('文件已删除', 'success');
  };

  const jumpToHeading = (index: number) => {
    const screen = document.querySelector('.device-screen');
    const headings = screen?.querySelectorAll('h1,h2,h3,h4,h5,h6');
    headings?.[index]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
            activeId={activeId}
            outline={outline}
            onSelect={switchDoc}
            onCreate={createLocalDoc}
            onRename={renameLocalDoc}
            onDelete={deleteLocalDoc}
            onJump={jumpToHeading}
            onClose={() => setSidebarOpen(false)}
          />
        ) : null}

        <div className="app-main">
          <DocBar
            filename={filename}
            words={stats.words}
            chars={stats.chars}
            view={view}
            sidebarOpen={sidebarOpen}
            onViewChange={setView}
            onToggleSidebar={() => setSidebarOpen((current) => !current)}
            onImportFile={importsFile}
          />

          <main className={`studio view-${view}`}>
            {view !== 'preview' ? (
              <EditorPane value={markdown} onChange={setMarkdown} onImportFile={importsFile} />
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
