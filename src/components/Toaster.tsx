export interface ToastItem {
  id: number;
  text: string;
  type: 'success' | 'error' | 'info';
}

export function Toaster({ items }: { items: ToastItem[] }) {
  return (
    <div className="toaster" role="status" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} className={`toast toast-${item.type}`}>
          {item.text}
        </div>
      ))}
    </div>
  );
}
