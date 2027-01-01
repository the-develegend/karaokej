const TARGET_PARAGRAPH_CHARS = 360;
const MAX_SENTENCES_PER_PARAGRAPH = 3;

const ABBREVIATION_PERIOD = /\b(?:Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|vs|etc|No|Vol|Mt)\./gi;
const MULTI_INITIAL_PERIOD = /\b(?:[A-Za-z]\.){2,}/g;

function protectPeriods(text: string): string {
  return text
    .replace(ABBREVIATION_PERIOD, (match) => match.replaceAll('.', '\u0000'))
    .replace(MULTI_INITIAL_PERIOD, (match) => match.replaceAll('.', '\u0000'));
}

function restorePeriods(text: string): string {
  return text.replaceAll('\u0000', '.');
}

export function splitBiographySentences(text: string): string[] {
  const protectedText = protectPeriods(text.replace(/\s+/g, ' ').trim());
  if (!protectedText) {
    return [];
  }
  return protectedText
    .split(/(?<=[.!?]["')\]]*)(?:\s+|(?=[A-Z“"']))/)
    .map((part) => restorePeriods(part).trim())
    .filter(Boolean);
}

function splitLongBlock(block: string): string[] {
  if (block.length <= TARGET_PARAGRAPH_CHARS) {
    return [block];
  }
  const sentences = splitBiographySentences(block);
  if (sentences.length <= 1) {
    return [block];
  }

  const paragraphs: string[] = [];
  let current = '';
  let sentenceCount = 0;

  for (const sentence of sentences) {
    const next = current ? `${current} ${sentence}` : sentence;
    const tooLong = current.length > 0 && next.length > TARGET_PARAGRAPH_CHARS;
    const tooMany = sentenceCount >= MAX_SENTENCES_PER_PARAGRAPH;
    if (current && (tooLong || tooMany)) {
      paragraphs.push(current);
      current = sentence;
      sentenceCount = 1;
      continue;
    }
    current = next;
    sentenceCount += 1;
  }

  if (current) {
    paragraphs.push(current);
  }
  return paragraphs;
}

export function biographyParagraphs(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return [];
  }
  return normalized
    .split(/\n+/)
    .map((block) => block.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .flatMap(splitLongBlock);
}
