import { useEffect, useRef, useState } from 'react';
import type { ThemeInfo } from '../../shared/types';

interface ThemeSwitcherProps {
  themes: ThemeInfo[];
  value: string;
  follow: boolean;
  onChange: (id: string) => void;
  onToggleFollow: (follow: boolean) => void;
}

const GROUPS: Array<{ key: ThemeInfo['group']; label: string }> = [
  { key: 'basic', label: '经典主题' },
  { key: 'academic', label: '书卷主题' }
];

/** 主题选择器：分组卡片面板 + 「界面跟随主题」联动开关。 */
export function ThemeSwitcher({ themes, value, follow, onChange, onToggleFollow }: ThemeSwitcherProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = themes.find((theme) => theme.id === value) ?? themes[0];

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="theme-switcher" ref={rootRef}>
      <button
        type="button"
        className="theme-trigger"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="切换排版主题"
      >
        <span className="theme-swatch" style={{ background: current?.accent ?? '#1a1a1a' }} />
        <span className="theme-trigger-name">{current?.name ?? '主题'}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open ? (
        <div className="theme-menu" role="listbox" aria-label="排版主题">
          {GROUPS.map((group) => {
            const items = themes.filter((theme) => theme.group === group.key);
            if (items.length === 0) return null;
            return (
              <div className="theme-group" key={group.key}>
                <span className="theme-group-label">{group.label}</span>
                {items.map((theme) => (
                  <button
                    key={theme.id}
                    type="button"
                    role="option"
                    aria-selected={theme.id === value}
                    className={`theme-card${theme.id === value ? ' is-active' : ''}`}
                    onClick={() => {
                      onChange(theme.id);
                      setOpen(false);
                    }}
                  >
                    <span className="theme-card-preview" style={{ background: theme.surface }}>
                      <span className="theme-card-bar" style={{ background: theme.accent }} />
                      <span className="theme-card-line" />
                      <span className="theme-card-line short" />
                    </span>
                    <span className="theme-card-body">
                      <strong>{theme.name}</strong>
                      <em>{theme.description}</em>
                    </span>
                  </button>
                ))}
              </div>
            );
          })}

          <div className="theme-menu-foot">
            <span>界面跟随主题</span>
            <button
              type="button"
              className="switch"
              role="switch"
              aria-checked={follow}
              aria-label="界面跟随主题"
              onClick={() => onToggleFollow(!follow)}
            >
              <span className="switch-thumb" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
