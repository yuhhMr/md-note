import { useEffect, useRef, useState } from 'react';
import { useNoticeStore } from '../stores/noticeStore';
import { IconBell } from './icons';

/** 顶栏消息通知：未读红点 + 下拉面板，数据来自开放平台「我的通知」。 */
export function NoticeMenu() {
  const enabled = useNoticeStore((state) => state.enabled);
  const unread = useNoticeStore((state) => state.unread);
  const items = useNoticeStore((state) => state.items);
  const loading = useNoticeStore((state) => state.loading);
  const refresh = useNoticeStore((state) => state.refresh);
  const loadList = useNoticeStore((state) => state.loadList);
  const markRead = useNoticeStore((state) => state.markRead);
  const markAllRead = useNoticeStore((state) => state.markAllRead);

  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // 未读数定时对账；关闭通知后不再请求。
  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => window.clearInterval(timer);
  }, [enabled, refresh]);

  useEffect(() => {
    if (!open) return;
    void loadList();
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open, loadList]);

  return (
    <div className="notice-menu" ref={rootRef}>
      <button
        type="button"
        className={`bar-icon-btn is-ghost${enabled ? '' : ' is-off'}`}
        title={enabled ? '消息通知' : '消息通知已在设置中关闭'}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <IconBell width={17} height={17} />
        {enabled && unread > 0 ? (
          <span className="notice-badge">{unread > 99 ? '99+' : unread}</span>
        ) : null}
      </button>

      {open ? (
        <div className="notice-panel" role="dialog" aria-label="消息通知">
          <header className="notice-panel-head">
            <strong>消息通知</strong>
            <button
              type="button"
              className="notice-read-all"
              disabled={unread === 0}
              onClick={() => void markAllRead()}
            >
              全部已读
            </button>
          </header>

          {!enabled ? (
            <p className="notice-empty">消息通知已在设置中关闭。</p>
          ) : loading && items.length === 0 ? (
            <p className="notice-empty">正在加载…</p>
          ) : items.length === 0 ? (
            <p className="notice-empty">暂无新消息。</p>
          ) : (
            <ul className="notice-list">
              {items.map((item) => (
                <li key={item.noticeId}>
                  <button
                    type="button"
                    className={`notice-item${item.read ? ' is-read' : ''}`}
                    title={item.content ?? item.title}
                    onClick={() => void markRead(item.noticeId)}
                  >
                    <span className="notice-dot" aria-hidden="true" />
                    <span className="notice-body">
                      <strong>{item.title}</strong>
                      <em>{formatTime(item.publishTime)}</em>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

function formatTime(value: string): string {
  return value ? value.slice(0, 16) : '';
}
