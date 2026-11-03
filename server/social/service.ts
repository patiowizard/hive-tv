import { createHmac, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../player.ts';
import { InstagramClient, MetaError } from './meta.ts';
import { SocialStore, WEEK } from './store.ts';
import type { CommentEvent } from '../../src/data/automation.ts';

export function validSignature(raw: Buffer, signature: string | undefined, secret: string) {
  if (!secret || !signature || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7),'hex'));
}
export function parseEvents(body: any, accountId: string, now: number): CommentEvent[] {
  if (body?.object !== 'instagram' || !Array.isArray(body.entry) || body.entry.length > 100) throw new ApiError(400, 'invalid_webhook');
  const events: CommentEvent[] = [];
  for (const entry of body.entry) {
    if (String(entry.id) !== accountId) throw new ApiError(403, 'foreign_account');
    if (!Array.isArray(entry.changes)) continue;
    for (const change of entry.changes) {
      if (change.field !== 'comments') continue;
      const v = change.value;
      if (!v || v.parent_id || v.from?.id === accountId || v.media?.media_product_type === 'LIVE') continue;
      const id = String(v.id || ''), mediaId = String(v.media?.id || ''), authorId = String(v.from?.id || '');
      if (![id,mediaId,authorId].every(x => /^\d{1,40}$/.test(x)) || typeof v.text !== 'string' || v.text.length > 10000) continue;
      events.push({ id, accountId, mediaId, authorId, text: v.text, createdAt: now });
      if (events.length > 500) throw new ApiError(400, 'too_many_events');
    }
  }
  return events;
}
export class SocialService {
  store: SocialStore; client: InstagramClient; nextAttemptAt = 0; lastPruneAt = 0; running = false; stopped = false; timer?: ReturnType<typeof setInterval>;
  constructor(store: SocialStore, client: InstagramClient) { this.store = store; this.client = client; }
  start() { this.timer = setInterval(() => { void this.tick(); },2000); this.timer.unref(); }
  stop() { this.stopped = true; clearInterval(this.timer); }
  async close() { this.stop(); while(this.running) await new Promise(resolve => setTimeout(resolve,20)); this.store.close(); }
  async tick() {
    if (this.running || this.stopped || this.store.now() < this.nextAttemptAt) return;
    this.running = true;
    try {
      const s = this.store, db = s.db, now = s.now();
      db.prepare('UPDATE config SET worker=? WHERE id=1').run(now);
      if (now-this.lastPruneAt > 3600_000) { s.prune(); this.lastPruneAt=now; }
      // Draft-only installations never query comment data or make send calls.
      if (!this.client.config.sendsAllowed || s.snapshot().paused || !this.client.accountId() || !this.client.webhookSecret() || !this.client.config.verifyToken) return;
      const me = await this.client.identity();
      if (me.id !== this.client.accountId() || ![me.id,me.user_id].includes(this.client.webhookAccountId())) return;
      for (const row of db.prepare("SELECT * FROM inbox WHERE status='pending' AND next_at<=? ORDER BY received LIMIT 10").all(now) as any[]) {
        if (this.stopped || s.snapshot().paused) break;
        const original: CommentEvent = JSON.parse(row.body);
        if (original.accountId !== this.client.webhookAccountId() || original.createdAt < (this.client.unified()?.connectedAt || 0)) {
          db.prepare("UPDATE inbox SET status='done' WHERE id=?").run(row.id); continue;
        }
        try {
          const current = await this.client.comment(original.id);
          const createdAt = Date.parse(current.timestamp);
          const e = { ...original, text: String(current.text || ''), authorId: String(current.from?.id || ''), createdAt };
          let reason = '';
          if (current.parent_id || (me.username && current.from?.username === me.username) || e.authorId === me.id || e.authorId !== original.authorId) reason = 'Reply or account mismatch';
          else if (!Number.isFinite(createdAt) || now-createdAt >= WEEK || createdAt > now+60000) reason = 'Comment outside eligibility window';
          else if (String(current.media?.id || current.media || '') !== original.mediaId || !await this.client.ownedMedia(e.mediaId)) reason = 'Media ownership could not be verified';
          const rule = reason ? undefined : s.choose(e);
          s.transaction(() => {
            if (rule) s.queue(e,rule);
            else db.prepare("INSERT OR IGNORE INTO actions(comment_id,rule_id,author_id,kind,status,reason,created_at,next_at,payload) VALUES(?,'',?,'private','skipped',?,?,?,'{}')").run(e.id,e.authorId,reason || 'No active matching rule',now,now);
            db.prepare("UPDATE inbox SET status='done' WHERE id=?").run(row.id);
          });
        } catch(error) {
          if (error instanceof MetaError && (error.status === 404 || (error.status === 400 && error.code === 100))) db.prepare("UPDATE inbox SET status='done' WHERE id=?").run(row.id);
          else if (error instanceof MetaError && (error.status===401 || error.status===403 || [10,190,200].includes(error.code))) throw error;
          else {
            const attempts = row.attempts+1;
            if (attempts >= 5) {
              s.transaction(() => {
                db.prepare("UPDATE inbox SET status='done',attempts=? WHERE id=?").run(attempts,row.id);
                db.prepare("INSERT OR IGNORE INTO actions(comment_id,rule_id,author_id,kind,status,reason,created_at,next_at,payload) VALUES(?,'',?,'private','failed','Could not verify comment after five attempts; no message sent.',?,?,'{}')").run(original.id,original.authorId,now,now);
              });
            } else db.prepare('UPDATE inbox SET attempts=?,next_at=? WHERE id=?').run(attempts,now+60000*2**(attempts-1),row.id);
            if (error instanceof MetaError && error.status===429) { this.nextAttemptAt=now+60000; break; }
          }
        }
      }
      for (const a of db.prepare("SELECT * FROM actions WHERE status='queued' AND next_at<=? ORDER BY id LIMIT 10").all(now) as any[]) {
        if (this.stopped || s.snapshot().paused) break;
        const payload = JSON.parse(a.payload), e: CommentEvent = payload.event;
        const rule = s.rules().find(r => r.id === a.rule_id);
        if (e.accountId !== this.client.webhookAccountId() || e.createdAt < (this.client.unified()?.connectedAt || 0) || !rule?.enabled || rule.updatedAt !== payload.ruleUpdated || now-e.createdAt >= WEEK || (rule.endsAt && now>=rule.endsAt)) {
          db.prepare("UPDATE actions SET status='skipped',reason='Rule, account connection or eligibility changed' WHERE id=?").run(a.id); continue;
        }
        if (a.kind === 'public') {
          const dm = db.prepare("SELECT status FROM actions WHERE comment_id=? AND kind='private'").get(a.comment_id) as any;
          if (dm?.status !== 'sent') {
            if (dm && ['failed','unknown','skipped'].includes(dm.status)) db.prepare("UPDATE actions SET status='skipped',reason='Private delivery was not confirmed' WHERE id=?").run(a.id);
            continue;
          }
        }
        // Claim synchronously before awaiting Meta. Recovery treats 'sending' as unknown.
        db.prepare("UPDATE actions SET status='sending',attempts=attempts+1 WHERE id=? AND status='queued'").run(a.id);
        try {
          const result = await this.client.send(a.kind,a.comment_id,payload.message,payload.button);
          const id = result.message_id || result.id;
          if (typeof id !== 'string') throw new Error('unconfirmed_delivery');
          db.prepare("UPDATE actions SET status='sent',meta_id=?,reason='' WHERE id=?").run(id,a.id);
        } catch(error) {
          if (error instanceof MetaError && error.status === 429 && a.attempts < 4) {
            db.prepare("UPDATE actions SET status='queued',reason='Rate limited; retry scheduled',next_at=? WHERE id=?").run(now+60000*2**a.attempts,a.id); break;
          }
          const definite = error instanceof MetaError && error.status >=400 && error.status <500;
          db.prepare('UPDATE actions SET status=?,reason=? WHERE id=?').run(definite ? 'failed' : 'unknown',definite ? 'Instagram rejected delivery; check account permissions or comment eligibility.' : 'Delivery outcome unknown. Check Instagram before taking further action.',a.id);
          if (error instanceof MetaError && (error.status === 401 || error.status === 403 || [10,190,200].includes(error.code))) {
            db.exec('UPDATE config SET paused=1,revision=revision+1 WHERE id=1'); break;
          }
        }
      }
    } catch(error) {
      this.nextAttemptAt = this.store.now()+60000;
      // Token/permission failures stop dispatch without leaking upstream bodies or credentials.
      if (error instanceof MetaError && (error.status===401 || error.status===403 || [10,190,200].includes(error.code))) this.store.db.exec('UPDATE config SET paused=1,revision=revision+1 WHERE id=1');
    } finally { this.running = false; }
  }
}
