import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { SocialConnection } from '../../src/data/automation.ts';
import type { LinkButton } from '../../src/data/automation.ts';
import { instagramMessage } from '../../src/lib/automation.ts';
import { readUnified, UNIFIED_WEBHOOK } from './unified.ts';
import type { UnifiedConfig } from './unified.ts';

export interface SocialConfig { accountId: string; webhookAccountId?: string; appSecret: string; verifyToken: string; sendsAllowed: boolean; version: string; unified?: UnifiedConfig; }
export class MetaError extends Error {
  status: number; code: number;
  constructor(status: number, code = 0) { super('instagram_request_failed'); this.status = status; this.code = code; }
}
export class InstagramClient {
  config: SocialConfig; stateDir: string; request: typeof fetch;
  constructor(config: SocialConfig, stateDir: string, request = fetch) { this.config = config; this.stateDir = stateDir; this.request = request; }
  unified() { return readUnified(this.stateDir, this.config.unified); }
  accountId() { return this.unified()?.accountId || this.config.accountId; }
  webhookAccountId() { return this.unified()?.accountId || this.config.webhookAccountId || this.config.accountId; }
  webhookSecret() { return this.unified() ? this.config.unified!.appSecret : this.config.appSecret; }
  async identity() { return this.call(this.unified() ? `${this.accountId()}?fields=id,username` : 'me?fields=id,user_id,username'); }
  async call(path: string, body?: object, timeoutMs = 15_000): Promise<any> {
    // The existing media worker is the only token-refresh owner. Always read its latest atomic token file.
    let token: string; const unified = this.unified();
    try { token = unified?.token || (await readFile(join(this.stateDir, 'ig_token'), 'utf8')).trim(); } catch { throw new MetaError(401); }
    if (!token) throw new MetaError(401);
    const res = await this.request(`https://${unified ? 'graph.facebook.com' : 'graph.instagram.com'}/${this.config.version}/${path}`, {
      method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new MetaError(res.status, Number(data.error?.code) || 0);
    return data;
  }
  async connection(origin: string | null): Promise<SocialConnection> {
    const result: SocialConnection = { accountId: '', username: '', token: false, webhookConfigured: false, sendsAllowed: this.config.sendsAllowed,
      verifiedAccount: false, commentAccess: 'unverified', subscription: 'unknown', callbackUrl: origin ? `${origin}/api/webhooks/instagram` : null, issue: '' };
    try {
      result.accountId = this.accountId();
      result.webhookConfigured = !!(this.webhookSecret() && this.config.verifyToken && result.accountId);
      result.callbackUrl = origin ? origin + (this.unified() ? UNIFIED_WEBHOOK : '/api/webhooks/instagram') : null;
      const me = await this.identity(); result.token = true; result.username = String(me.username || '');
      result.verifiedAccount = me.id === result.accountId && [me.id,me.user_id].includes(this.webhookAccountId());
      if (!result.verifiedAccount) result.issue = 'Configure the connected HIVE account ID before enabling delivery.';
      try {
        const media = await this.call(`${this.unified() ? this.accountId() : 'me'}/media?fields=id&limit=5`,undefined,5000);
        for (const m of media.data || []) {
          const comments = await this.call(`${m.id}/comments?fields=id&limit=1`,undefined,5000);
          if (comments.data?.length) { result.commentAccess='verified'; break; }
        }
        if (result.commentAccess !== 'verified') result.issue = 'Meta returned no comment records. Endpoint reachability does not verify comment visibility.';
      } catch { result.issue = 'Comment access could not be verified. Reauthorize with Instagram comment-management permission.'; }
      if (result.verifiedAccount) {
        try { const sub = await this.call(`${result.accountId}/subscribed_apps`,undefined,5000); result.subscription = sub.data?.some((s: any) => (!this.unified() || String(s.app_id || s.id) === this.config.unified!.appId) && s.subscribed_fields?.includes('comments')) ? 'subscribed' : 'missing'; }
        catch { result.issue = 'Could not verify comments subscription. Check Meta app permissions and account subscription.'; }
      }
    } catch { result.issue = 'Instagram connection unavailable. Reauthorize the existing Instagram Login app and save its token privately.'; }
    return result;
  }
  async media() {
    const data = await this.call(`${this.unified() ? this.accountId() : 'me'}/media?fields=id,caption,permalink,media_type,timestamp&limit=50`);
    return (data.data || []).map((m: any) => ({ id: String(m.id), caption: String(m.caption || '').slice(0, 180), permalink: String(m.permalink || ''), mediaType: String(m.media_type || '') }));
  }
  async ownedMedia(id: string) { const data = await this.call(`${id}?fields=id,owner`); return String(data.owner?.id || data.owner || '') === this.accountId(); }
  async comment(id: string) { return this.call(`${id}?fields=id,text,from,timestamp,parent_id,media`); }
  async send(kind: string, commentId: string, message: string, button?: LinkButton) {
    return kind === 'private' ? this.call(`${this.accountId()}/messages`, { recipient: { comment_id: commentId }, message: instagramMessage(message, button) }) : this.call(`${commentId}/replies`, { message });
  }
}
