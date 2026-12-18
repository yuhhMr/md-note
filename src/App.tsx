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
import { Toaster, type ToastItem } from './components/Toaster';
import readme from '../README.md?raw';

const STORAGE_KEYS = {
  markdown: 'mdnote:markdown.v2',
  theme: 'mdnote:theme',
  mode: 'mdnote:mode',
  follow: 'mdnote:follow',
  view: 'mdnote:view'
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
  const [markdown, setMarkdown] = useState(readInitialMarkdown);
  const [themeId, setThemeId] = useState(() => readStorage(STORAGE_KEYS.theme) ?? 'default');
  const [mode, setMode] = useState<'phone' | 'desktop'>(() =>
    readStorage(STORAGE_KEYS.mode) === 'desktop' ? 'desktop' : 'phone'
  );
  const [filename, setFilename] = useState('');
  const [follow, setFollow] = useState(() => readStorage(STORAGE_KEYS.follow) !== '0');
  const [view, setView] = useState<ViewMode>(() => readViewMode(readStorage(STORAGE_KEYS.view)));

  const [themes, setThemes] = useState<ThemeInfo[]>([]);
  const user = useAuthStore((state) => state.user);
  const refreshAuth = useAuthStore((state) => state.refreshAuth);
  const logoutAction = useAuthStore((state) => state.logout);
  const draft = useAuthStore((state) => state.draft);
  const [dialog, setDialog] = useState<DialogKind>(null);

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

  // 本地草稿与偏好设置
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEYS.markdown, markdown);
        localStorage.setItem(STORAGE_KEYS.theme, themeId);
        localStorage.setItem(STORAGE_KEYS.mode, mode);
        localStorage.setItem(STORAGE_KEYS.follow, follow ? '1' : '0');
        localStorage.setItem(STORAGE_KEYS.view, view);
      } catch {
        // 隐私模式下 localStorage 可能不可用，忽略即可。
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [markdown, themeId, mode, follow, view]);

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
        onLogout={logout}
      />

      <DocBar
        filename={filename}
        words={stats.words}
        chars={stats.chars}
        view={view}
        onViewChange={setView}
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
