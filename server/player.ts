import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, stat, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DEFAULT_SETTINGS, SLIDE_VARIANTS } from '../src/data/settings.ts';
import type { PlayerSettings, SlideConfig } from '../src/data/settings.ts';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export const UPLOAD_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp)$/;
export class ApiError extends Error {
  status: number;
  constructor(status: number, code: string) { super(code); this.status = status; }
}
function invalid(): never { throw new ApiError(400, 'invalid_settings'); }
function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
/** Holdable variants per slide kind: social platforms, or Slack channels. */
const HELD_VARIANTS = SLIDE_VARIANTS;
function variantFits(slide: SlideConfig, variant: unknown): boolean {
  return (slide.kind === 'social' || slide.kind === 'slack') && (HELD_VARIANTS[slide.kind] as readonly unknown[]).includes(variant);
}
function exactKeys(value: Record<string, unknown>, allowed: string[]): boolean { return Object.keys(value).every(key => allowed.includes(key)); }

export function validateSlides(value: unknown): SlideConfig[] {
  if (!Array.isArray(value) || value.length < 3 || value.length > 20) invalid();
  const ids = new Set<string>();
  const kinds = new Set<string>();
  const slides = value.map((item: unknown): SlideConfig => {
    if (!record(item) || !exactKeys(item, ['id', 'kind', 'title', 'durationSeconds', 'enabled', 'imageUrl', 'variants'])) invalid();
    const { id, kind, title, durationSeconds, enabled, imageUrl, variants } = item;
    if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id) || ids.has(id)) invalid();
    if (typeof kind !== 'string' || !['logo', 'social', 'slack', 'image', 'clock', 'calendar'].includes(kind)) invalid();
    if (kind !== 'image') {
      if (kinds.has(String(kind)) || id !== kind) invalid();
      kinds.add(String(kind));
    }
    if (typeof title !== 'string' || !title.trim() || title.length > 120 || /[\u0000-\u001f\u007f]/.test(title)) invalid();
    if (!Number.isInteger(durationSeconds) || Number(durationSeconds) < 3 || Number(durationSeconds) > 3600 || typeof enabled !== 'boolean') invalid();
    if (imageUrl !== undefined && (typeof imageUrl !== 'string' || !imageUrl.startsWith('/api/uploads/') || !UPLOAD_NAME.test(imageUrl.slice('/api/uploads/'.length)))) invalid();
    if (kind === 'image' && !imageUrl) invalid();
    if ((kind === 'social' || kind === 'slack') && imageUrl !== undefined) invalid();
    if (variants !== undefined) {
      if ((kind !== 'social' && kind !== 'slack') || !Array.isArray(variants) || !variants.length ||
        variants.length > SLIDE_VARIANTS[kind].length || new Set(variants).size !== variants.length ||
        variants.some(variant => !(SLIDE_VARIANTS[kind] as readonly unknown[]).includes(variant))) invalid();
    }
    ids.add(id);
    return { id, kind: kind as SlideConfig['kind'], title: title.trim(), durationSeconds: Number(durationSeconds), enabled, ...(imageUrl ? { imageUrl: imageUrl as string } : {}), ...(variants !== undefined ? { variants: variants as SlideConfig['variants'] } : {}) };
  });
  if (!['logo', 'social', 'slack'].every(kind => kinds.has(kind)) || !slides.some(slide => slide.enabled)) invalid();
  return slides;
}

/** Inspect container structure and dimensions; browser-supported raster formats only. */
export function inspectImage(bytes: Buffer, contentType: string): 'png' | 'jpg' | 'webp' {
  let width = 0, height = 0;
  let extension: 'png' | 'jpg' | 'webp';
  const bad = (): never => { throw new ApiError(400, 'invalid_image'); };
  if (contentType === 'image/png') {
    extension = 'png';
    if (bytes.length < 57 || !bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) bad();
    let offset = 8, data = false, ended = false;
    while (offset + 12 <= bytes.length) {
      const length = bytes.readUInt32BE(offset), type = bytes.toString('ascii', offset + 4, offset + 8);
      if (length > bytes.length - offset - 12) bad();
      if (offset === 8) {
        if (type !== 'IHDR' || length !== 13) bad();
        width = bytes.readUInt32BE(offset + 8); height = bytes.readUInt32BE(offset + 12);
      } else if (type === 'IHDR') bad();
      if (type === 'IDAT' && length > 0) data = true;
      offset += length + 12;
      if (type === 'IEND') { if (length !== 0 || offset !== bytes.length) bad(); ended = true; break; }
    }
    if (!data || !ended) bad();
  } else if (contentType === 'image/jpeg') {
    extension = 'jpg';
    if (bytes.length < 20 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) bad();
    let offset = 2, scan = false;
    while (offset < bytes.length - 2) {
      if (bytes[offset++] !== 0xff) bad();
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++]!;
      if (marker === undefined || marker === 0 || marker === 0xd8 || marker === 0xd9) bad();
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.length) bad();
      const length = bytes.readUInt16BE(offset);
      if (length < 2 || offset + length > bytes.length - 2) bad();
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
        if (length < 8 || width) bad();
        height = bytes.readUInt16BE(offset + 3); width = bytes.readUInt16BE(offset + 5);
      }
      if (marker === 0xda) { scan = true; break; }
      offset += length;
    }
    if (!scan) bad();
  } else if (contentType === 'image/webp') {
    extension = 'webp';
    if (bytes.length < 30 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP' || bytes.readUInt32LE(4) + 8 !== bytes.length) bad();
    let offset = 12, hasPixels = false;
    while (offset + 8 <= bytes.length) {
      const kind = bytes.toString('ascii', offset, offset + 4), size = bytes.readUInt32LE(offset + 4), start = offset + 8;
      if (size > bytes.length - start) bad();
      if (kind === 'VP8X') {
        if (size !== 10 || (bytes[start]! & 0x02)) bad(); // No animation on the signage player.
        width = 1 + bytes.readUIntLE(start + 4, 3); height = 1 + bytes.readUIntLE(start + 7, 3);
      } else if (kind === 'VP8 ') {
        if (size < 10 || bytes[start]! & 1 || !bytes.subarray(start + 3, start + 6).equals(Buffer.from([0x9d,0x01,0x2a]))) bad();
        const w = bytes.readUInt16LE(start + 6) & 0x3fff, h = bytes.readUInt16LE(start + 8) & 0x3fff;
        if (width && (width !== w || height !== h)) bad();
        width = w; height = h; hasPixels = true;
      } else if (kind === 'VP8L') {
        if (size < 5 || bytes[start] !== 0x2f) bad();
        const packed = bytes.readUInt32LE(start + 1), w = (packed & 0x3fff) + 1, h = ((packed >>> 14) & 0x3fff) + 1;
        if ((packed >>> 29) !== 0 || (width && (width !== w || height !== h))) bad();
        width = w; height = h; hasPixels = true;
      }
      offset = start + size + (size & 1);
    }
    if (!hasPixels || offset !== bytes.length) bad();
  } else { throw new ApiError(415, 'image_type_required'); }
  if (!width || !height || width > 16384 || height > 16384 || width * height > 40_000_000) bad();
  return extension;
}

async function atomicWrite(path: string, content: string | Buffer) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temporary, 'wx', 0o600);
    try { await handle.writeFile(content); await handle.sync(); } finally { await handle.close(); }
    await rename(temporary, path);
    if (process.platform !== 'win32') {
      const directory = await open(dirname(path), 'r');
      try { await directory.sync(); } finally { await directory.close(); }
    }
  } finally { await unlink(temporary).catch(() => {}); }
}

export class PlayerStore {
  readonly uploadsDir: string;
  private file: string;
  private settings!: PlayerSettings;
  private ready: Promise<void>;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(stateDir: string, privateNow: () => number = Date.now) {
    this.uploadsDir = join(stateDir, 'uploads'); this.file = join(stateDir, 'player.json'); this.now = privateNow;
    this.ready = this.load();
    this.ready.catch(() => {}); // Requests report failures without leaking persisted data.
  }
  private now: () => number;
  private async load() {
    await mkdir(this.uploadsDir, { recursive: true, mode: 0o700 });
    try {
      const data: unknown = JSON.parse(await readFile(this.file, 'utf8'));
      if (!record(data) || !Number.isSafeInteger(data.revision) || Number(data.revision) < 0 || typeof data.updatedAt !== 'string' || !Number.isFinite(Date.parse(data.updatedAt)) || !record(data.playback)) throw new Error('invalid state');
      const slides = validateSlides(data.slides), playback = data.playback;
      // Slide kinds added after a deployment join the existing schedule at the end.
      for (const kind of ['clock', 'calendar'] as const) if (!slides.some(slide => slide.kind === kind)) slides.push(structuredClone(DEFAULT_SETTINGS.slides.find(slide => slide.kind === kind)!));
      if (!['auto', 'hold'].includes(String(playback.mode)) || !Number.isSafeInteger(playback.startedAt) || Number(playback.startedAt) < 0 || ![null, ...HELD_VARIANTS.social, ...HELD_VARIANTS.slack].includes(playback.platform as never) || (playback.slideId !== null && !slides.some(slide => slide.id === playback.slideId && slide.enabled)) || (playback.mode === 'hold' && playback.slideId === null) || (playback.mode === 'auto' && playback.platform !== null)) throw new Error('invalid state');
      if (playback.platform !== null && !slides.some(slide => slide.id === playback.slideId && variantFits(slide, playback.platform))) throw new Error('invalid state');
      await this.checkUploads(slides);
      this.settings = { revision: Number(data.revision), updatedAt: data.updatedAt, slides, playback: playback as unknown as PlayerSettings['playback'] };
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
      const timestamp = this.now();
      this.settings = { ...structuredClone(DEFAULT_SETTINGS), updatedAt: new Date(timestamp).toISOString(), playback: { mode: 'auto', slideId: null, platform: null, startedAt: timestamp } };
      await atomicWrite(this.file, JSON.stringify(this.settings));
    }
  }
  private async checkUploads(slides: SlideConfig[]) {
    for (const slide of slides) if (slide.imageUrl) {
      try { if (!(await stat(join(this.uploadsDir, slide.imageUrl.slice('/api/uploads/'.length)))).isFile()) invalid(); }
      catch { invalid(); }
    }
  }
  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(async () => { await this.ready; return operation(); });
    this.queue = result.catch(() => {}); return result;
  }
  async snapshot(): Promise<PlayerSettings> { await this.ready; await this.queue; return structuredClone(this.settings); }
  async update(body: unknown): Promise<PlayerSettings> {
    if (!record(body) || !exactKeys(body, ['revision', 'slides']) || !Number.isSafeInteger(body.revision) || Number(body.revision) < 0) invalid();
    const slides = validateSlides(body.slides);
    return this.serialize(async () => {
      if (body.revision !== this.settings.revision) throw new ApiError(409, 'revision_conflict');
      await this.checkUploads(slides);
      const changed = JSON.stringify(slides) !== JSON.stringify(this.settings.slides);
      const timestamp = this.now();
      return this.commit({ ...this.settings, slides, ...(changed ? { playback: { mode: 'auto', slideId: null, platform: null, startedAt: timestamp } as const } : {}) }, timestamp);
    });
  }
  async control(body: unknown): Promise<PlayerSettings> {
    if (!record(body) || !exactKeys(body, ['action', 'slideId', 'platform']) || (typeof body.action !== 'string' || !['show', 'resume'].includes(body.action))) throw new ApiError(400, 'invalid_control');
    return this.serialize(async () => {
      const timestamp = this.now();
      let playback: PlayerSettings['playback'];
      if (body.action === 'show') {
        const slide = this.settings.slides.find(slide => slide.id === body.slideId && slide.enabled);
        if (!slide || (body.platform !== undefined && !variantFits(slide, body.platform))) throw new ApiError(400, 'invalid_control');
        playback = { mode: 'hold', slideId: slide.id, platform: body.platform as PlayerSettings['playback']['platform'] | undefined || null, startedAt: timestamp };
      } else {
        if (body.slideId !== undefined || body.platform !== undefined) throw new ApiError(400, 'invalid_control');
        playback = { mode: 'auto', slideId: this.settings.playback.slideId, platform: null, startedAt: timestamp };
      }
      return this.commit({ ...this.settings, playback }, timestamp);
    });
  }
  private async commit(value: PlayerSettings, timestamp: number): Promise<PlayerSettings> {
    if (this.settings.revision >= Number.MAX_SAFE_INTEGER) throw new ApiError(503, 'revision_exhausted');
    const next = { ...value, revision: this.settings.revision + 1, updatedAt: new Date(timestamp).toISOString() };
    await atomicWrite(this.file, JSON.stringify(next)); this.settings = next; return structuredClone(next);
  }
  async upload(bytes: Buffer, contentType: string): Promise<string> {
    if (bytes.length > MAX_UPLOAD_BYTES) throw new ApiError(413, 'body_too_large');
    const extension = inspectImage(bytes, contentType);
    return this.serialize(async () => {
      const filename = `${randomUUID()}.${extension}`;
      await atomicWrite(join(this.uploadsDir, filename), bytes);
      return `/api/uploads/${filename}`;
    });
  }
}
