import type { LinkButton } from '../data/automation.ts';

// Shared by the server worker and the admin preview, so the preview shows exactly what is sent.
export function matches(text: string, keywords: string[]) {
  const normalized = text.normalize('NFKC').toLocaleLowerCase('en-US');
  return keywords.some(keyword => {
    const escaped = keyword.normalize('NFKC').toLocaleLowerCase('en-US').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'u').test(normalized);
  });
}
/** Button rules carry their URL separately; older rules keep exactly the original text/link format. */
export const privateMessage = (rule: { privateText: string; link: string; buttonLabel?: string }) => [rule.privateText.trim(), rule.buttonLabel?.trim() ? '' : rule.link.trim()].filter(Boolean).join('\n');
export const privateButton = (rule: { link: string; buttonLabel?: string }): LinkButton | undefined => rule.buttonLabel?.trim() ? { title: rule.buttonLabel.trim(), url: rule.link.trim() } : undefined;

/** One Send API message, never a second follow-up message to carry the button. */
export function instagramMessage(text: string, button?: LinkButton) {
  if (!button) return { text };
  const url = new URL(button.url);
  if (!button.title.trim() || [...button.title].length > 20 || !text.trim() || text.length > 640 || url.protocol !== 'https:' || url.username || url.password) throw new Error('invalid_button_message');
  return { attachment: { type: 'template', payload: { template_type: 'button', text, buttons: [{ type: 'web_url', title: button.title, url: button.url }] } } };
}
