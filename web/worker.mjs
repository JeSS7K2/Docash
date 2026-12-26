const GOOGLE_VERIFICATION = '/google6af00e0a091ab913.html';

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/') || pathname === GOOGLE_VERIFICATION) {
      // Forward the public URL, cookies, body and Origin unchanged for OAuth and sessions.
      return env.API.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};
