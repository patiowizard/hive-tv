import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fetchCarousel, pruneMedia } from './instagram-carousel.mjs';

test('carousel keeps API order across pagination, caches all pages, and prunes the complete superseded post', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hive-carousel-'));
  try {
    const bytes = Buffer.from('test-image');
    let downloads = 0;
    const request = async url => {
      if (url instanceof URL) {
        const second = url.searchParams.has('after');
        return Response.json({ data: second ? [{ id: '30', media_type: 'VIDEO', thumbnail_url: 'https://cdn.example/third' }]
          : [{ id: '20', media_type: 'IMAGE', media_url: 'https://cdn.example/first' }, { id: '10', media_type: 'IMAGE', media_url: 'https://cdn.example/second' }],
          ...(second ? {} : { paging: { next: 'not-followed-directly', cursors: { after: 'next-page' } } }) });
      }
      downloads++; return new Response(bytes);
    };
    const options = { id: '100', token: 'fake', mediaDir: dir, request };
    const mediaItems = await fetchCarousel(options);
    assert.deepEqual(mediaItems.map(item => item.id), ['20', '10', '30']);
    assert.equal(downloads, 3);
    await fetchCarousel(options);
    assert.equal(downloads, 3, 'unchanged post must not redownload any page');
    writeFileSync(join(dir, 'ig-old.jpg'), 'old');
    pruneMedia(dir, { media: mediaItems[0].media, mediaItems });
    assert.equal(readdirSync(dir).length, 3, 'cleanup must keep all published carousel pages');
    for (const item of mediaItems) assert.deepEqual(readFileSync(join(dir, item.media)), bytes);
    writeFileSync(join(dir, 'ig-new.mp4'), 'new');
    pruneMedia(dir, { media: 'ig-new.mp4' });
    assert.deepEqual(readdirSync(dir), ['ig-new.mp4']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a later failed page rejects the carousel so cleanup can retain the previous post', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hive-carousel-'));
  try {
    const previous = { media: 'ig-previous.jpg', mediaItems: [{ media: 'ig-previous.jpg' }, { media: 'ig-previous-2.jpg' }] };
    for (const item of previous.mediaItems) writeFileSync(join(dir, item.media), 'previous');
    const request = async url => url instanceof URL ? Response.json({ data: [
      { id: '1', media_type: 'IMAGE', media_url: 'https://cdn.example/one' },
      { id: '2', media_type: 'IMAGE', media_url: 'https://cdn.example/two' },
    ] }) : url.endsWith('/one') ? new Response('first') : new Response(null, { status: 503 });
    await assert.rejects(fetchCarousel({ id: '200', token: 'fake', mediaDir: dir, request }), /503/);
    pruneMedia(dir, previous);
    assert.deepEqual(readdirSync(dir).sort(), ['ig-previous-2.jpg', 'ig-previous.jpg']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
