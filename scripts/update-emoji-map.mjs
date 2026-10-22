// Compact, local Unicode mapping from the dataset Slack documents using.
// Pinned source: https://github.com/iamcal/emoji-data (MIT data; no images).
import { mkdir, writeFile } from 'node:fs/promises';

const commit = '13ee711e222ea17fe537bfea953c687866f16411';
const root = new URL('../server/vendor/', import.meta.url);
const get = async file => {
  const response = await fetch(`https://raw.githubusercontent.com/iamcal/emoji-data/${commit}/${file}`);
  if (!response.ok) throw new Error(`Emoji data fetch failed: ${file}`);
  return response.text();
};
const [source, license] = await Promise.all([get('emoji.json'), get('LICENSE')]);
const mapping = {};
const unicode = unified => String.fromCodePoint(...unified.split('-').map(hex => Number.parseInt(hex, 16)));
for (const emoji of JSON.parse(source)) {
  for (const alias of emoji.short_names) {
    mapping[alias] = unicode(emoji.unified);
    for (let tone = 2; tone <= 6; tone++) {
      const variation = emoji.skin_variations?.[(0x1f3f9 + tone).toString(16).toUpperCase()];
      if (variation) mapping[`${alias}::skin-tone-${tone}`] = unicode(variation.unified);
    }
  }
}
await mkdir(root, { recursive: true });
await writeFile(new URL('emoji-map.json', root), JSON.stringify(mapping) + '\n');
await writeFile(new URL('LICENSE-emoji-data.txt', root), license);
await writeFile(new URL('README.md', root), `# Emoji shortcode data\n\nLocal shortcode-to-Unicode mapping, including aliases and supported skin-tone variants. No vendor emoji images are included.\n\nSource: https://github.com/iamcal/emoji-data/tree/${commit}\n\nRegenerate with \`node scripts/update-emoji-map.mjs\`. The data is MIT-licensed; see LICENSE-emoji-data.txt. Standard emoji are rendered by the player's native emoji font. Workspace-uploaded custom emoji require a separate authorized media integration and are preserved as readable shortcodes.\n`);
console.log(`Generated ${Object.keys(mapping).length} local emoji mappings.`);
