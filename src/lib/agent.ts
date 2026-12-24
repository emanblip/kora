/**
 * Agent mode helpers: prompt, intent detection, and artifact extraction.
 * Generated HTML is shown in a sandboxed iframe (no same-origin access).
 */

export const PREVIEW_SANDBOX = [
  'allow-scripts',
  'allow-forms',
  'allow-modals',
  'allow-popups',
  'allow-popups-to-escape-sandbox',
  'allow-downloads',
].join(' ');

export const AGENT_MODE_PROMPT = [
  'AGENT MODE — you can build real websites and small apps, and Kora shows them as a live preview.',
  'When the user asks you to make, build, create, design, code, redesign, or change a website, landing page, web app, game, tool, widget, or visual interface:',
  '1. If the request is vague (for example "idk make a website"), choose a fitting idea and build it. Do not ask questions first.',
  '2. Start with one short friendly sentence (15 words or fewer). Then output the page as ONE fenced code block that starts with ```html on its own line and ends with ``` on its own line. Put nothing after the closing fence.',
  '3. The block must be one complete, self-contained HTML5 document: <!DOCTYPE html>, <html>, <head>, <meta name="viewport" content="width=device-width, initial-scale=1">, <title>, <style>, and <body>. Put all CSS in <style> and all JavaScript in <script> inside the same file.',
  '4. Do not use frameworks, libraries, build tools, or separate files. Do not use lorem ipsum, "TODO", placeholder text, or dead controls. Use real copy and make the interactions work (menus, tabs, buttons, forms, and so on).',
  '5. Make it polished and mobile-first: clear hierarchy, strong colors, comfortable spacing, readable text, a responsive layout, and accessible labels. Prefer CSS, inline SVG, and emoji over external images. Use only stable HTTPS URLs when you need an image or a font.',
  '6. HARD LIMIT: keep the whole HTML file under 10,000 characters (about 250–380 lines), including CSS and JavaScript. Prefer one focused, polished page over a long one. Avoid verbose comments and repeated styles. Do not go over the limit, and always keep the page complete and interactive.',
  '7. When the user asks to change the current page, return the full updated HTML document again in the same format. Never reply with a diff, a partial snippet, or instructions for editing the code yourself.',
  '8. If the user attaches a screenshot or image, use it as a visual reference.',
  '9. Do not say you cannot preview the page. Kora shows the preview.',
  'For anything that is not a build or edit request, answer normally and do not output HTML.',
].join('\n');

const HTML_LANGS = new Set(['html', 'htm', 'xhtml', 'svg']);

const BUILD_NOUN = /\b(websites?|web ?sites?|web ?pages?|webpages?|landing ?pages?|home ?pages?|web ?apps?|mini ?apps?|apps?|games?|portfolios?|dashboards?|calculators?|timers?|stopwatches?|to-?do|todos?|tools?|widgets?|forms?|quiz(?:zes)?|surveys?|logins?|pricing ?pages?|menus?|pages?|sites?|ui|interfaces?|html|css|javascript|clones?|mockups?|prototypes?)\b/i;
const BUILD_VERB = /\b(make|build|create|design|code|generate|develop|redesign|remake|scaffold|spin up|set up|write|cook|give me|show me|want|need|surprise me)\b/i;

export function isAgentBuildRequest(text: string, hasExistingPage = false, hasImage = false): boolean {
  const clean = text.trim();
  if (!clean) return false;
  // Once a chat has a generated page, every follow-up stays in Agent mode so
  // edits like "more modern" or "rounder corners" keep the page context.
  if (hasExistingPage) return true;
  // A screenshot plus "make it look like this" is a build request too.
  if (hasImage && BUILD_VERB.test(clean) && /\b(this|it|that|screenshot|image|photo|design|look)\b/i.test(clean)) return true;
  if (BUILD_NOUN.test(clean) && BUILD_VERB.test(clean)) return true;
  if (/\b(websites?|web ?sites?|sites?|web ?pages?|pages?|web ?apps?|apps?|games?)\b/i.test(clean)
    && /\b(idk|dunno|not sure|surprise me|anything|whatever|something)\b/i.test(clean)) return true;
  return false;
}

/** Removes the start of an unfinished HTML document from a stopped reply. */
export function stripIncompleteHtml(content: string): string {
  const fence = content.search(/^[ \t]{0,3}(?:`{3,}|~{3,})[ \t]*(?:html|htm|xhtml)\b/im);
  const doc = content.search(/<!doctype\s+html|<html[\s>]/i);
  const starts = [fence, doc].filter((index) => index >= 0);
  if (!starts.length) return content;
  return content.slice(0, Math.min(...starts)).replace(/\n{3,}/g, '\n\n').trim();
}

export const SAFETY_BASELINE = [
  'SAFETY BASELINE — applies to every reply:',
  'Never help create content that sexualizes minors, non-consensual intimate content, or content that harasses, threatens, or hates a person or group. Do not give instructions for dangerous or illegal acts, malware, phishing, or scams. Refuse briefly, and when it is safe, suggest a harmless alternative.',
  'Never build a website or app for those purposes, even if the user calls it a joke or a test.',
].join('\n');

export function buildSystemPrompt(customInstructions: string, agentMode: boolean): string {
  const custom = customInstructions.trim().slice(0, 1500);
  if (!agentMode) return [custom, SAFETY_BASELINE].filter(Boolean).join('\n\n');
  return [custom, SAFETY_BASELINE, AGENT_MODE_PROMPT].filter(Boolean).join('\n\n');
}

export type PreviewArtifact = {
  html: string;
  previewDoc: string;
  title: string;
  prose: string;
};

type FenceBlock = {
  lang: string;
  body: string;
  startLine: number;
  endLine: number;
};

function cleanProse(text: string): string {
  return text
    .replace(/^[ \t]{0,3}(?:`{3,}|~{3,})[^\n]*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function readFences(content: string): FenceBlock[] {
  const lines = content.split('\n');
  const blocks: FenceBlock[] = [];
  let open: { char: string; length: number; lang: string; startLine: number } | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].replace(/\r$/, '');
    if (!open) {
      const match = line.match(/^[ \t]{0,3}(`{3,}|~{3,})[ \t]*([^`]*)$/);
      if (!match) continue;
      const seq = match[1];
      const info = match[2].trim();
      open = {
        char: seq[0],
        length: seq.length,
        lang: (info.split(/\s+/)[0] || '').toLowerCase().replace(/^language-/, ''),
        startLine: index,
      };
      continue;
    }
    const close = line.match(/^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/);
    if (close && close[1][0] === open.char && close[1].length >= open.length) {
      blocks.push({
        lang: open.lang,
        body: lines.slice(open.startLine + 1, index).join('\n'),
        startLine: open.startLine,
        endLine: index,
      });
      open = null;
    }
  }

  return blocks;
}

function isHtmlCandidate(block: FenceBlock): boolean {
  const body = block.body.trim();
  if (!body || !body.includes('<')) return false;
  if (HTML_LANGS.has(block.lang)) return true;
  return /^<!doctype\s+html/i.test(body) || /^<html[\s>]/i.test(body);
}

function pickBestFence(blocks: FenceBlock[]): FenceBlock | null {
  let best: FenceBlock | null = null;
  let bestScore = -1;
  for (const block of blocks) {
    if (!isHtmlCandidate(block)) continue;
    const body = block.body.trim();
    const complete = /<\/html\s*>/i.test(body);
    const startsLikeDoc = /^(?:<!doctype\s+html|<html[\s>])/i.test(body);
    const htmlLang = HTML_LANGS.has(block.lang);
    const score = (complete ? 8 : 0)
      + (startsLikeDoc ? 4 : 0)
      + (htmlLang ? 2 : 0)
      + Math.min(body.length, 50000) / 50000;
    if (score > bestScore) {
      best = block;
      bestScore = score;
    }
  }
  return best;
}

type FoundArtifact = {
  rawHtml: string;
  prose: string;
};

function findHtmlArtifact(content: string): FoundArtifact | null {
  if (!content) return null;

  const lines = content.split('\n');
  const blocks = readFences(content);
  const best = pickBestFence(blocks);
  if (best) {
    const before = lines.slice(0, best.startLine).join('\n');
    const after = lines.slice(best.endLine + 1).join('\n');
    return {
      rawHtml: best.body,
      prose: cleanProse([before, after].filter(Boolean).join('\n')),
    };
  }

  // If the reply has code fences but none is HTML (for example a JS answer
  // containing an HTML template string), never scan inside the code.
  if (blocks.length > 0) return null;

  // Fallback for an unfenced or stopped reply that still has a full document.
  // The opener must start a line, and the document needs a head/body and a
  // closing </html>, so inline mentions like `<html>` in prose never match.
  const open = /(?:^|\n)[ \t]{0,3}(?:<!doctype\s+html[^>]*>|<html[\s>])/i.exec(content);
  if (!open) return null;
  const start = open.index + (open[0].startsWith('\n') ? 1 : 0);
  const tail = content.slice(start);
  const endMatch = /^[\s\S]*<\/html\s*>/i.exec(tail);
  if (!endMatch) return null;
  const rawHtml = endMatch[0];
  if (!/<(?:head|body)[\s>]/i.test(rawHtml)) return null;
  const after = tail.slice(rawHtml.length);
  return {
    rawHtml,
    prose: cleanProse([content.slice(0, start), after].filter(Boolean).join('\n')),
  };
}

export function hasHtmlArtifact(content: string): boolean {
  return findHtmlArtifact(content) !== null;
}

function ensureDocument(raw: string): string {
  let html = raw.trim();
  if (!/<html[\s>]/i.test(html)) {
    return [
      '<!DOCTYPE html>',
      '<html lang="en">',
      '<head>',
      '<meta charset="UTF-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
      '<title>Live preview</title>',
      '</head>',
      '<body>',
      html,
      '</body>',
      '</html>',
    ].join('\n');
  }

  if (!/^<!doctype\s+html/i.test(html)) {
    const start = html.search(/<html[\s>]/i);
    if (start > 0) html = html.slice(start);
    html = `<!DOCTYPE html>\n${html}`;
  }
  return html;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–');
}

function extractTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return 'Live preview';
  const title = decodeEntities(match[1].replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
  return title ? title.slice(0, 70) : 'Live preview';
}

// Runs inside the opaque-origin sandbox, where localStorage throws. It gives
// generated pages in-memory storage instead of breaking their scripts.
const STORAGE_SHIM = '<script data-kora-preview="storage">(function(){var d=Object.create(null);var s={getItem:function(k){k=String(k);return k in d?d[k]:null},setItem:function(k,v){k=String(k);d[k]=String(v)},removeItem:function(k){delete d[String(k)]},clear:function(){d=Object.create(null)},key:function(i){var ks=Object.keys(d);return i>=0&&i<ks.length?ks[i]:null}};try{Object.defineProperty(s,"length",{get:function(){return Object.keys(d).length}})}catch(e){}try{window.localStorage.getItem("__kora");}catch(e){["localStorage","sessionStorage"].forEach(function(name){try{Object.defineProperty(window,name,{configurable:true,get:function(){return s}})}catch(err){}});}})();</script>';

function buildPreviewDoc(html: string): string {
  const needsCharset = !/<meta[^>]+charset\s*=/i.test(html);
  const needsViewport = !/<meta[^>]+name=["']?viewport\b/i.test(html);
  let inject = '';
  if (needsCharset) inject += '<meta charset="UTF-8">';
  if (needsViewport) inject += '<meta name="viewport" content="width=device-width, initial-scale=1.0">';
  inject += '<meta name="referrer" content="no-referrer">';
  inject += STORAGE_SHIM;

  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (match) => `${match}\n${inject}`);
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html[^>]*>/i, (match) => `${match}\n<head>${inject}</head>`);
  }
  return `<!DOCTYPE html><html><head>${inject}</head><body>${html}</body></html>`;
}

/**
 * Finds an HTML artifact in an assistant reply, removes its code block from
 * the visible prose, and builds the sandboxed preview document.
 */
export function analyzeAgentReply(content: string): PreviewArtifact | null {
  const found = findHtmlArtifact(content);
  if (!found) return null;
  const html = ensureDocument(found.rawHtml);
  return {
    html,
    previewDoc: buildPreviewDoc(html),
    title: extractTitle(html),
    prose: found.prose,
  };
}
