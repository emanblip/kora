import { useState, type FormEvent } from 'react';
import { Flag, ShieldCheck } from 'lucide-react';
import type { MessageMeta } from '../types';
import { REPORT_DETAILS_MAX, REPORT_REASONS, sendAnswerReport, type ReportReason } from '../lib/report';
import { Sheet } from './Sheet';

export function ReportAnswerDialog({
  answer,
  prompt,
  meta,
  onClose,
  onToast,
  onReported,
}: {
  answer: string;
  prompt: string;
  meta?: MessageMeta;
  onClose: () => void;
  onToast: (message: string) => void;
  onReported: () => void;
}) {
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !reason) return;
    setBusy(true);
    setError(null);
    try {
      await sendAnswerReport({
        reason,
        details,
        answer,
        prompt,
        providerId: meta?.providerId,
        providerName: meta?.providerName,
        modelId: meta?.modelId,
        modelName: meta?.modelName,
      });
      onReported();
      onToast('Report sent. Thank you.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the report. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Report this answer"
      subtitle="Tell us what is wrong. A person can then review it."
    >
      <form className="report-form" onSubmit={(event) => { void submit(event); }}>
        <fieldset className="report-reasons">
          <legend>Why are you reporting it?</legend>
          {REPORT_REASONS.map((item) => (
            <label key={item.id} className={reason === item.id ? 'report-reason is-checked' : 'report-reason'}>
              <input
                type="radio"
                name="report-reason"
                value={item.id}
                checked={reason === item.id}
                onChange={() => setReason(item.id)}
                disabled={busy}
              />
              <span>{item.label}</span>
            </label>
          ))}
        </fieldset>

        <label className="report-field" htmlFor="report-details">More details (optional)</label>
        <textarea
          id="report-details"
          className="report-details"
          rows={3}
          maxLength={REPORT_DETAILS_MAX}
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          placeholder="What is wrong with this answer?"
          disabled={busy}
        />

        <p className="report-note">
          <ShieldCheck size={13} aria-hidden="true" />
          <span>This sends the answer, your prompt, the model name, and the app version with your report. Do not add personal data to the note.</span>
        </p>

        {error ? <p className="report-error" role="alert">{error}</p> : null}

        <div className="report-actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary btn--sm" disabled={!reason || busy}>
            {busy ? 'Sending…' : 'Send report'}
            {!busy ? <Flag size={14} /> : null}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
