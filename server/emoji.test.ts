import test from 'node:test';
import assert from 'node:assert/strict';
import { renderEmoji } from './emoji.ts';

test('Slack shortcodes render Unicode, aliases, flags, joined emoji and skin tones', () => {
  assert.equal(renderEmoji(':tada: :rocket: :fire: :+1: :thumbsup::skin-tone-3:'), '🎉 🚀 🔥 👍 👍🏼');
  assert.equal(renderEmoji(':us: :female-technologist::skin-tone-4:'), '🇺🇸 👩🏽‍💻');
});

test('existing Unicode, unknown custom emoji and literal code are preserved', () => {
  assert.equal(renderEmoji('🎉 :hive_custom: `:fire:`\n```\n:tada:\n``` :wave:'), '🎉 :hive_custom: `:fire:`\n```\n:tada:\n``` 👋');
  assert.equal(renderEmoji('12:30 https://example.com plain text'), '12:30 https://example.com plain text');
  assert.equal(renderEmoji(':constructor: :toString:'), ':constructor: :toString:');
});
