// Shared by the server worker and the admin preview, so the preview shows exactly what is sent.
export function matches(text: string, keywords: string[]) {
  const normalized = text.normalize('NFKC').toLocaleLowerCase('en-US');
  return keywords.some(keyword => {
    const escaped = keyword.normalize('NFKC').toLocaleLowerCase('en-US').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'u').test(normalized);
  });
}
/** The private reply is plain text: the message, then the optional link on its own line. */
export const privateMessage = (rule: { privateText: string; link: string }) => [rule.privateText.trim(), rule.link.trim()].filter(Boolean).join('\n');
