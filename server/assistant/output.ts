import { ASSISTANT_LIMITS, type AssistantBriefing } from '../../shared/assistant.js';

/**
 * The model's output is untrusted too. These functions keep only well-formed,
 * length-limited plain text and drop anything that refers to unknown actions.
 */

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/[*_#`>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.length <= max ? cleaned : `${cleaned.slice(0, max - 1).trimEnd()}…`;
}

export function parseBriefing(
  raw: unknown,
  allowedIds: ReadonlySet<string>,
): AssistantBriefing | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const headline = cleanText(record.headline, ASSISTANT_LIMITS.maxHeadlineChars);
  const summary = cleanText(record.summary, ASSISTANT_LIMITS.maxSummaryChars);
  if (!headline || !summary) return null;

  const priorityIds = Array.isArray(record.priorityIds)
    ? [
        ...new Set(
          record.priorityIds.filter(
            (id): id is string => typeof id === 'string' && allowedIds.has(id),
          ),
        ),
      ].slice(0, 3)
    : [];

  const extraTips = Array.isArray(record.extraTips)
    ? record.extraTips
        .flatMap((tip: unknown) => {
          if (typeof tip !== 'object' || tip === null) return [];
          const { title, detail } = tip as Record<string, unknown>;
          const cleanTitle = cleanText(title, ASSISTANT_LIMITS.maxTipTitleChars);
          const cleanDetail = cleanText(detail, ASSISTANT_LIMITS.maxTipDetailChars);
          return cleanTitle && cleanDetail ? [{ title: cleanTitle, detail: cleanDetail }] : [];
        })
        .slice(0, ASSISTANT_LIMITS.maxExtraTips)
    : [];

  return { headline, summary, priorityIds, extraTips };
}

export function parseAnswer(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null) return null;
  return cleanText((raw as Record<string, unknown>).answer, ASSISTANT_LIMITS.maxAnswerChars);
}
