import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../player.ts';
import type { AutomationRule, CommentEvent, SocialSnapshot } from '../../src/data/automation.ts';
import { matches, privateMessage, privateButton } from '../../src/lib/automation.ts';

export { matches };

export const WEEK = 7 * 86400_000;
export function validateRule(input: any, previous: AutomationRule | undefined, now: number): AutomationRule {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ApiError(400, 'invalid_rule');
  const str = (key: string, max: number, required = false) => { const s = input[key]; if (typeof s !== 'string' || s.length > max || (required && !s.trim())) throw new ApiError(400, 'invalid_rule'); return s.trim(); };
  const name = str('name', 100, true), mediaId = str('mediaId', 40, true), privateText = str('privateText', 800, true), link = str('link', 500), publicText = str('publicText', 500);
  const buttonLabel = input.buttonLabel === undefined ? previous?.buttonLabel || '' : str('buttonLabel', 40);
  if (buttonLabel && (!link || [...buttonLabel].length > 20 || privateText.length > 640)) throw new ApiError(400, 'invalid_button_message');
  if (!/^\d+$/.test(mediaId) || typeof input.enabled !== 'boolean' || !Number.isInteger(input.priority) || input.priority < 0 || input.priority > 100) throw new ApiError(400, 'invalid_rule');
  if (link) { try { const u = new URL(link); if (u.protocol !== 'https:' || u.username || u.password) throw 0; } catch { throw new ApiError(400, 'https_link_required'); } }
  if (!buttonLabel && (privateText + '\n' + link).length > 1000) throw new ApiError(400, 'message_too_long');
  if (!Array.isArray(input.keywords) || !input.keywords.length || input.keywords.length > 20 || input.keywords.some((k: unknown) => typeof k !== 'string' || !k.trim() || k.length > 80)) throw new ApiError(400, 'invalid_keywords');
  const keywords = [...new Set<string>(input.keywords.map((k: string) => k.trim()))];
  for (const key of ['startsAt', 'endsAt']) if (input[key] !== null && (!Number.isSafeInteger(input[key]) || input[key] < 0)) throw new ApiError(400, 'invalid_dates');
  if (input.startsAt !== null && input.endsAt !== null && input.startsAt >= input.endsAt) throw new ApiError(400, 'invalid_dates');
  return { id: previous?.id || randomUUID(), name, mediaId, keywords, privateText, link, buttonLabel, publicText, enabled: input.enabled, priority: input.priority, startsAt: input.startsAt, endsAt: input.endsAt,
    activatedAt: input.enabled && !previous?.enabled ? now : previous?.activatedAt || now, updatedAt: now };
}
export class SocialStore {
  db: DatabaseSync; now: () => number;
  constructor(dir: string, now = Date.now) {
    mkdirSync(dir, { recursive: true, mode: 0o700 }); const file = join(dir, 'automations.sqlite'); this.db = new DatabaseSync(file); chmodSync(file, 0o600); this.now = now;
    const version = (this.db.prepare('PRAGMA user_version').get() as any).user_version;
    if (version > 2) { this.db.close(); throw new Error('Unsupported social database version'); }
    this.db.exec(`PRAGMA journal_mode=DELETE; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS config (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL DEFAULT 0, paused INTEGER NOT NULL DEFAULT 1, webhook INTEGER, worker INTEGER);
      INSERT OR IGNORE INTO config(id) VALUES(1);
      CREATE TABLE IF NOT EXISTS rules (id TEXT PRIMARY KEY, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS inbox (id TEXT PRIMARY KEY, body TEXT NOT NULL, received INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS actions (id INTEGER PRIMARY KEY, comment_id TEXT NOT NULL, rule_id TEXT NOT NULL, author_id TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, next_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, payload TEXT NOT NULL, meta_id TEXT, UNIQUE(comment_id,kind));
      CREATE TABLE IF NOT EXISTS simulations (id INTEGER PRIMARY KEY, text TEXT NOT NULL, reason TEXT NOT NULL, created_at INTEGER NOT NULL);
      `);
    const columns = this.db.prepare("PRAGMA table_info(inbox)").all() as any[];
    if (!columns.some(c => c.name === 'attempts')) this.db.exec('ALTER TABLE inbox ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0; ALTER TABLE inbox ADD COLUMN next_at INTEGER NOT NULL DEFAULT 0;');
    this.db.exec('PRAGMA user_version=2;');
    // A crash could have occurred after Meta accepted the request. Never automatically resend.
    this.db.prepare("UPDATE actions SET status='unknown',reason='Server restarted during delivery; verify in Instagram.' WHERE status='sending'").run();
  }
  rules(): AutomationRule[] { return (this.db.prepare('SELECT body FROM rules').all() as any[]).map(r => JSON.parse(r.body)).sort((a,b) => b.priority-a.priority || a.id.localeCompare(b.id)); }
  snapshot(): SocialSnapshot {
    const c = this.db.prepare('SELECT * FROM config WHERE id=1').get() as any;
    const activity = this.db.prepare(`SELECT id,comment_id,rule_id,kind,status,reason,created_at,'' AS text FROM actions UNION ALL SELECT -id,'','','dry run','simulated',reason,created_at,text FROM simulations ORDER BY created_at DESC,id DESC LIMIT 100`).all() as any[];
    return { revision: c.revision, paused: !!c.paused, lastWebhookAt: c.webhook, workerAt: c.worker, rules: this.rules(), activity };
  }
  transaction<T>(fn: () => T): T { this.db.exec('BEGIN IMMEDIATE'); try { const out = fn(); this.db.exec('COMMIT'); return out; } catch(e) { this.db.exec('ROLLBACK'); throw e; } }
  change(revision: number, work: () => void) { return this.transaction(() => { const c = this.snapshot(); if (revision !== c.revision) throw new ApiError(409, 'social_revision_conflict'); work(); this.db.exec('UPDATE config SET revision=revision+1 WHERE id=1'); return this.snapshot(); }); }
  save(input: any) {
    return this.change(input?.revision, () => {
      const previous = this.rules().find(r => r.id === input.rule?.id);
      if (input.rule?.id && !previous) throw new ApiError(404, 'rule_not_found');
      if (!previous && this.rules().length >= 100) throw new ApiError(400, 'rule_limit');
      const rule = validateRule(input.rule, previous, this.now());
      this.db.prepare('INSERT INTO rules VALUES(?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(rule.id, JSON.stringify(rule));
      // Editing invalidates queued payloads; no old copy is sent after a save.
      this.db.prepare("UPDATE actions SET status='skipped',reason='Rule changed before delivery' WHERE rule_id=? AND status='queued'").run(rule.id);
    });
  }
  pause(revision: number, paused: boolean) { return this.change(revision, () => this.db.prepare('UPDATE config SET paused=? WHERE id=1').run(Number(paused))); }
  ingest(events: CommentEvent[]) { this.transaction(() => { for (const e of events) this.db.prepare('INSERT OR IGNORE INTO inbox(id,body,received) VALUES(?,?,?)').run(e.id, JSON.stringify(e), this.now()); this.db.prepare('UPDATE config SET webhook=? WHERE id=1').run(this.now()); }); }
  choose(e: CommentEvent, drafts = false) { return this.rules().find(r => (drafts || r.enabled) && r.mediaId === e.mediaId && (drafts || e.createdAt >= r.activatedAt) && (!r.startsAt || e.createdAt >= r.startsAt) && (!r.endsAt || this.now() < r.endsAt) && matches(e.text,r.keywords)); }
  simulate(mediaId: string, text: string) {
    const rule = this.choose({ id: 'simulation', accountId: '', authorId: '', mediaId, text, createdAt: this.now() }, true);
    const result = rule ? { matched: true, rule: rule.name, privateText: privateMessage(rule), button: privateButton(rule), publicText: rule.publicText } : { matched: false };
    this.db.prepare('INSERT INTO simulations(text,reason,created_at) VALUES(?,?,?)').run(text, rule ? `Would match ${rule.name}. Delivery remains subject to activation, pause, eligibility and deduplication.` : 'No matching rule',this.now()); return result;
  }
  queue(e: CommentEvent, r: AutomationRule) {
    if (this.db.prepare("SELECT id FROM actions WHERE rule_id=? AND author_id=? AND kind='private' AND status IN ('queued','sending','sent','unknown')").get(r.id,e.authorId)) return;
    const insert = this.db.prepare('INSERT OR IGNORE INTO actions(comment_id,rule_id,author_id,kind,status,created_at,next_at,payload) VALUES(?,?,?,?,?,?,?,?)');
    for (const [kind,message] of [['private',privateMessage(r)],['public',r.publicText]]) if (message) insert.run(e.id,r.id,e.authorId,kind!,'queued',this.now(),this.now(),JSON.stringify({event:e,message,...(kind === 'private' && privateButton(r) ? {button:privateButton(r)} : {}),ruleUpdated:r.updatedAt}));
  }
  prune() {
    const cutoff = this.now()-30*86400_000;
    this.db.prepare("UPDATE inbox SET status='done' WHERE received<?").run(this.now()-WEEK);
    this.db.prepare("UPDATE actions SET status='skipped',reason='Delivery expired during pause' WHERE created_at<? AND status='queued'").run(this.now()-WEEK);
    this.db.prepare('DELETE FROM simulations WHERE created_at<?').run(cutoff);
    // Deduplication records keep IDs; remove message/comment bodies after retention.
    this.db.prepare("UPDATE actions SET payload='{}',reason='' WHERE created_at<? AND status NOT IN ('queued','sending')").run(cutoff);
    this.db.prepare("DELETE FROM inbox WHERE received<? AND status='done'").run(cutoff);
  }
  close() { this.db.close(); }
}
