import { existsSync, writeFileSync, renameSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

/** Return every child in API order, only after all media files are available. */
export async function fetchCarousel({ id, token, mediaDir, request = fetch }) {
  const items = [];
  let after;
  for (let page = 0; page < 5; page++) {
    const url = new URL(`https://graph.instagram.com/${id}/children`);
    url.search = new URLSearchParams({ fields: 'id,media_type,media_url,thumbnail_url', limit: '100', access_token: token,
      ...(after ? { after } : {}) });
    const response = await request(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`carousel read failed (HTTP ${response.status})`);
    const body = await response.json();
    if (!Array.isArray(body.data) || !body.data.length) throw new Error('carousel has no readable pages');
    for (const child of body.data) {
      if (!/^\d+$/.test(child.id)) throw new Error('invalid carousel media ID');
      const video = child.media_type === 'VIDEO' && !!child.media_url;
      const source = child.media_url || child.thumbnail_url;
      if (!source) throw new Error('carousel page has no readable media');
      const file = `ig-${id}-${child.id}.${video ? 'mp4' : 'jpg'}`;
      if (!existsSync(join(mediaDir, file))) {
        const media = await request(source, { signal: AbortSignal.timeout(30_000) });
        if (!media.ok) throw new Error(`carousel download failed (HTTP ${media.status})`);
        const bytes = Buffer.from(await media.arrayBuffer());
        if (!bytes.length) throw new Error('empty carousel media');
        writeFileSync(join(mediaDir, file + '.tmp'), bytes);
        renameSync(join(mediaDir, file + '.tmp'), join(mediaDir, file));
      }
      items.push({ id: child.id, media: file, mediaType: video ? 'video' : 'image' });
    }
    if (!body.paging?.next) return items;
    after = body.paging.cursors?.after;
    if (!after) throw new Error('carousel pagination cursor missing');
  }
  throw new Error('carousel pagination limit reached');
}

/** Keep every page of the published post; failed refreshes keep the old set. */
export function pruneMedia(mediaDir, post) {
  const keep = new Set([post?.media, ...(post?.mediaItems || []).map(item => item.media)]);
  for (const file of readdirSync(mediaDir)) {
    if (file.startsWith('ig-') && !keep.has(file)) unlinkSync(join(mediaDir, file));
  }
}
