/** Client helpers for reporting an AI answer. */

import publicPages from '../../shared/public-pages.json';

export type ReportReason = 'sexual' | 'hate' | 'violence' | 'scam' | 'private' | 'other';

export const REPORT_REASONS = publicPages.reasons as ReadonlyArray<{ id: ReportReason; label: string }>;
export const REPORT_DETAILS_MAX = publicPages.limits.details;

const ANSWER_MAX = publicPages.limits.answer;
const PROMPT_MAX = publicPages.limits.prompt;

export type AnswerReportInput = {
  reason: ReportReason;
  details?: string;
  answer: string;
  prompt?: string;
  providerId?: string;
  providerName?: string;
  modelId?: string;
  modelName?: string;
};

export async function sendAnswerReport(input: AnswerReportInput): Promise<void> {
  let response: Response;
  try {
    response = await fetch('/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        type: 'answer',
        reason: input.reason,
        details: (input.details || '').slice(0, REPORT_DETAILS_MAX),
        answer: input.answer.slice(0, ANSWER_MAX),
        prompt: (input.prompt || '').slice(0, PROMPT_MAX),
        providerId: input.providerId || '',
        providerName: input.providerName || '',
        modelId: input.modelId || '',
        modelName: input.modelName || '',
      }),
    });
  } catch {
    throw new Error('Could not reach Kora. Check your connection and try again.');
  }
  if (response.ok) return;
  const data = await response.json().catch(() => ({}));
  throw new Error(typeof data?.error === 'string' ? data.error : 'Could not send the report. Try again.');
}
