import { IconAlert, IconCheck, IconInfo } from './icons';

export interface ToastItem {
  id: number;
  text: string;
  type: 'success' | 'error' | 'info';
}

const TOAST_ICONS = {
  success: IconCheck,
  error: IconAlert,
  info: IconInfo,
};

export function Toaster({ items }: { items: ToastItem[] }) {
  return (
    <div className="toaster" role="status" aria-live="polite">
      {items.map((item) => {
        const Icon = TOAST_ICONS[item.type];
        return (
          <div key={item.id} className={`toast toast-${item.type}`}>
            <span className="toast-icon" aria-hidden="true">
              <Icon width={13} height={13} />
            </span>
            <span className="toast-text">{item.text}</span>
          </div>
        );
      })}
    </div>
  );
}
