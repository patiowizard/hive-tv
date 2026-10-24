import test from 'node:test';
import assert from 'node:assert/strict';
import { slackInlineParts } from '../src/lib/slack-inline.ts';

test('Slack and Markdown bold spans preserve surrounding complete paragraphs', () => {
  assert.deepEqual(slackInlineParts('Hello *If you are around, let me know.*\n\nThen **thank you** 🎉'), [
    { text: 'Hello ', bold: false }, { text: 'If you are around, let me know.', bold: true },
    { text: '\n\nThen ', bold: false }, { text: 'thank you', bold: true }, { text: ' 🎉', bold: false },
  ]);
});

test('unmatched markers, code and HTML stay literal text', () => {
  const input = '* bullet\n`*literal*` <script>alert(1)</script>\n```\n**code**\n```';
  assert.equal(slackInlineParts(input).map(part => part.text).join(''), input);
  assert.equal(slackInlineParts(input).some(part => part.bold), false);
});
