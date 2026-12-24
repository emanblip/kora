import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Link2,
  Maximize2,
  RefreshCw,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { copyText, cx } from '../lib/utils';
import { PREVIEW_SANDBOX, type PreviewArtifact } from '../lib/agent';
import { saveBlobFile } from '../lib/files';
import {
  acceptShareTerms,
  createSharePage,
  deleteSharePage,
  forgetShareRecord,
  getShareRecord,
  hasAcceptedShareTerms,
  listShareRecords,
  removeShareRecord,
  saveShareRecord,
  type ShareRecord,
} from '../lib/share';

const PREVIEW_BASE_WIDTH = 390;

function fileSlug(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'site';
}

function PreviewFrame({
  artifact,
  frameKey,
  className,
}: {
  artifact: PreviewArtifact;
  frameKey: number;
  className: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      setBox((previous) => (previous.width === width && previous.height === height ? previous : { width, height }));
    };
    measure();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(el);
    }
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // Keep the phone layout intact in the narrow in-chat card by rendering at
  // 390px wide and scaling down. Larger screens use the real frame width.
  const scale = box.width > 0 && box.width < PREVIEW_BASE_WIDTH ? box.width / PREVIEW_BASE_WIDTH : 1;
  const scaled = scale < 0.999;
  const frameStyle = scaled
    ? {
      width: `${PREVIEW_BASE_WIDTH}px`,
      height: `${box.height > 0 ? box.height / scale : 0}px`,
      transform: `scale(${scale})`,
    }
    : undefined;

  return (
    <div ref={wrapRef} className={cx('preview-frame-wrap', className)}>
      <iframe
        key={frameKey}
        className="preview-frame"
        style={frameStyle}
        title={`Live preview: ${artifact.title}`}
        srcDoc={artifact.previewDoc}
        sandbox={PREVIEW_SANDBOX}
        referrerPolicy="no-referrer"
        loading="lazy"
      />
    </div>
  );
}

export function PreviewCard({ artifact, onToast }: { artifact: PreviewArtifact; onToast: (message: string) => void }) {
  const [reloadKey, setReloadKey] = useState(0);
  const [showCode, setShowCode] = useState(false);
  const [stageOpen, setStageOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [share, setShare] = useState<ShareRecord | null>(() => getShareRecord(artifact.html));
  const [shareOpen, setShareOpen] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [termsGate, setTermsGate] = useState(false);
  const [termsChecked, setTermsChecked] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [otherShares, setOtherShares] = useState<ShareRecord[]>([]);
  const [otherBusyId, setOtherBusyId] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const shareBusyRef = useRef(false);

  useEffect(() => {
    const existing = getShareRecord(artifact.html);
    setShare(existing);
    setShareOpen(false);
    setShareError(null);
    setTermsGate(false);
    setTermsChecked(false);
    setLinkCopied(false);
    setOtherShares(listShareRecords().filter((record) => record.id !== existing?.id));
  }, [artifact.html]);

  useEffect(() => {
    if (!shareOpen) return;
    setOtherShares(listShareRecords().filter((record) => record.id !== share?.id));
  }, [shareOpen, share?.id]);

  const closeStage = () => {
    setStageOpen(false);
    window.setTimeout(() => openButtonRef.current?.focus(), 30);
  };

  useEffect(() => {
    if (!stageOpen) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') closeStage();
    };
    window.addEventListener('keydown', onKeyDown);
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 30);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [stageOpen]);

  const copyCode = async () => {
    const ok = await copyText(artifact.html);
    if (!ok) {
      onToast('Could not copy code');
      return;
    }
    setCopied(true);
    onToast('Website code copied');
    window.setTimeout(() => setCopied(false), 1600);
  };

  const downloadHtml = async () => {
    try {
      const blob = new Blob([artifact.html], { type: 'text/html;charset=utf-8' });
      const where = await saveBlobFile(blob, `kora-${fileSlug(artifact.title)}.html`);
      onToast(where === 'android' ? 'Website file saved to Downloads' : 'Website file downloaded');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not download the website file.');
    }
  };

  const copyShareLink = async (record: ShareRecord) => {
    const ok = await copyText(record.url);
    onToast(ok ? 'Share link copied' : 'Could not copy the share link');
    if (ok) {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1600);
    }
  };

  const publishShare = async (copyAfter = false) => {
    if (shareBusyRef.current) return;
    shareBusyRef.current = true;
    setShareBusy(true);
    setShareOpen(true);
    setShareError(null);
    try {
      const record = await createSharePage(artifact.html, artifact.title);
      saveShareRecord(artifact.html, record);
      setShare(record);
      setOtherShares(listShareRecords().filter((entry) => entry.id !== record.id));
      if (copyAfter) await copyShareLink(record);
      else onToast('Public link ready');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not make a share link right now.';
      setShareError(message);
      onToast(message);
    } finally {
      shareBusyRef.current = false;
      setShareBusy(false);
    }
  };

  const openShare = async (copyAfter = false) => {
    if (shareBusyRef.current) return;
    setShareError(null);
    const existing = getShareRecord(artifact.html);
    if (existing) {
      setTermsGate(false);
      setShare(existing);
      setShareOpen(true);
      setOtherShares(listShareRecords().filter((record) => record.id !== existing.id));
      if (copyAfter) await copyShareLink(existing);
      return;
    }
    if (!hasAcceptedShareTerms()) {
      // The gate lives in the preview card, so leave the full-screen stage
      // first. Otherwise the gate would open behind the stage overlay.
      setStageOpen(false);
      setTermsChecked(false);
      setTermsGate(true);
      setShareOpen(true);
      return;
    }
    setTermsGate(false);
    await publishShare(copyAfter);
  };

  const agreeAndPublish = async (copyAfter = false) => {
    if (!termsChecked || shareBusyRef.current) return;
    acceptShareTerms();
    setTermsGate(false);
    await publishShare(copyAfter);
  };

  const removeShare = async () => {
    if (!share) return;
    setShareBusy(true);
    setShareError(null);
    try {
      await deleteSharePage(share);
      removeShareRecord(artifact.html);
      setShare(null);
      setShareOpen(false);
      onToast('Share link deleted');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not delete the link.';
      setShareError(message);
      onToast(message);
    } finally {
      setShareBusy(false);
    }
  };

  const removeOtherShare = async (record: ShareRecord) => {
    if (otherBusyId) return;
    setOtherBusyId(record.id);
    try {
      await deleteSharePage(record);
      forgetShareRecord(record.id);
      setOtherShares((previous) => previous.filter((entry) => entry.id !== record.id));
      onToast('Share link deleted');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete the link.');
    } finally {
      setOtherBusyId(null);
    }
  };

  return (
    <>
      <div className="preview-card" data-preview-card>
        <div className="preview-bar">
          <span className="preview-dots" aria-hidden="true"><i /><i /><i /></span>
          <span className="preview-title"><Globe size={12} /><span className="preview-title-text">{artifact.title}</span></span>
          <span className="preview-live"><span className="preview-live-dot" /> Live</span>
        </div>
        <PreviewFrame artifact={artifact} frameKey={reloadKey} className="preview-canvas" />
        <div className="preview-foot">
          <button ref={openButtonRef} type="button" className="preview-open-btn" onClick={() => setStageOpen(true)}>
            <Maximize2 size={14} /> Open preview
          </button>
          <div className="preview-tools">
            <button
              type="button"
              className={cx('preview-tool', shareOpen && 'is-active')}
              onClick={() => { void openShare(false); }}
              aria-label="Share public page link"
              title="Share page link"
            >
              <Share2 size={15} />
            </button>
            <button
              type="button"
              className="preview-tool"
              onClick={() => setReloadKey((value) => value + 1)}
              aria-label="Reload preview"
              title="Reload preview"
            >
              <RefreshCw size={15} />
            </button>
            <button
              type="button"
              className={cx('preview-tool', showCode && 'is-active')}
              onClick={() => setShowCode((value) => !value)}
              aria-pressed={showCode}
              aria-label={showCode ? 'Hide website code' : 'Show website code'}
              title={showCode ? 'Hide code' : 'Show code'}
            >
              <Code2 size={15} />
            </button>
            <button
              type="button"
              className="preview-tool"
              onClick={() => { void downloadHtml(); }}
              aria-label="Download website file"
              title="Download HTML"
            >
              <Download size={15} />
            </button>
          </div>
        </div>
        {shareOpen ? (
          <div className="preview-share" aria-live="polite">
            {termsGate ? (
              <div className="preview-terms">
                <div className="preview-share-head">
                  <span><ShieldCheck size={13} /> Before you publish</span>
                  <button
                    type="button"
                    className="preview-share-close"
                    onClick={() => setShareOpen(false)}
                    aria-label="Close share panel"
                  >
                    <X size={14} />
                  </button>
                </div>
                <p className="preview-share-note preview-terms-text">
                  A public link shows this page to anyone who has it. Do not share private data or content that breaks the rules.
                </p>
                <label className="preview-terms-check">
                  <input
                    type="checkbox"
                    checked={termsChecked}
                    onChange={(event) => setTermsChecked(event.target.checked)}
                    disabled={shareBusy}
                  />
                  <span>I agree to the <a href="/terms" target="_blank" rel="noopener noreferrer">Terms for public pages</a>.</span>
                </label>
                <div className="preview-share-actions">
                  <button
                    type="button"
                    className="preview-share-btn preview-share-btn--primary preview-terms-publish"
                    onClick={() => { void agreeAndPublish(false); }}
                    disabled={!termsChecked || shareBusy}
                  >
                    <Link2 size={13} />
                    <span>Create public link</span>
                  </button>
                  <button type="button" className="preview-share-cancel" onClick={() => setShareOpen(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : shareBusy && !share ? (
              <div className="preview-share-status">
                <span className="spinner" aria-hidden="true" />
                <span>Making a public link…</span>
              </div>
            ) : share ? (
              <>
                <div className="preview-share-head">
                  <span><Link2 size={13} /> Public link</span>
                  <button
                    type="button"
                    className="preview-share-close"
                    onClick={() => setShareOpen(false)}
                    aria-label="Close share panel"
                  >
                    <X size={14} />
                  </button>
                </div>
                <div className="preview-share-row">
                  <input
                    className="preview-share-url"
                    readOnly
                    value={share.url}
                    onFocus={(event) => event.currentTarget.select()}
                    aria-label="Public share link"
                  />
                  <button
                    type="button"
                    className="preview-share-btn preview-share-btn--primary"
                    onClick={() => { void copyShareLink(share); }}
                  >
                    {linkCopied ? <Check size={13} /> : <Copy size={13} />}
                    <span>{linkCopied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <p className="preview-share-note">
                  Anyone with this link can open this page. It stops working on{' '}
                  {new Date(share.expiresAt).toLocaleDateString()}.
                </p>
                {shareError ? <p className="preview-share-warn">{shareError}</p> : null}
                <div className="preview-share-actions">
                  <a className="preview-share-link" href={share.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={13} /> Open link
                  </a>
                  <button
                    type="button"
                    className="preview-share-delete"
                    onClick={() => { void removeShare(); }}
                    disabled={shareBusy}
                  >
                    <Trash2 size={13} /> {shareBusy ? 'Working…' : 'Delete link'}
                  </button>
                </div>
              </>
            ) : shareError ? (
              <div className="preview-share-error">
                <AlertTriangle size={14} />
                <span>{shareError}</span>
                <button type="button" onClick={() => { void openShare(false); }}>Try again</button>
              </div>
            ) : null}
            {otherShares.length > 0 && !termsGate ? (
              <div className="preview-share-others">
                <span className="preview-share-others-title">Other links on this device</span>
                {otherShares.map((record) => (
                  <div className="preview-share-other" key={record.id}>
                    <span className="preview-share-other-title" title={record.title}>{record.title}</span>
                    <button
                      type="button"
                      className="preview-share-other-delete"
                      onClick={() => { void removeOtherShare(record); }}
                      disabled={otherBusyId === record.id}
                    >
                      {otherBusyId === record.id ? 'Working…' : 'Delete'}
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {showCode ? (
          <div className="preview-code">
            <div className="preview-code-head">
              <span>HTML · {Math.max(1, Math.round(artifact.html.length / 1024))} KB</span>
              <button type="button" className="preview-code-copy" onClick={copyCode}>
                {copied ? <Check size={12} /> : <Copy size={12} />}
                <span>{copied ? 'Copied' : 'Copy code'}</span>
              </button>
            </div>
            <pre><code>{artifact.html}</code></pre>
          </div>
        ) : null}
      </div>

      {stageOpen ? createPortal(
        <>
          <div className="preview-stage-backdrop" onClick={closeStage} aria-hidden="true" />
          <div className="preview-stage" role="dialog" aria-modal="true" aria-label={`Full screen preview: ${artifact.title}`}>
            <div className="preview-stage-bar">
              <span className="preview-dots" aria-hidden="true"><i /><i /><i /></span>
              <span className="preview-stage-title"><Globe size={13} /><span className="preview-stage-title-text">{artifact.title}</span></span>
              <div className="preview-stage-actions">
                <button
                  type="button"
                  className="preview-stage-btn"
                  onClick={() => { void openShare(true); }}
                  aria-label="Share page link"
                  title="Share page link"
                >
                  <Share2 size={16} />
                </button>
                <button
                  type="button"
                  className="preview-stage-btn"
                  onClick={() => setReloadKey((value) => value + 1)}
                  aria-label="Reload preview"
                  title="Reload preview"
                >
                  <RefreshCw size={16} />
                </button>
                <button
                  type="button"
                  className="preview-stage-btn"
                  onClick={downloadHtml}
                  aria-label="Download website file"
                  title="Download HTML"
                >
                  <Download size={16} />
                </button>
                <button
                  ref={closeRef}
                  type="button"
                  className="preview-stage-close"
                  onClick={closeStage}
                  aria-label="Close preview"
                >
                  <X size={16} /> <span>Close</span>
                </button>
              </div>
            </div>
            <PreviewFrame artifact={artifact} frameKey={reloadKey} className="preview-stage-frame" />
          </div>
        </>,
        document.body,
      ) : null}
    </>
  );
}

export function AgentBuilding({ routingText, modelName }: { routingText: string | null; modelName?: string }) {
  const label = routingText || (modelName ? `${modelName} is building your page…` : 'Finding a free model…');
  return (
    <div className="agent-build" role="status" aria-live="polite">
      <div className="preview-card preview-card--building" aria-hidden="true">
        <div className="preview-bar">
          <span className="preview-dots"><i /><i /><i /></span>
          <span className="preview-title"><Globe size={12} /> Building live preview</span>
          <span className="preview-live"><span className="preview-live-dot" /> Agent</span>
        </div>
        <div className="preview-skeleton">
          <span className="sk-pill" />
          <span className="sk-title" />
          <span className="sk-line" />
          <span className="sk-line sk-line--short" />
          <span className="sk-actions"><span className="sk-btn" /><span className="sk-btn sk-btn--ghost" /></span>
          <span className="sk-cards"><span /><span /><span /></span>
        </div>
      </div>
      <div className="typing-row">
        <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>
        <span>{label}</span>
      </div>
    </div>
  );
}
