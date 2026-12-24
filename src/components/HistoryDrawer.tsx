import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { History, Plus, Search, ShieldCheck, Trash2, X } from 'lucide-react';
import type { Chat } from '../types';
import { cx, formatRelativeTime, previewOf } from '../lib/utils';

export function HistoryDrawer({
  open,
  onClose,
  chats,
  activeId,
  onSelect,
  onDelete,
  onNew,
}: {
  open: boolean;
  onClose: () => void;
  chats: Chat[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onNew: () => void;
}) {
  const [query, setQuery] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setConfirmId(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  const sorted = [...chats].sort((a, b) => b.updatedAt - a.updatedAt);
  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? sorted.filter((chat) => chat.title.toLowerCase().includes(needle)
      || chat.messages.some((message) => message.content.toLowerCase().includes(needle)))
    : sorted;

  const preview = (chat: Chat): string => {
    const last = chat.messages[chat.messages.length - 1];
    if (!last) return '';
    if (!last.content.trim() && last.error) return 'No answer';
    return previewOf(last.content, 88);
  };

  return createPortal(
    <div className="drawer-layer">
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="history-drawer" role="dialog" aria-modal="true" aria-label="Chat history">
        <header className="history-head">
          <div className="history-head-top">
            <div>
              <span className="history-eyebrow">Your space</span>
              <h2>Your chats</h2>
            </div>
            <button type="button" className="icon-btn icon-btn--bordered" onClick={onClose} aria-label="Close chat history">
              <X size={18} />
            </button>
          </div>
          <p className="history-sub">Saved in this browser, never on our server.</p>
          <button type="button" className="btn btn--primary history-new" onClick={onNew}>
            <Plus size={17} /> Start a new chat
          </button>
          {sorted.length > 2 ? (
            <label className="history-search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search your chats"
                aria-label="Search your chats"
              />
            </label>
          ) : null}
        </header>

        <div className="history-list">
          {sorted.length === 0 ? (
            <div className="history-empty">
              <span className="history-empty-icon"><History size={24} /></span>
              <strong>No saved chats yet</strong>
              <p>Ask something in Chat. Your conversations will show up here.</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="history-empty">
              <span className="history-empty-icon"><Search size={22} /></span>
              <strong>No matches</strong>
              <p>Try a different word or phrase.</p>
            </div>
          ) : (
            filtered.map((chat) => {
              const active = chat.id === activeId;
              const confirming = confirmId === chat.id;
              return (
                <div key={chat.id} className={cx('history-row', active && 'history-row--active', confirming && 'history-row--confirm')}>
                  <button type="button" className="history-main" onClick={() => onSelect(chat.id)}>
                    <span className="history-title">{chat.title}</span>
                    <span className="history-preview">{preview(chat)}</span>
                    <span className="history-meta">
                      {formatRelativeTime(chat.updatedAt)} · {chat.messages.length} {chat.messages.length === 1 ? 'message' : 'messages'}
                    </span>
                  </button>
                  {!confirming ? (
                    <button
                      type="button"
                      className="history-delete"
                      onClick={() => setConfirmId(chat.id)}
                      aria-label={`Delete chat: ${chat.title}`}
                      title="Delete chat"
                    >
                      <Trash2 size={15} />
                    </button>
                  ) : null}
                  {confirming ? (
                    <div className="history-confirm">
                      <span>Delete this chat?</span>
                      <button
                        type="button"
                        className="mini-btn mini-btn--danger"
                        onClick={() => {
                          onDelete(chat.id);
                          setConfirmId(null);
                        }}
                      >
                        Delete
                      </button>
                      <button type="button" className="mini-btn" onClick={() => setConfirmId(null)}>
                        Keep
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>

        <footer className="history-foot">
          <ShieldCheck size={14} />
          <span>Chats stay on this device. Export or clear them in Settings.</span>
        </footer>
      </aside>
    </div>,
    document.body,
  );
}
