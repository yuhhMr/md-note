import { useEffect, useRef, useState } from 'react';
import '@github/clipboard-copy-element/define';
import codeCopySvg from '@primer/octicons/build/svg/copy-16.svg?raw';
import codeCheckSvg from '@primer/octicons/build/svg/check-16.svg?raw';
import { readCodeText } from '../lib/previewClipboard';
import type { ThemeInfo } from '../../shared/types';
import {
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconDesktop,
  IconHtml,
  IconPhone,
  IconWechat
} from './icons';

export type CopyKind = 'html' | 'wechat';

interface PreviewPaneProps {
  html: string;
  theme: ThemeInfo | undefined;
  mode: 'phone' | 'desktop';
  loading: boolean;
  renderError: string;
  mermaidPending: number;
  mermaidErrors: string[];
  copying: CopyKind | null;
  onModeChange: (mode: 'phone' | 'desktop') => void;
  onCopy: (kind: CopyKind) => void;
}

/** 通用 HTML 同样可以直接贴进知乎，因此只保留这两档。 */
const COPY_MODES: Array<{ id: CopyKind; label: string; tip: string; icon: typeof IconHtml }> = [
  { id: 'html', label: '通用 HTML', tip: '复制通用 HTML：网页、知乎等任意富文本都能直接粘贴', icon: IconHtml },
  { id: 'wechat', label: '公众号排版', tip: '复制公众号排版：适配公众号编辑器的样式', icon: IconWechat }
];

export function PreviewPane({
  html,
  theme,
  mode,
  loading,
  renderError,
  mermaidPending,
  mermaidErrors,
  copying,
  onModeChange,
  onCopy
}: PreviewPaneProps) {
  const screenRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copyKind, setCopyKind] = useState<CopyKind>('html');

  useEffect(() => {
    if (!menuOpen) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  // 给预览里的每个代码块注入复制按钮（不会进入复制/发布的 HTML）。
  useEffect(() => {
    const screen = screenRef.current;
    if (!screen || !html) return;

    const cleanups: Array<() => void> = [];

    const timer = window.setTimeout(() => {
      screen.querySelectorAll('pre').forEach((pre) => {
        const block = pre.closest<HTMLElement>('.publish-code-block');
        const host = block ?? pre;
        if (host.querySelector(':scope > .copy-code-btn')) return;
        const code = pre.querySelector(':scope > code');
        if (!code) return;

        if (window.getComputedStyle(host).position === 'static') {
          host.style.position = 'relative';
        }

        const button = document.createElement('clipboard-copy');
        button.className = 'copy-code-btn';
        button.setAttribute('value', readCodeText(code as HTMLElement));
        button.setAttribute('aria-label', '复制代码');
        button.setAttribute('title', '复制代码');
        button.innerHTML = codeCopySvg;

        button.addEventListener('clipboard-copy', () => {
          button.classList.add('copy-code-btn-success');
          button.setAttribute('aria-label', '已复制');
          button.setAttribute('title', '已复制');
          button.innerHTML = codeCheckSvg;
          window.setTimeout(() => {
            button.classList.remove('copy-code-btn-success');
            button.setAttribute('aria-label', '复制代码');
            button.setAttribute('title', '复制代码');
            button.innerHTML = codeCopySvg;
          }, 1200);
        });

        // 挂到不参与横向滚动的外层，按钮才不会跟着代码左右滑动。
        host.appendChild(button);
        if (host !== pre) {
          button.style.top = `${pre.offsetTop + 8}px`;
          return;
        }

        // 没有外层容器时，代码块自己就是滚动容器，用滚动补偿把按钮钉在右侧。
        const pin = () => {
          button.style.transform = `translateX(${pre.scrollLeft}px)`;
        };
        pre.addEventListener('scroll', pin, { passive: true });
        cleanups.push(() => pre.removeEventListener('scroll', pin));
        pin();
      });
    }, 30);

    return () => {
      window.clearTimeout(timer);
      cleanups.forEach((dispose) => dispose());
    };
  }, [html]);

  const hasContent = html.replace(/<[^>]+>/g, '').trim().length > 0;
  const current = COPY_MODES.find((item) => item.id === copyKind) ?? COPY_MODES[0];

  return (
    <section className={`pane pane-preview${loading ? ' is-busy' : ''}`}>
      <header className="pane-head">
        <div className="pane-title">
          <span className="pane-dot accent" aria-hidden="true" />
          预览
          {theme ? <span className="theme-pill">{theme.name}</span> : null}
        </div>

        <div className="pane-tools">
          {mermaidPending > 0 ? (
            <span className="status-pill">
              <span className="spinner spinner-dark" />
              图表 {mermaidPending}
            </span>
          ) : null}

          {mermaidErrors.length > 0 ? (
            <span className="status-pill is-danger" title={mermaidErrors.join('\n')}>
              {mermaidErrors.length} 个图表失败
            </span>
          ) : null}

          <div className="device-tabs" role="group" aria-label="预览尺寸">
            <button type="button" aria-pressed={mode === 'phone'} onClick={() => onModeChange('phone')}>
              <IconPhone width={16} height={16} />
              <span>手机</span>
            </button>
            <button type="button" aria-pressed={mode === 'desktop'} onClick={() => onModeChange('desktop')}>
              <IconDesktop width={16} height={16} />
              <span>电脑</span>
            </button>
          </div>

          <div className="copy-btn" ref={menuRef}>
            <button
              type="button"
              className="copy-btn-main"
              disabled={copying !== null}
              title={current.tip}
              onClick={() => onCopy(copyKind)}
            >
              {copying ? <span className="spinner" /> : <IconCopy width={16} height={16} />}
              <span>复制</span>
            </button>
            <button
              type="button"
              className="copy-btn-select"
              aria-label={`复制格式：${current.label}`}
              aria-haspopup="listbox"
              aria-expanded={menuOpen}
              title={current.label}
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              <current.icon width={16} height={16} />
              <IconChevronDown width={12} height={12} />
            </button>

            {menuOpen ? (
              <div className="copy-menu" role="listbox" aria-label="复制格式">
                {COPY_MODES.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={item.id === copyKind}
                      className={item.id === copyKind ? 'is-active' : undefined}
                      onClick={() => {
                        setCopyKind(item.id);
                        setMenuOpen(false);
                      }}
                    >
                      <Icon width={15} height={15} />
                      <span className="copy-menu-label">{item.label}</span>
                      {item.id === copyKind ? <IconCheck width={13} height={13} /> : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div className="pane-body preview-body">
        <div className={`device device-${mode}`}>
          <div className="device-screen" ref={screenRef}>
            {renderError ? (
              <div className="preview-state is-error">
                <strong>渲染失败</strong>
                <p>{renderError}</p>
              </div>
            ) : !hasContent ? (
              <div className="preview-state">
                <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="8" y1="13" x2="16" y2="13" />
                  <line x1="8" y1="17" x2="13" y2="17" />
                </svg>
                <p>在左侧写点什么，排版会实时出现在这里。</p>
              </div>
            ) : (
              <div
                className={`preview-content${theme ? ` theme-${theme.id}` : ''}`}
                style={theme ? { background: theme.surface } : undefined}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
