import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activityView, defaultName, deliveryStatus, draftIssues, isUnmatched, parseKeywords, ruleStatus } from '../src/admin/social-status.ts';
import { privateMessage } from '../src/lib/automation.ts';
import { SocialStore } from '../server/social/store.ts';
import type { AutomationActivity, AutomationRule } from '../src/data/automation.ts';

const NOW = 1_800_000_000_000;
const rule = (patch: Partial<AutomationRule> = {}): AutomationRule => ({ id: 'r1', name: 'Drive', mediaId: '17913162822556125', keywords: ['drive'], privateText: 'Welcome to test drive! Here’s the link:',
  link: 'https://docs.google.com/forms/d/e/x/viewform', publicText: 'Sent, check your DMs!', enabled: true, priority: 0, startsAt: null, endsAt: null, activatedAt: NOW - 1, updatedAt: NOW - 1, ...patch });

test('the server send gate outranks the global pause: nothing reads as live or can go live while it is off', () => {
  for (const paused of [true, false]) {
    const d = deliveryStatus({ connected: true, sendsAllowed: false, paused });
    assert.equal(d.tone, 'off'); assert.equal(d.canGoLive, false); assert.match(d.title, /server/i);
  }
  assert.equal(deliveryStatus({ connected: true, sendsAllowed: undefined, paused: false }).tone, 'off', 'an unreported gate is treated as off');
  assert.equal(deliveryStatus({ connected: false, sendsAllowed: true, paused: true }).canGoLive, false);
  assert.equal(deliveryStatus({ connected: null, sendsAllowed: true, paused: true }).canGoLive, false, 'wait for the connection check');
  const paused = deliveryStatus({ connected: true, sendsAllowed: true, paused: true });
  assert.equal(paused.tone, 'paused'); assert.equal(paused.canGoLive, true);
  assert.equal(deliveryStatus({ connected: true, sendsAllowed: true, paused: false }).tone, 'live');
});

test('an enabled rule only says it is replying when delivery is live and its dates allow it', () => {
  assert.equal(ruleStatus(rule(), NOW, false).label, 'On, waiting');
  assert.equal(ruleStatus(rule(), NOW, true).label, 'Replying');
  assert.equal(ruleStatus(rule({ enabled: false }), NOW, true).label, 'Off');
  // The live test rule's end date passed while it stayed enabled.
  assert.equal(ruleStatus(rule({ endsAt: NOW - 60_000 }), NOW, true).label, 'Ended');
  assert.equal(ruleStatus(rule({ startsAt: NOW + 3_600_000 }), NOW, true).label, 'Scheduled');
});

test('draft checks require a post, keyword and message and reject non-HTTPS or credentialed links', () => {
  assert.deepEqual(draftIssues(rule(), 'drive, test drive'), []);
  assert.deepEqual(draftIssues(rule({ mediaId: '', privateText: ' ' }), ' , ').map(i => i.field).sort(), ['keywords', 'message', 'post']);
  for (const link of ['http://example.com', 'https://user:pass@example.com', 'docs.google.com/forms', 'javascript:alert(1)'])
    assert.deepEqual(draftIssues(rule({ link }), 'drive').map(i => i.field), ['link'], link);
  assert.deepEqual(draftIssues(rule({ privateText: 'x'.repeat(800), link: 'https://e.com/' + 'y'.repeat(300) }), 'drive').map(i => i.field), ['message']);
  assert.deepEqual(parseKeywords(' drive,, test drive ,drive'), ['drive', 'test drive']);
  assert.ok(defaultName(['drive'], 'Test drive night is back '.repeat(10)).length <= 100);
  assert.deepEqual(draftIssues(rule({buttonLabel:'Test Drive Signup'}),'drive'),[]);
  assert.deepEqual(draftIssues(rule({buttonLabel:'Open',link:''}),'drive').map(i=>i.field),['link']);
  assert.deepEqual(draftIssues(rule({buttonLabel:'x'.repeat(21)}),'drive').map(i=>i.field),['button']);
  assert.deepEqual(draftIssues(rule({buttonLabel:'Open',privateText:'x'.repeat(641)}),'drive').map(i=>i.field),['message']);
});

test('the editor preview is exactly the private message the server queues', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hive-social-preview-'));
  const store = new SocialStore(dir, () => NOW);
  try {
    const input = rule({ id: '' });
    const saved = store.save({ revision: 0, rule: input }).rules[0]!;
    store.queue({ id: '900', accountId: '1', mediaId: saved.mediaId, authorId: '2', text: 'drive', createdAt: NOW }, saved);
    const rows = store.db.prepare("SELECT kind,payload FROM actions ORDER BY kind").all() as { kind: string; payload: string }[];
    assert.equal(JSON.parse(rows.find(r => r.kind === 'private')!.payload).message, privateMessage(input));
    assert.equal(JSON.parse(rows.find(r => r.kind === 'public')!.payload).message, input.publicText);
    assert.equal(store.simulate(saved.mediaId, 'Drive please').privateText, privateMessage(input));
  } finally { store.close(); await rm(dir, { recursive: true, force: true }); }
});

test('activity separates unmatched comments and never presents an unconfirmed send as sent', () => {
  const a = (patch: Partial<AutomationActivity>): AutomationActivity => ({ id: 1, comment_id: '900', rule_id: 'r1', kind: 'private', status: 'sent', reason: '', created_at: NOW, text: '', ...patch });
  assert.equal(isUnmatched(a({ rule_id: '', status: 'skipped', reason: 'No active matching rule' })), true);
  assert.equal(isUnmatched(a({ status: 'skipped' })), false);
  const unknown = activityView(a({ status: 'unknown' }), [rule()]);
  assert.equal(unknown.label, 'Check Instagram'); assert.notEqual(unknown.tone, 'live');
  assert.equal(activityView(a({}), [rule()]).rule, '“drive”');
});
