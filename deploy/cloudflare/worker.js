// Serves the built page from R2. Workers' own static assets stop at 25 MiB a file; the page is about 113 MB.
// Every path gets the page (it makes no requests of its own), except /SHA256SUMS, for checking a downloaded copy.
export default {
  async fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
    const sums = new URL(request.url).pathname === '/SHA256SUMS';
    const page = await env.PAGE.get(sums ? 'SHA256SUMS' : 'local-redact-engine.html', { onlyIf: request.headers });
    if (!page) return new Response('Upload the files in dist/ to the bucket first.', { status: 404 });
    const headers = {
      etag: page.httpEtag,
      'content-type': sums ? 'text/plain; charset=utf-8' : 'text/html; charset=utf-8',
      'cache-control': 'no-cache',                        // revalidate (cheap, by ETag) so a new upload shows at once
      'content-security-policy': "frame-ancestors 'none'", // adds to the page's own policy: it can't be framed
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
    };
    if (!('body' in page)) return new Response(null, { status: 304, headers });   // unchanged since the last visit
    return new Response(page.body, { headers });
  },
};
