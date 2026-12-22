import { CheckCheck, X } from 'lucide-react';
import { ArtworkCard } from './ArtworkCard';
import type { NotificationItem, Pin } from '../types';

interface UpdatesDrawerProps {
  open: boolean;
  notifications: NotificationItem[];
  pins: Pin[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onOpenNotification: (item: NotificationItem) => void;
}

export function UpdatesDrawer({
  open,
  notifications,
  pins,
  onClose,
  onMarkAllRead,
  onOpenNotification,
}: UpdatesDrawerProps) {
  if (!open) return null;

  const hasUnread = notifications.some((n) => !n.read);

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-30 bg-black/20 md:left-[72px]"
      />
      <aside
        aria-label="Updates"
        className="fixed inset-y-0 left-0 md:left-[72px] z-40 flex w-full sm:w-[360px] flex-col border-r border-[#E5E5E5] bg-white shadow-[0_8px_32px_rgba(0,0,0,0.12)]"
      >
        <div className="flex items-center justify-between border-b border-[#EFEFEF] px-5 py-4">
          <h2 className="text-[20px] font-bold text-[#111111]">Updates</h2>
          <div className="flex items-center gap-1">
            {hasUnread && (
              <button
                type="button"
                onClick={onMarkAllRead}
                aria-label="Mark all updates as read"
                className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-[#5F5F5F] hover:bg-[#F1F1F1] hover:text-[#111111]"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Mark read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close updates"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#111111] hover:bg-[#F1F1F1]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 pb-20 md:pb-4">
          {notifications.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#767676]">
              You are all caught up.
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {notifications.map((item) => {
                const pin = item.pinId ? pins.find((p) => p.id === item.pinId) : undefined;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenNotification(item)}
                    className={`flex w-full items-start gap-3 rounded-2xl p-3 text-left transition-colors hover:bg-[#F1F1F1] ${
                      item.read ? 'bg-white' : 'bg-[#F5F8FC]'
                    }`}
                  >
                    <span
                      className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: item.creatorBg }}
                    >
                      {item.creatorInitials}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold leading-snug text-[#111111]">
                        {item.title}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[13px] text-[#5F5F5F]">
                        {item.subtitle}
                      </p>
                      <p className="mt-1 text-[12px] text-[#767676]">{item.timeLabel}</p>
                    </div>
                    {pin && (
                      <div className="h-14 w-11 shrink-0 overflow-hidden rounded-lg">
                        <ArtworkCard pin={pin} />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
