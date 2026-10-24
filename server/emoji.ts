import { readFileSync } from 'node:fs';

const emoji: Record<string, string> = Object.assign(Object.create(null), JSON.parse(readFileSync(new URL('./vendor/emoji-map.json', import.meta.url), 'utf8')));

/** Preserve unknown/custom names, existing Unicode and inline/code-block text. */
export function renderEmoji(value: string): string {
  return value.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g).map((part, index) => {
    if (index % 2) return part;
    return part.replace(/:([A-Za-z0-9_+-]+):(?::skin-tone-([2-6]):)?/g, (source, name: string, tone: string | undefined) => {
      return emoji[tone ? `${name}::skin-tone-${tone}` : name] ?? (emoji[name] ? emoji[name] + (tone ? `:skin-tone-${tone}:` : '') : source);
    });
  }).join('');
}
