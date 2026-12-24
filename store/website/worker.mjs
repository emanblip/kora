// Cloudflare Worker entry for the Kora showcase site (Freebuff Sites).
// It serves the staged static files in store/website/dist and answers single
// byte-range requests itself, so browsers can seek in the film (chapter jumps,
// start at 0:10) without downloading the whole file first.
//
// Inside the worker the asset response has no Content-Length and ignores Range,
// so a range request reads the asset once to learn its size (the film is 14 MB,
// well inside the 128 MB worker limit) and sends back only the requested slice.
const MEDIA = /\.(mp4|m4v|webm|mp3|ogg)$/i;

export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    const range = request.headers.get('range');
    if (request.method !== 'GET' || !response.body) return response;

    if (response.status === 200 && range) {
      const etag = response.headers.get('etag');
      const ifRange = request.headers.get('if-range');
      // A stale validator (or a date) means the client should take the full file.
      if (ifRange && ifRange.trim() !== (etag || '').trim()) return response;

      const hit = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (hit && (hit[1] !== '' || hit[2] !== '')) {
        const full = new Uint8Array(await response.arrayBuffer());
        const total = full.byteLength;
        let start;
        let end;
        if (hit[1] === '') {
          start = Math.max(0, total - Number(hit[2]));
          end = total - 1;
        } else {
          start = Number(hit[1]);
          end = hit[2] === '' ? total - 1 : Math.min(Number(hit[2]), total - 1);
        }
        if (start > end || start >= total) {
          return new Response(null, { status: 416, headers: { 'content-range': `bytes */${total}` } });
        }
        const headers = new Headers({
          'content-type': response.headers.get('content-type') || 'application/octet-stream',
          'content-length': String(end - start + 1),
          'content-range': `bytes ${start}-${end}/${total}`,
          'accept-ranges': 'bytes',
          'cache-control': 'public, max-age=3600',
        });
        if (etag) headers.set('etag', etag);
        return new Response(full.slice(start, end + 1), { status: 206, headers });
      }
    }

    if (response.status === 200 && MEDIA.test(new URL(request.url).pathname) && !response.headers.has('accept-ranges')) {
      const headers = new Headers(response.headers);
      headers.set('accept-ranges', 'bytes');
      return new Response(response.body, { status: 200, headers });
    }
    return response;
  },
};
