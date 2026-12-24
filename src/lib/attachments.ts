import type { ChatAttachment } from '../types';
import { uid } from './utils';

export const MAX_ATTACHMENTS = 3;
export const MAX_TEXT_CHARS = 20_000;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_TEXT_FILE_BYTES = 128 * 1024;
const MAX_TEXT_ATTACHMENT_BYTES = 280 * 1024;

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const TEXT_TYPES = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'text/html',
  'text/css',
  'text/javascript',
  'application/json',
  'application/xml',
]);
const TEXT_EXTENSIONS = /\.(txt|md|markdown|csv|json|html?|css|js|tsx?|jsx?|ya?ml|xml|log|svg)$/i;

function safeName(name: string): string {
  const clean = name.replace(/[\u0000-\u001f\\/]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (clean || 'attachment').slice(0, 60);
}

function isTextFile(file: File): boolean {
  if (file.type && TEXT_TYPES.has(file.type)) return true;
  if (file.type.startsWith('text/')) return true;
  return TEXT_EXTENSIONS.test(file.name);
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read that image.'));
    reader.readAsDataURL(blob);
  });
}

async function loadBitmap(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        close: () => bitmap.close(),
      };
    } catch {
      // Fall back to an <img> element below.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not open that image.'));
      el.src = url;
    });
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(image, 0, 0, w, h),
      close: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

async function compressImage(file: File): Promise<ChatAttachment> {
  if (!IMAGE_TYPES.has(file.type)) {
    throw new Error('Use a PNG, JPG, WebP or GIF image.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Images must be 5 MB or smaller.');
  }
  const image = await loadBitmap(file);
  try {
    const maxSide = 1280;
    let scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    let dataUrl = '';
    const qualities = [0.82, 0.68, 0.55, 0.42];
    for (let round = 0; round < 2 && !dataUrl; round += 1) {
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('This browser could not prepare that image.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      image.draw(ctx, width, height);

      const formats: Array<[string, string]> = [
        ['image/webp', 'image/webp'],
        ['image/jpeg', 'image/jpeg'],
      ];
      for (const [requested, fallbackType] of formats) {
        for (const quality of qualities) {
          const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, requested, quality));
          if (!blob) continue;
          // Canvas returns image/png when it does not know the requested format.
          if (blob.type !== fallbackType) continue;
          if (blob.size <= MAX_TEXT_ATTACHMENT_BYTES) {
            dataUrl = await readAsDataUrl(blob);
            break;
          }
        }
        if (dataUrl) break;
      }
      if (!dataUrl) scale = Math.min(scale, 0.7);
    }
    if (!dataUrl) throw new Error('That image is too large to attach. Try a smaller screenshot.');
    const mime = /^data:(image\/[a-z]+);/i.exec(dataUrl)?.[1]?.toLowerCase() || 'image/webp';
    return {
      id: uid(),
      kind: 'image',
      name: safeName(file.name || 'image'),
      mime,
      size: file.size,
      dataUrl,
    };
  } finally {
    image.close();
  }
}

async function readTextFile(file: File): Promise<ChatAttachment> {
  const slice = file.slice(0, MAX_TEXT_FILE_BYTES);
  let text = await slice.text();
  text = text.replace(/\u0000/g, '');
  if (!text.trim()) throw new Error('That file is empty.');
  let cut = false;
  if (text.length > MAX_TEXT_CHARS) {
    text = text.slice(0, MAX_TEXT_CHARS);
    cut = true;
  }
  return {
    id: uid(),
    kind: 'text',
    name: safeName(file.name || 'file.txt'),
    mime: file.type || 'text/plain',
    size: file.size,
    text: cut ? `${text}\n\n[File cut after ${MAX_TEXT_CHARS.toLocaleString()} characters]` : text,
  };
}

export async function fileToAttachment(file: File): Promise<ChatAttachment> {
  // SVG is sent as code text, not as an image, so non-vision models can read it.
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) return readTextFile(file);
  if (file.type.startsWith('image/')) return compressImage(file);
  if (isTextFile(file)) return readTextFile(file);
  throw new Error('Attach PNG, JPG, WebP or GIF images, or a text file. SVG files are read as text.');
}

export function attachmentSummary(attachments?: ChatAttachment[]): string {
  if (!attachments || attachments.length === 0) return '';
  const images = attachments.filter((item) => item.kind === 'image').length;
  const files = attachments.length - images;
  const parts: string[] = [];
  if (images) parts.push(`${images} ${images === 1 ? 'image' : 'images'}`);
  if (files) parts.push(`${files} ${files === 1 ? 'file' : 'files'}`);
  return parts.join(' + ');
}
