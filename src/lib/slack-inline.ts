export interface InlinePart { text: string; bold: boolean }

/** Slack uses *bold*; also accept **bold**. Code literals and normal text stay literal. */
export function slackInlineParts(text: string): InlinePart[] {
  const parts: InlinePart[] = [];
  const pattern = /```[\s\S]*?(?:```|$)|`[^`\n]*`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
  let from = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index! > from) parts.push({ text: text.slice(from, match.index), bold: false });
    const bold = match[1] ?? match[2];
    parts.push({ text: bold ?? match[0], bold: bold !== undefined });
    from = match.index! + match[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), bold: false });
  return parts;
}
