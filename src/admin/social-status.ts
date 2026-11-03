import type { AutomationActivity, AutomationRule } from '../data/automation.ts';

export type Tone = 'live' | 'paused' | 'off';
export interface Delivery { tone: Tone; title: string; detail: string; canGoLive: boolean; blocker: string }

/**
 * Three separate switches decide whether anything is sent: the Instagram connection, the server send
 * gate (deployment config, not editable here) and the global pause. Every one must allow delivery.
 */
export function deliveryStatus({ connected, sendsAllowed, paused }: { connected: boolean | null; sendsAllowed: boolean | undefined; paused: boolean }): Delivery {
  if (connected === false) return { tone: 'off', title: 'Instagram isn’t connected', detail: 'Connect @hive.purdue before any automation can reply.', canGoLive: false, blocker: 'Connect Instagram first.' };
  if (sendsAllowed !== true) return { tone: 'off', title: 'Sending is off on the server', detail: sendsAllowed === undefined
    ? 'The server didn’t report its send switch, so treat sending as off.'
    : `Nothing sends while the server’s send switch is off, even for automations that are on.${paused ? ' Delivery is also paused here.' : ''} Turning it on is a server setting, not a switch on this page.`,
  canGoLive: false, blocker: 'The server’s send switch is off.' };
  if (paused) return { tone: 'paused', title: 'Paused', detail: 'Nothing sends. Comments that arrive while paused wait for up to seven days, and matching ones are answered when you go live.', canGoLive: connected === true, blocker: connected === true ? '' : 'Checking the Instagram connection…' };
  return { tone: 'live', title: 'Live', detail: 'Automations that are on reply to new matching comments.', canGoLive: false, blocker: '' };
}

export interface RuleStatus { label: string; tone: Tone; detail: string }
export function ruleStatus(rule: AutomationRule, now: number, live: boolean): RuleStatus {
  if (!rule.enabled) return { label: 'Off', tone: 'off', detail: 'Not replying to comments.' };
  if (rule.endsAt && now >= rule.endsAt) return { label: 'Ended', tone: 'off', detail: `Stopped ${when(rule.endsAt, now)}. Edit it to choose a new end date.` };
  if (rule.startsAt && now < rule.startsAt) return { label: 'Scheduled', tone: 'paused', detail: `Starts ${when(rule.startsAt, now)}.` };
  if (!live) return { label: 'On, waiting', tone: 'paused', detail: 'Replies once delivery is live.' };
  return { label: 'Replying', tone: 'live', detail: 'Answers new comments with this keyword.' };
}

export const parseKeywords = (text: string) => [...new Set(text.split(',').map(k => k.trim()).filter(Boolean))];

export interface DraftIssue { field: 'post' | 'keywords' | 'message' | 'link' | 'button' | 'public' | 'name'; text: string }
/** Friendly early feedback. The server still validates every save. */
export function draftIssues(rule: Pick<AutomationRule, 'mediaId' | 'privateText' | 'link' | 'buttonLabel' | 'publicText' | 'name'>, keywordText: string): DraftIssue[] {
  const issues: DraftIssue[] = [], keywords = parseKeywords(keywordText);
  if (!/^\d{1,40}$/.test(rule.mediaId.trim())) issues.push({ field: 'post', text: 'Choose the post this automation watches.' });
  if (!keywords.length) issues.push({ field: 'keywords', text: 'Add the word people will comment.' });
  else if (keywords.length > 20 || keywords.some(k => k.length > 80)) issues.push({ field: 'keywords', text: 'Use up to 20 keywords, each under 80 characters.' });
  if (!rule.privateText.trim()) issues.push({ field: 'message', text: 'Write the private message.' });
  const link = rule.link.trim();
  if (link) {
    let ok = false;
    try { const url = new URL(link); ok = url.protocol === 'https:' && !url.username && !url.password; } catch { /* reported below */ }
    if (!ok) issues.push({ field: 'link', text: 'Use a full link that starts with https://' });
  }
  if (rule.buttonLabel) {
    if (!rule.buttonLabel.trim() || [...rule.buttonLabel.trim()].length > 20) issues.push({ field: 'button', text: 'Use a button label of 1–20 characters.' });
    if (!link) issues.push({ field: 'link', text: 'Add the HTTPS link the button opens.' });
    if (rule.privateText.trim().length > 640) issues.push({ field: 'message', text: 'Button messages must stay under 640 characters.' });
  } else if ((rule.privateText.trim() + '\n' + link).length > 1000) issues.push({ field: 'message', text: 'The message and link together must stay under 1,000 characters.' });
  if (rule.publicText.length > 500) issues.push({ field: 'public', text: 'Keep the public reply under 500 characters.' });
  if (rule.name.length > 100) issues.push({ field: 'name', text: 'Keep the name under 100 characters.' });
  return issues;
}

/** Rules need a name on the server; operators shouldn't have to invent one. */
export function defaultName(keywords: string[], caption: string) {
  const subject = caption.replace(/\s+/g, ' ').trim().slice(0, 48);
  return `“${keywords[0] || 'keyword'}”${subject ? ` on ${subject}` : ''}`.slice(0, 100);
}

const STATUS: Record<string, { label: string; tone: Tone; detail: string }> = {
  sent: { label: 'Sent', tone: 'live', detail: 'Instagram confirmed it.' },
  queued: { label: 'Waiting', tone: 'paused', detail: 'Sends when delivery is live.' },
  sending: { label: 'Sending', tone: 'paused', detail: 'Waiting for Instagram to confirm.' },
  unknown: { label: 'Check Instagram', tone: 'off', detail: 'Delivery wasn’t confirmed. Look in the inbox before doing anything else; it is never retried automatically.' },
  failed: { label: 'Not sent', tone: 'off', detail: 'Instagram didn’t accept it.' },
  skipped: { label: 'Skipped', tone: 'off', detail: 'Nothing was sent.' },
  simulated: { label: 'Test', tone: 'paused', detail: 'Nothing was sent.' },
};
const KIND: Record<string, string> = { private: 'Private message', public: 'Public reply', 'dry run': 'Test comment' };
export const isUnmatched = (a: AutomationActivity) => a.kind === 'private' && a.status === 'skipped' && !a.rule_id;
export function activityView(a: AutomationActivity, rules: AutomationRule[]) {
  const status = STATUS[a.status] || { label: a.status, tone: 'off' as Tone, detail: '' };
  const rule = rules.find(r => r.id === a.rule_id);
  return { kind: KIND[a.kind] || a.kind, ...status, detail: a.reason || status.detail, rule: rule ? `“${rule.keywords[0] || rule.name}”` : '' };
}

export const mediaKind = (type: string) => ({ IMAGE: 'Photo', VIDEO: 'Reel', CAROUSEL_ALBUM: 'Carousel' } as Record<string, string>)[type] || 'Post';

export function when(at: number, now = Date.now()) {
  const date = new Date(at), today = new Date(now);
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (date.toDateString() === today.toDateString()) return `today at ${time}`;
  return `${date.toLocaleDateString([], { month: 'short', day: 'numeric', ...(date.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) })} at ${time}`;
}
