const COLLAPSED_LINE_COUNT = 3;
const MIN_LINES_TO_TRUNCATE = 6;
const CHARS_PER_LINE = 100;

const CODE_SEPARATORS = /[-‐-―]/;

function isCodeDesignation(text: string, index: number): boolean {
  if (index < 2) return false;
  if (!CODE_SEPARATORS.test(text.charAt(index - 1))) return false;
  return /[A-Za-z]/.test(text.charAt(index - 2));
}

export function renderWithBoldYears(text: string): React.ReactNode {
  const yearPattern = /\b((?:1\d{3}|20\d{2})s?)\b/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = yearPattern.exec(text)) !== null) {
    if (isCodeDesignation(text, match.index)) continue;

    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    parts.push(
      <strong key={match.index} className="theme-accent-emphasis font-semibold">
        {match[1]}
      </strong>,
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : text;
}

function estimateVisualLines(content: string): number {
  const paragraphs = content.split("\n");
  let totalLines = 0;

  for (const paragraph of paragraphs) {
    if (paragraph.length === 0) {
      totalLines += 1;
    } else {
      totalLines += Math.ceil(paragraph.length / CHARS_PER_LINE);
    }
  }

  return totalLines;
}

export function needsTruncation(content: string): boolean {
  return estimateVisualLines(content) > MIN_LINES_TO_TRUNCATE;
}

// Leave a complete sentence before the disclosure, including any citations
// that follow its punctuation. Never split a word, a year or a citation token.
export function historyExcerpt(content: string) {
  if (!needsTruncation(content)) return null;
  const target = COLLAPSED_LINE_COUNT * CHARS_PER_LINE;
  let boundary = 0;
  for (const match of content.matchAll(
    /\n+|[.!?]["'”’)]*(?=\s|\[)|[。！？]/gu,
  )) {
    const end = match.index + match[0].length;
    if (!boundary || Math.abs(end - target) < Math.abs(boundary - target)) {
      boundary = end;
    }
    if (end >= target) break;
  }
  if (!boundary) return null;
  const markers = content
    .slice(boundary)
    .match(/^(?:[ \t]*\[(?:cite:[^\]]+|citation-needed)\])+/);
  boundary += markers?.[0].length ?? 0;
  const preview = content.slice(0, boundary).trimEnd();
  const continuation = content.slice(boundary).trimStart();
  return preview && continuation ? { preview, continuation } : null;
}
