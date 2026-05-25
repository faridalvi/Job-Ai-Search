import { useToast } from '@/hooks/useToast';

/** Renders the stack of active toasts (bottom-center of the popup). */
export function Toaster() {
  const { toasts, dismiss } = useToast();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-50 flex flex-col items-center gap-2 px-3">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismiss(t.id)}
          className={[
            'pointer-events-auto w-full max-w-sm animate-slide-up rounded-lg px-3 py-2 text-left text-sm shadow-lg',
            t.type === 'success' && 'bg-emerald-600 text-white',
            t.type === 'error' && 'bg-rose-600 text-white',
            t.type === 'info' && 'bg-slate-800 text-white dark:bg-slate-700',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {t.message}
        </button>
      ))}
    </div>
  );
}
