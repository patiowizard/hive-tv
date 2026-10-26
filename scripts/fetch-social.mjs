#!/usr/bin/env node
// Scheduled by production.mjs: find the newest Instagram and LinkedIn post URLs and write social.json.
// Instagram uses the account's own token (Instagram API with Instagram Login);
// LinkedIn reads the public company page. A failed source keeps its last value.
import { readFileSync, writeFileSync, renameSync, statSync, mkdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { fetchCarousel, pruneMedia } from './instagram-carousel.mjs';

const dir = process.env.HIVE_TV_STATE_DIR || join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'hive-tv');
const tokenFile = join(dir, 'ig_token');
const outFile = join(dir, 'social.json');
const mediaDir = join(dir, 'media');
const LINKEDIN_PAGE = 'https://www.linkedin.com/company/purdue-hive/';
const DAY = 86_400_000;

mkdirSync(mediaDir, { recursive: true });
let previous = {};
try { previous = JSON.parse(readFileSync(outFile, 'utf8')); } catch {}

async function instagram() {
  let token = readFileSync(tokenFile, 'utf8').trim();
  // Long-lived tokens last 60 days; refresh about once a day so it never lapses.
  if (Date.now() - statSync(tokenFile).mtimeMs > DAY) {
    const r = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${token}`);
    const body = await r.json();
    if (body.access_token) {
      token = body.access_token;
      writeFileSync(tokenFile + '.tmp', token, { mode: 0o600 });
      renameSync(tokenFile + '.tmp', tokenFile);
    } else console.warn('instagram: token refresh failed', body.error?.message);
  }
  const fields = 'id,media_type,media_url,thumbnail_url,caption,permalink,timestamp';
  const r = await fetch(`https://graph.instagram.com/me/media?fields=${fields}&limit=5&access_token=${token}`);
  const body = await r.json();
  if (!body.data?.length) throw new Error(body.error?.message || 'no posts');
  const newest = body.data.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
  if (newest.media_type === 'CAROUSEL_ALBUM') {
    const mediaItems = await fetchCarousel({ id: newest.id, token, mediaDir });
    return { url: newest.permalink, publishedAt: newest.timestamp, caption: newest.caption || '',
      media: mediaItems[0].media, mediaType: mediaItems[0].mediaType, mediaItems };
  }
  // The public reel can still expose a playable video when the owned-media API
  // omits media_url. Download video only: the TV is silent and doesn't need music.
  const videoFile = `ig-${newest.id}.mp4`;
  if (newest.media_type === 'VIDEO' && !newest.media_url && !existsSync(join(mediaDir, videoFile))) {
    const bundled = join(dir, 'tools', 'yt-dlp');
    const downloader = process.env.HIVE_YT_DLP || (existsSync(bundled) ? bundled : 'yt-dlp');
    try {
      execFileSync(downloader, ['--ignore-config', '--no-playlist', '--no-progress', '--socket-timeout', '20',
        '--retries', '1', '--max-filesize', '95M', '-f', 'bestvideo[ext=mp4]/best[ext=mp4]',
        '-o', join(mediaDir, videoFile + '.download'), newest.permalink], { timeout: 150_000, stdio: 'pipe' });
      const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'json',
        join(mediaDir, videoFile + '.download')], { encoding: 'utf8', timeout: 10_000 }));
      if (!probe.streams?.some(s => s.codec_type === 'video')) throw new Error('no video stream');
      renameSync(join(mediaDir, videoFile + '.download'), join(mediaDir, videoFile));
    } catch {
      console.warn('instagram: public video unavailable; using cover and retrying at the next scheduled refresh');
    }
  }
  if (newest.media_type === 'VIDEO' && existsSync(join(mediaDir, videoFile))) {
    return { url: newest.permalink, publishedAt: newest.timestamp, caption: newest.caption || '', media: videoFile, mediaType: 'video' };
  }
  const video = newest.media_type === 'VIDEO' && !!newest.media_url;
  const source = newest.media_url || newest.thumbnail_url;
  const file = `ig-${newest.id}.${video ? 'mp4' : 'jpg'}`;
  if (!existsSync(join(mediaDir, file))) {
    const media = await fetch(source);
    if (!media.ok) throw new Error(`media download failed (HTTP ${media.status})`);
    writeFileSync(join(mediaDir, file + '.tmp'), Buffer.from(await media.arrayBuffer()));
    renameSync(join(mediaDir, file + '.tmp'), join(mediaDir, file));
  }
  return { url: newest.permalink, publishedAt: newest.timestamp, caption: newest.caption || '', media: file, mediaType: video ? 'video' : 'image' };
}

async function linkedin() {
  const r = await fetch(LINKEDIN_PAGE, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const html = await r.text();
  // Activity IDs encode their creation time, so the largest is the newest (pinned posts don't fool it).
  const ids = [...html.matchAll(/urn:li:activity:(\d+)/g)].map(m => BigInt(m[1]));
  if (!ids.length) throw new Error(`no posts found (HTTP ${r.status})`);
  const id = ids.reduce((a, b) => (b > a ? b : a));
  const embed = `https://www.linkedin.com/embed/feed/update/urn:li:activity:${id}`;
  // The third-party frame doesn't expose its height to our page. Measure the
  // public card here, at its actual 520px layout width, so no text is clipped.
  let embedHeight = previous.linkedin?.embed === embed ? previous.linkedin.embedHeight : undefined;
  let embedMediaType = previous.linkedin?.embed === embed ? previous.linkedin.embedMediaType : 'unknown';
  let embedVideoTop = previous.linkedin?.embed === embed ? previous.linkedin.embedVideoTop : undefined;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 520, height: 650 } });
    await page.goto(embed, { waitUntil: 'domcontentloaded', timeout: 25_000 });
    const card = page.locator('.main-feed-activity-embed-card');
    await card.waitFor({ timeout: 10_000 });
    await page.waitForTimeout(2500);
    embedHeight = await card.evaluate(el => Math.ceil(el.getBoundingClientRect().height));
    const media = await card.evaluate(el => {
      const video = el.querySelector('video');
      if (video) return { type: 'video', top: video.getBoundingClientRect().top + window.scrollY };
      // Exclude small avatars and reaction icons; only post-sized photos count.
      const photos = [...el.querySelectorAll('img')].some(img => {
        const rect = img.getBoundingClientRect();
        return rect.width > 150 && rect.height > 100;
      });
      return { type: photos ? 'image' : 'none' };
    });
    embedMediaType = media.type;
    embedVideoTop = media.top;
  } catch {
    console.warn('linkedin: height measurement unavailable; retaining previous height or a 1500px fallback');
  } finally { await browser?.close(); }
  return {
    url: `https://www.linkedin.com/feed/update/urn:li:activity:${id}/`,
    embed, embedHeight: Math.max(650, Math.min(12_000, embedHeight || 1500)), embedMediaType, embedVideoTop,
    publishedAt: new Date(Number(id >> 22n)).toISOString(),
  };
}

// Same output as the workspace's tools/make_qr.py: one solid path, black on transparent, no margin.
function qrDataUri(url) {
  const rows = execFileSync('qrencode', ['-t', 'ASCII', '-m', '0', '-l', 'M', url], { encoding: 'utf8' })
    .split('\n').filter(Boolean).map(row => [...row].filter((_, i) => i % 2 === 0).map(c => c === '#'));
  const n = rows.length;
  let d = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < n; x++) {
      if (!row[x]) continue;
      const start = x;
      while (x < n && row[x]) x++;
      d += `M${start} ${y}h${x - start}v1h-${x - start}z`;
    }
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

const result = { updatedAt: new Date().toISOString() };
for (const [name, fn] of [['instagram', instagram], ['linkedin', linkedin]]) {
  try { const post = await fn(); result[name] = { ...post, qr: qrDataUri(post.url) }; }
  catch (e) { console.warn(`${name}: ${e.message}`); result[name] = previous[name] || null; }
}
writeFileSync(outFile + '.tmp', JSON.stringify(result, null, 2));
renameSync(outFile + '.tmp', outFile);
pruneMedia(mediaDir, result.instagram);
console.log(Object.entries(result).map(([k, v]) => `${k}: ${v?.url ?? v}`).join('\n'));
