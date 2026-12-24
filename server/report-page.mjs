import { REPORT_REASONS } from './reports.mjs';
import { escapeHtml } from './html.mjs';

/**
 * Plain HTML for the public shared-page report form. These functions return
 * raw HTML with {{CONTACT_EMAIL}} / {{REPO_URL}} placeholders; the caller runs
 * it through renderPublicPage() so the contact blocks match the other pages.
 */

const REPORT_CONTACT_BLOCK = '<!--contact-start--><p class="note contact">Questions or a report by email? <a href="mailto:{{CONTACT_EMAIL}}">{{CONTACT_EMAIL}}</a></p><!--contact-end-->';

function reportShell(content) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>Report a shared page — Kora</title>
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#F3EFE6">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<style>
:root{--bg:#F3EFE6;--surface:#FFFDF8;--ink:#23211C;--ink2:#4B463E;--muted:#5F584D;--line:rgba(35,33,28,.14);--line2:rgba(35,33,28,.26);--orange:#FF5C2B;--lime:#D8F36B;--sans:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;--serif:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--sans);line-height:1.6;-webkit-font-smoothing:antialiased}
a{color:inherit}
.wrap{width:min(720px,calc(100% - 32px));margin:0 auto}
header.site{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px 0}
.brand{display:inline-flex;align-items:center;gap:10px;text-decoration:none;font-weight:800;font-size:24px;letter-spacing:-.02em}
.brand-mark{width:36px;height:36px;border-radius:12px;background:var(--ink);color:var(--lime);display:grid;place-items:center;font-size:18px}
.brand em{color:var(--orange);font-style:normal}
.nav{display:flex;gap:16px;align-items:center;font-size:14px;font-weight:650;color:var(--ink2)}
.nav a{text-decoration:none}
main{padding:18px 0 40px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:22px;padding:clamp(20px,4vw,34px)}
.eyebrow{display:inline-block;padding:6px 11px;border-radius:999px;background:var(--surface);border:1px solid var(--line);font-size:11.5px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--ink2)}
h1{margin:14px 0 10px;font-family:var(--serif);font-weight:600;font-size:clamp(32px,6vw,46px);line-height:1.06;letter-spacing:-.03em;overflow-wrap:anywhere}
.lede{color:var(--ink2);font-size:15.5px;margin:0 0 18px}
.note{color:var(--muted);font-size:13px;margin:12px 0 0}
.alert{background:#FBE7E4;border:1px solid #E4B4AC;color:#7A2018;border-radius:12px;padding:10px 12px;font-size:14px;font-weight:600;margin:0 0 14px}
fieldset{border:0;padding:0;margin:0 0 14px;display:grid;gap:8px}
legend{font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--ink2);padding:0;margin-bottom:4px}
.opt{display:flex;align-items:center;gap:10px;min-height:46px;padding:9px 12px;border:1px solid var(--line2);border-radius:13px;cursor:pointer;font-size:15px;background:var(--surface)}
.opt:has(input:checked){border-color:var(--ink);background:#F7F2E8}
.opt input{width:17px;height:17px;margin:0;accent-color:var(--orange);flex:none}
label.field{display:block;font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--ink2);margin:0 0 6px}
textarea{width:100%;min-height:96px;resize:vertical;padding:11px 12px;border:1px solid var(--line2);border-radius:13px;background:#fff;color:var(--ink);font:inherit;font-size:15px;line-height:1.45}
textarea:focus,.opt input:focus-visible,button:focus-visible,a:focus-visible{outline:2px solid var(--orange);outline-offset:2px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 22px;border:0;border-radius:999px;background:var(--ink);color:#F7F2E8;font:750 15px/1 var(--sans);text-decoration:none;cursor:pointer}
.btn:hover{background:#3A352D}
.actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:16px}
.link{font-size:14px;font-weight:650;color:var(--ink2);text-decoration:underline;text-underline-offset:2px}
footer{padding:8px 0 40px;color:var(--muted);font-size:13px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px}
footer a{color:var(--ink2);font-weight:650;text-decoration:none;margin-right:14px}
@media (max-width:560px){.nav a:not(.back){display:none}header.site{padding:16px 0}}
</style>
</head>
<body>
<div class="wrap">
<header class="site">
  <a class="brand" href="/" aria-label="Kora home"><span class="brand-mark" aria-hidden="true">✦</span><span>kora<em>.</em></span></a>
  <nav class="nav" aria-label="Main"><a href="/terms">Page terms</a><a href="/privacy">Privacy</a><a class="back" href="/">← Open Kora</a></nav>
</header>
<main><div class="card">${content}</div></main>
<footer>
  <span>Kora — free AI chat and website builder.</span>
  <span><a href="/terms">Terms for public pages</a><a href="/privacy">Privacy</a><a href="/">Open Kora</a></span>
</footer>
</div>
</body>
</html>`;
}

/** Raw HTML for a rate-limit or send error. Run it through renderPublicPage(). */
export function renderReportErrorPage(message) {
  const content = `
    <span class="eyebrow">Report a page</span>
    <h1>Could not send the report.</h1>
    <p class="lede">${escapeHtml(message)}</p>
    ${REPORT_CONTACT_BLOCK}
    <div class="actions"><a class="btn" href="/">Open Kora</a></div>
  `;
  return reportShell(content);
}

/** Raw HTML for the report form and its result screens. Run it through renderPublicPage(). */
export function renderReportPage(options = {}) {
  const { pageId = '', title = '', reason = '', details = '', error = '', done = false, notFound = false } = options;
  let content;
  if (done) {
    content = `
      <span class="eyebrow">Report sent</span>
      <h1>Thank you. We will review this page.</h1>
      <p class="lede">If the page breaks the <a href="/terms">Terms for public pages</a>, we will remove it. You do not need to do anything else.</p>
      <div class="actions"><a class="btn" href="/">Open Kora</a><a class="link" href="/terms">Read the page terms</a></div>
    `;
  } else if (notFound) {
    content = `
      <span class="eyebrow">Report a page</span>
      <h1>That page is not available.</h1>
      <p class="lede">The shared page was not found, or its link expired. If you still need to report something, contact us.</p>
      ${REPORT_CONTACT_BLOCK}
      <div class="actions"><a class="btn" href="/">Open Kora</a></div>
    `;
  } else if (!pageId) {
    content = `
      <span class="eyebrow">Report a page</span>
      <h1>Report a shared page.</h1>
      <p class="lede">Open a shared Kora page and select <strong>Report this page</strong> at the bottom. That form sends the report to the Kora team. For anything else, contact us.</p>
      ${REPORT_CONTACT_BLOCK}
      <div class="actions"><a class="btn" href="/">Open Kora</a></div>
    `;
  } else {
    const reasons = REPORT_REASONS.map((item) => `<label class="opt"><input type="radio" name="reason" value="${escapeHtml(item.id)}"${reason === item.id ? ' checked' : ''} required><span>${escapeHtml(item.label)}</span></label>`).join('\n          ');
    content = `
      <span class="eyebrow">Report a shared page</span>
      <h1>Report this page.</h1>
      <p class="lede">You are reporting: <strong>${escapeHtml(title) || 'Shared Kora page'}</strong></p>
      ${error ? `<p class="alert" role="alert">${escapeHtml(error)}</p>` : ''}
      <form method="post" action="/report">
        <input type="hidden" name="page" value="${escapeHtml(pageId)}">
        <fieldset>
          <legend>Why are you reporting this page?</legend>
          ${reasons}
        </fieldset>
        <label class="field" for="report-details">More details (optional)</label>
        <textarea id="report-details" name="details" maxlength="600" placeholder="What is wrong with this page?">${escapeHtml(details)}</textarea>
        <p class="note">This sends the page, its title, the link ID, your reason, your note, and the time of the report to the Kora team so a person can review it. See the <a href="/privacy">privacy page</a>. Do not add personal data to your note.</p>
        ${REPORT_CONTACT_BLOCK}
        <div class="actions">
          <button class="btn" type="submit">Send report</button>
          <a class="link" href="/terms">Terms for public pages</a>
        </div>
      </form>
    `;
  }
  return reportShell(content);
}
