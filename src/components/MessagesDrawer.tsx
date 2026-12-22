import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Search, Send, X } from 'lucide-react';
import type { MessageThread } from '../types';

interface MessagesDrawerProps {
  open: boolean;
  threads: MessageThread[];
  onClose: () => void;
  onSelectThread: (threadId: string) => void;
  onSendMessage: (threadId: string, text: string) => void;
}

export function MessagesDrawer({
  open,
  threads,
  onClose,
  onSelectThread,
  onSendMessage,
}: MessagesDrawerProps) {
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [contactFilter, setContactFilter] = useState('');
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const activeThread = activeThreadId
    ? threads.find((t) => t.id === activeThreadId) || null
    : null;

  useEffect(() => {
    if (activeThread) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeThread?.messages.length, activeThread?.id]);

  if (!open) return null;

  const filteredThreads = threads.filter((t) => {
    const q = contactFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      t.contactName.toLowerCase().includes(q) ||
      t.contactHandle.toLowerCase().includes(q)
    );
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !draft.trim()) return;
    onSendMessage(activeThread.id, draft.trim());
    setDraft('');
  };

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-30 bg-black/20 md:left-[72px]"
      />
      <aside
        aria-label="Messages"
        className="fixed inset-y-0 left-0 md:left-[72px] z-40 flex w-full sm:w-[360px] flex-col border-r border-[#E5E5E5] bg-white shadow-[0_8px_32px_rgba(0,0,0,0.12)]"
      >
        <div className="flex items-center justify-between border-b border-[#EFEFEF] px-4 py-4">
          <div className="flex items-center gap-2 min-w-0">
            {activeThread && (
              <button
                type="button"
                aria-label="Back to inbox"
                onClick={() => setActiveThreadId(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#111111] hover:bg-[#F1F1F1]"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <h2 className="truncate text-[20px] font-bold text-[#111111]">
              {activeThread ? activeThread.contactName : 'Inbox'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close messages"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#111111] hover:bg-[#F1F1F1]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!activeThread ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="px-4 pt-3 pb-2">
              <div className="flex items-center gap-2 rounded-full bg-[#F1F1F1] px-3.5 py-2">
                <Search className="h-4 w-4 text-[#5F5F5F]" />
                <label htmlFor="inbox-search" className="sr-only">
                  Search messages
                </label>
                <input
                  id="inbox-search"
                  type="text"
                  value={contactFilter}
                  onChange={(e) => setContactFilter(e.target.value)}
                  placeholder="Search by name"
                  className="w-full min-w-0 bg-transparent text-sm text-[#111111] placeholder:text-[#767676] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-2 pb-20 md:pb-4">
              <p className="px-3 py-2 text-xs font-semibold text-[#767676]">Messages</p>
              {filteredThreads.map((thread) => {
                const lastMsg = thread.messages[thread.messages.length - 1];
                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      setActiveThreadId(thread.id);
                      onSelectThread(thread.id);
                    }}
                    className="flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-colors hover:bg-[#F1F1F1]"
                  >
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                      style={{ backgroundColor: thread.avatarBg }}
                    >
                      {thread.avatarInitials}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className={`truncate text-[14px] text-[#111111] ${thread.unread ? 'font-bold' : 'font-semibold'}`}>
                          {thread.contactName}
                        </p>
                        <span className="shrink-0 text-[11px] text-[#767676]">
                          {thread.lastTimestamp}
                        </span>
                      </div>
                      <p className={`truncate text-[13px] ${thread.unread ? 'font-medium text-[#111111]' : 'text-[#5F5F5F]'}`}>
                        {lastMsg ? lastMsg.text : 'No messages yet'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-hidden pb-14 md:pb-0">
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {activeThread.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.sender === 'me' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[14px] leading-snug ${
                      msg.sender === 'me'
                        ? 'bg-[#111111] text-white'
                        : 'bg-[#F1F1F1] text-[#111111]'
                    }`}
                  >
                    {msg.text}
                  </div>
                  <span className="mt-1 px-1 text-[11px] text-[#767676]">
                    {msg.timeLabel}
                  </span>
                </div>
              ))}
              <div ref={endRef} />
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-2 border-t border-[#EFEFEF] p-3"
            >
              <label htmlFor="message-reply-input" className="sr-only">
                Type a message
              </label>
              <input
                id="message-reply-input"
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Type a message"
                className="flex-1 min-w-0 rounded-full bg-[#F1F1F1] px-4 py-2.5 text-sm text-[#111111] placeholder:text-[#767676] focus:bg-[#EAEAEA] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send message"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                  draft.trim()
                    ? 'bg-[#E60023] text-white hover:bg-[#AD081B]'
                    : 'bg-[#F1F1F1] text-[#AAAAAA] cursor-not-allowed'
                }`}
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}
      </aside>
    </>
  );
}
