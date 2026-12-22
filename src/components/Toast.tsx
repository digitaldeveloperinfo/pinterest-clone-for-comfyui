interface ToastProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}

export function Toast({ message, actionLabel, onAction, onDismiss }: ToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[72px] md:bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-[#111111] px-5 py-3 text-sm font-medium text-white shadow-[0_8px_24px_rgba(0,0,0,0.2)] whitespace-nowrap"
    >
      <span>{message}</span>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={() => {
            onAction();
            onDismiss();
          }}
          className="text-sm font-bold text-white underline underline-offset-2 hover:text-[#E5E5E5]"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
