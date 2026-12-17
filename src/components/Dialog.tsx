import { useEffect, type ReactNode } from 'react';
import { IconClose } from './icons';

interface DialogProps {
  title: string;
  description?: string;
  width?: number;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function Dialog({ title, description, width = 460, onClose, children, footer }: DialogProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="dialog-mask" role="presentation" onMouseDown={onClose}>
      <section
        className="dialog"
        style={{ width }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="dialog-header">
          <div>
            <h2>{title}</h2>
            {description ? <p>{description}</p> : null}
          </div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="关闭">
            <IconClose />
          </button>
        </header>

        <div className="dialog-body">{children}</div>

        {footer ? <footer className="dialog-footer">{footer}</footer> : null}
      </section>
    </div>
  );
}
