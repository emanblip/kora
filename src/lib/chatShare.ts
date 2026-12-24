import type { Chat } from '../types';
import { analyzeAgentReply } from './agent';
import { saveBlobFile } from './files';

/** Builds a readable text transcript of a chat. Agent pages become a short note. */
export function buildChatTranscript(chat: Chat): string {
  const lines: string[] = [`Kora chat: ${chat.title}`, ''];
  for (const message of chat.messages) {
    if (message.role === 'user') {
      const parts: string[] = [];
      if (message.content.trim()) parts.push(message.content.trim());
      for (const item of message.attachments || []) {
        parts.push(item.kind === 'image' ? `[Image: ${item.name}]` : `[File: ${item.name}]`);
      }
      lines.push(`You: ${parts.join('\n') || '(no text)'}`);
    } else {
      if (!message.content.trim()) {
        if (message.error?.message) lines.push(`Kora: (no answer: ${message.error.message})`);
        continue;
      }
      const artifact = analyzeAgentReply(message.content);
      const body = artifact
        ? [artifact.prose, `[Live preview: ${artifact.title}]`].filter(Boolean).join('\n')
        : message.content;
      lines.push(`Kora: ${body.trim()}`);
    }
    lines.push('');
  }
  lines.push('— Shared from Kora');
  return lines.join('\n').trim();
}

type ShareBlock = {
  role: 'user' | 'assistant';
  label: string;
  text: string;
};

function shareTextFor(message: Chat['messages'][number]): string {
  if (message.role === 'user') {
    const attachments = (message.attachments || []).map((item) => (item.kind === 'image' ? `[Image: ${item.name}]` : `[File: ${item.name}]`));
    return [message.content.trim(), ...attachments].filter(Boolean).join('\n') || '(attachment)';
  }
  if (!message.content.trim()) return '';
  const artifact = analyzeAgentReply(message.content);
  return artifact
    ? [artifact.prose, `Built a live page: ${artifact.title}`].filter(Boolean).join('\n').trim()
    : message.content.trim();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  const paragraphs = text.replace(/\r/g, '').split('\n');
  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) {
      lines.push('');
      continue;
    }
    const words = paragraph.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (ctx.measureText(word).width > maxWidth) {
        // Break very long words (URLs, code) so they never spill out of the card.
        let piece = word;
        if (current) {
          lines.push(current);
          current = '';
        }
        while (piece.length > 1 && ctx.measureText(piece).width > maxWidth) {
          let fit = piece.length - 1;
          while (fit > 1 && ctx.measureText(piece.slice(0, fit)).width > maxWidth) fit -= 1;
          lines.push(piece.slice(0, fit));
          piece = piece.slice(fit);
        }
        current = piece;
        continue;
      }
      const next = current ? `${current} ${word}` : word;
      if (ctx.measureText(next).width <= maxWidth || !current) {
        current = next;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function trimBlockText(text: string, max = 900): string {
  const clean = text.replace(/```[\s\S]*?```/g, (match) => (match.length > 320 ? `${match.slice(0, 240)}\n…\n${match.slice(-60)}` : match));
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Renders the chat as a shareable PNG card (1080px wide). Text is wrapped and
 * the newest messages are kept if the chat is long.
 */
export async function renderChatImage(chat: Chat): Promise<Blob> {
  const WIDTH = 1080;
  const PAD = 72;
  const contentWidth = WIDTH - PAD * 2;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser could not make the image.');

  const blocks: ShareBlock[] = chat.messages
    .slice(-14)
    .map((message) => ({
      role: message.role,
      label: message.role === 'user' ? 'YOU' : 'KORA',
      text: trimBlockText(shareTextFor(message)),
    }))
    .filter((block) => block.text.trim());

  // Lay out text first so the canvas gets the right height.
  ctx.font = '400 31px "DM Sans Variable", "DM Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
  const bubblePadX = 30;
  const bubblePadY = 24;
  const lineHeight = 44;
  const innerWidth = contentWidth - bubblePadX * 2;
  const labelHeight = 26;

  const drawable: Array<{ label: string; role: 'user' | 'assistant'; lines: string[]; height: number }> = [];
  let messagesHeight = 0;
  for (const block of blocks) {
    const lines = wrapLines(ctx, block.text, innerWidth);
    const height = bubblePadY * 2 + labelHeight + lines.length * lineHeight;
    drawable.push({ label: block.label, role: block.role, lines, height });
    messagesHeight += height + 22;
  }

  // Keep the image a sensible size. If it is too tall, trim from the oldest end.
  const headerHeight = 258;
  const footerHeight = 96;
  const maxBody = 4200;
  let bodyHeight = messagesHeight;
  while (bodyHeight > maxBody && drawable.length > 1) {
    const removed = drawable.shift();
    bodyHeight -= (removed?.height || 0) + 22;
  }
  const height = Math.min(4800, headerHeight + Math.max(bodyHeight, 120) + footerHeight);

  canvas.width = WIDTH;
  canvas.height = height;
  const c = ctx;

  // Background + subtle dot grid.
  c.fillStyle = '#F3EFE6';
  c.fillRect(0, 0, WIDTH, height);
  c.fillStyle = 'rgba(35, 33, 28, 0.055)';
  for (let y = 24; y < height; y += 36) {
    for (let x = 24; x < WIDTH; x += 36) {
      c.beginPath();
      c.arc(x, y, 2, 0, Math.PI * 2);
      c.fill();
    }
  }

  // Brand row.
  c.fillStyle = '#23211C';
  c.beginPath();
  c.arc(PAD + 27, 78, 27, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#D8F36B';
  c.font = '700 26px "DM Sans Variable", system-ui, sans-serif';
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.fillText('✦', PAD + 27, 80);
  c.textAlign = 'left';
  c.fillStyle = '#23211C';
  c.font = '800 45px "Fraunces Variable", Georgia, serif';
  c.fillText('kora.', PAD + 68, 78);
  c.fillStyle = '#71695C';
  c.font = '600 22px "DM Sans Variable", system-ui, sans-serif';
  c.textAlign = 'right';
  c.fillText('Shared chat', WIDTH - PAD, 80);
  c.textAlign = 'left';

  // Title.
  c.fillStyle = '#23211C';
  c.font = '600 50px "Fraunces Variable", Georgia, serif';
  c.textBaseline = 'alphabetic';
  const titleLines = wrapLines(c, chat.title || 'Kora chat', contentWidth).slice(0, 2);
  let y = 162;
  for (const line of titleLines) {
    c.fillText(line, PAD, y);
    y += 58;
  }
  c.strokeStyle = 'rgba(35, 33, 28, 0.16)';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(PAD, headerHeight - 26);
  c.lineTo(WIDTH - PAD, headerHeight - 26);
  c.stroke();

  // Messages.
  let cursor = headerHeight;
  for (const block of drawable) {
    const isUser = block.role === 'user';
    const top = cursor;
    if (top + block.height > height - footerHeight) break;

    c.fillStyle = isUser ? '#23211C' : '#FFFDF8';
    const canRound = typeof (c as CanvasRenderingContext2D & { roundRect?: unknown }).roundRect === 'function';
    if (canRound) {
      c.beginPath();
      c.roundRect(PAD, top, contentWidth, block.height, 30);
      c.fill();
      if (!isUser) {
        c.strokeStyle = 'rgba(35, 33, 28, 0.14)';
        c.lineWidth = 2;
        c.stroke();
      }
    } else {
      c.fillRect(PAD, top, contentWidth, block.height);
    }

    c.font = '800 19px "DM Sans Variable", system-ui, sans-serif';
    c.fillStyle = isUser ? '#D8F36B' : '#FF5C2B';
    c.textBaseline = 'alphabetic';
    c.fillText(block.label, PAD + bubblePadX, top + bubblePadY + 17);

    c.font = '400 31px "DM Sans Variable", "DM Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
    c.fillStyle = isUser ? '#F7F2E8' : '#23211C';
    let lineY = top + bubblePadY + labelHeight + 30;
    for (const line of block.lines) {
      c.fillText(line, PAD + bubblePadX, lineY);
      lineY += lineHeight;
    }
    cursor += block.height + 22;
  }

  // Footer.
  c.fillStyle = 'rgba(35, 33, 28, 0.62)';
  c.font = '600 22px "DM Sans Variable", system-ui, sans-serif';
  c.textBaseline = 'alphabetic';
  c.fillText('Made with Kora · Free AI chat and website builder', PAD, height - 40);
  c.textAlign = 'right';
  c.fillText('kora', WIDTH - PAD, height - 40);
  c.textAlign = 'left';

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not create the chat image. Try again.');
  return blob;
}

export async function downloadBlob(blob: Blob, fileName: string): Promise<'android' | 'browser'> {
  return saveBlobFile(blob, fileName);
}

export function chatFileSlug(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return slug || 'chat';
}
