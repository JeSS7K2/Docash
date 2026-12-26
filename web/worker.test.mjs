import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from './worker.mjs';

test('the gateway preserves the public request and the API session response', async () => {
  const request = new Request('https://docash.example/api/assistant/turn?x=1', {
    method: 'POST',
    headers: { Origin: 'https://docash.example', Cookie: '__Host-docash=fixture', 'X-Docash': '1' },
    body: '{"message":"test"}',
  });
  const response = await worker.fetch(request, {
    API: { async fetch(forwarded) {
      assert.equal(forwarded.url, request.url);
      assert.equal(forwarded.headers.get('origin'), 'https://docash.example');
      assert.equal(forwarded.headers.get('cookie'), '__Host-docash=fixture');
      assert.equal(await forwarded.text(), '{"message":"test"}');
      return new Response(null, { status: 303, headers: {
        Location: 'https://docash.example/?cloud=ok',
        'Set-Cookie': '__Host-docash=fixture; Secure; HttpOnly; Path=/',
      } });
    } },
  });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), 'https://docash.example/?cloud=ok');
  assert.match(response.headers.get('set-cookie'), /HttpOnly/);
});

test('only API and the Google verification path reach the API Worker', async () => {
  const env = {
    API: { fetch: () => new Response('api') },
    ASSETS: { fetch: () => new Response('assets') },
  };
  for (const route of ['/api', '/api/me', '/google6af00e0a091ab913.html']) {
    assert.equal(await worker.fetch(new Request('https://docash.example' + route), env).text(), 'api');
  }
  for (const route of ['/', '/privacy', '/sw.js', '/api-example']) {
    assert.equal(await worker.fetch(new Request('https://docash.example' + route), env).text(), 'assets');
  }
});
