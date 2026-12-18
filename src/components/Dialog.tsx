import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconClose } from './icons';

interface DialogProps {
  title: string;
  titleIcon?: ReactNode;
  description?: string;
  width?: number;
  /** 不渲染标题区，只在右上角保留关闭按钮，适合以内容为主视觉的弹窗。 */
  bare?: boolean;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function Dialog({ title, titleIcon, description, width = 460, bare = false, onClose, children, footer }: DialogProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // 挂到 body，避免顶栏 backdrop-filter 等属性影响 fixed 遮罩的定位。
  // 同时同步工作台的明暗主题，保证弹窗配色与应用一致。
  const scheme = document.querySelector('.app')?.getAttribute('data-scheme') ?? 'light';

  return createPortal(
    <div className="dialog-mask" data-scheme={scheme} role="presentation" onMouseDown={onClose}>
      <section
        className={`dialog${bare ? ' is-bare' : ''}`}
        style={{ width }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {bare ? (
          <button type="button" className="dialog-close-floating" onClick={onClose} aria-label="关闭">
            <IconClose width={16} height={16} />
          </button>
        ) : (
          <header className="dialog-header">
            <div>
              <h2>
                {titleIcon ? <span className="dialog-title-icon">{titleIcon}</span> : null}
                {title}
              </h2>
              {description ? <p>{description}</p> : null}
            </div>
            <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="关闭">
              <IconClose />
            </button>
          </header>
        )}

        <div className="dialog-body">{children}</div>

        {footer ? <footer className="dialog-footer">{footer}</footer> : null}
      </section>
    </div>,
    document.body
  );
}
