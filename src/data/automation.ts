export interface AutomationRule {
  id: string; name: string; mediaId: string; keywords: string[]; privateText: string; link: string;
  /** Empty/absent keeps the existing text link. Nonempty opts into a URL-button test. */
  buttonLabel?: string;
  publicText: string; enabled: boolean; priority: number; startsAt: number | null; endsAt: number | null;
  activatedAt: number; updatedAt: number;
}
export interface LinkButton { title: string; url: string; }
export interface CommentEvent { id: string; accountId: string; mediaId: string; authorId: string; text: string; createdAt: number; }
export interface AutomationActivity { id: number; comment_id: string; rule_id: string; kind: string; status: string; reason: string; created_at: number; text: string; }
export interface SocialSnapshot { revision: number; paused: boolean; rules: AutomationRule[]; activity: AutomationActivity[]; lastWebhookAt: number | null; workerAt: number | null;
  /** Server send gate (HIVE_SOCIAL_SEND_ENABLED). Added by admin responses; absent from older servers. */
  sendsAllowed?: boolean; }
export interface SocialConnection { accountId: string; username: string; token: boolean; webhookConfigured: boolean; sendsAllowed: boolean; verifiedAccount: boolean; commentAccess: 'verified' | 'unverified'; subscription: 'subscribed' | 'missing' | 'unknown'; callbackUrl: string | null; issue: string; }
