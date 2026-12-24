import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Image as ImageIcon, Share2, X } from 'lucide-react';
import type { Chat } from '../types';
import { copyText } from '../lib/utils';
import { buildChatTranscript, chatFileSlug, downloadBlob, renderChatImage } from '../lib/chatShare';

export function ShareChatDialog({
  chat,
  onClose,
  onToast,
}: {
  chat: Chat;
  onClose: () => void;
  onToast: (message: string) => void;
}) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [textCopied, setTextCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let alive = true;
    let url = '';
    setImageError(null);
    renderChatImage(chat)
      .then((blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setImageBlob(blob);
        setImageUrl(url);
      })
      .catch((err) => {
        if (!alive) return;
        setImageError(err instanceof Error ? err.message : 'Could not make the chat image.');
      });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [chat]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => closeRef.current?.focus(), 30);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
      window.clearTimeout(timer);
    };
  }, [onClose]);

  const fileName = `kora-chat-${chatFileSlug(chat.title)}.png`;

  const copyTextNow = async () => {
    const ok = await copyText(buildChatTranscript(chat));
    if (!ok) {
      onToast('Could not copy the chat text');
      return;
    }
    setTextCopied(true);
    onToast('Chat text copied');
    window.setTimeout(() => setTextCopied(false), 1600);
  };

  const downloadImage = async () => {
    if (!imageBlob) return;
    try {
      const where = await downloadBlob(imageBlob, fileName);
      onToast(where === 'android' ? 'Image saved to Downloads' : 'Chat image downloaded');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save the image.');
    }
  };

  const canShareFiles = typeof navigator !== 'undefined'
    && typeof navigator.share === 'function'
    && typeof File !== 'undefined'
    && typeof navigator.canShare === 'function';
  const canShareText = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const shareNow = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (imageBlob && canShareFiles) {
        const file = new File([imageBlob], fileName, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: chat.title, text: 'Made with Kora' });
          return;
        }
      }
      if (canShareText) {
        await navigator.share({ title: chat.title, text: buildChatTranscript(chat).slice(0, 8000) });
        return;
      }
      await copyTextNow();
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        onToast('Could not open the share sheet. Try Copy text or Download image.');
      }
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="share-chat-layer">
      <div className="share-chat-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="share-chat-panel" role="dialog" aria-modal="true" aria-label={`Share chat: ${chat.title}`}>
        <header className="share-chat-head">
          <div>
            <span className="share-chat-eyebrow"><Share2 size={12} /> Share this chat</span>
            <h2>{chat.title}</h2>
          </div>
          <button ref={closeRef} type="button" className="icon-btn icon-btn--bordered" onClick={onClose} aria-label="Close share chat">
            <X size={18} />
          </button>
        </header>
        <p className="share-chat-sub">Copy the text or save an image card. Nothing leaves this device until you share it.</p>

        <div className="share-chat-preview">
          {imageUrl ? (
            <img src={imageUrl} alt={`Preview of ${chat.title}`} />
          ) : imageError ? (
            <div className="share-chat-preview-error">{imageError}</div>
          ) : (
            <div className="share-chat-preview-loading">
              <span className="spinner" aria-hidden="true" /> Making an image card…
            </div>
          )}
        </div>

        <div className="share-chat-actions">
          <button type="button" className="btn btn--primary btn--sm" onClick={() => { void copyTextNow(); }}>
            {textCopied ? <Check size={14} /> : <Copy size={14} />}
            {textCopied ? 'Text copied' : 'Copy text'}
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={downloadImage} disabled={!imageBlob}>
            <Download size={14} /> Download image
          </button>
          {canShareText ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => { void shareNow(); }} disabled={busy}>
              {canShareFiles ? <ImageIcon size={14} /> : <Share2 size={14} />}
              {busy ? 'Opening…' : 'Share…'}
            </button>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
