import { ASSISTANT_LIMITS, type AssistantBriefing } from '../../shared/assistant.js';
import { cleanText, clipText } from '../../shared/text.js';

/**
 * The model's output is untrusted too. These functions keep only well-formed,
 * length-limited plain text and drop anything that refers to unknown actions.
 */

/** Plain text only: markdown markers are dropped, then the text is cleaned and capped. */
function plainText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = cleanText(value.replace(/[*_#`>]+/g, ''));
  return cleaned ? clipText(cleaned, max) : null;
}

export function parseBriefing(
  raw: unknown,
  allowedIds: ReadonlySet<string>,
): AssistantBriefing | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const headline = plainText(record.headline, ASSISTANT_LIMITS.maxHeadlineChars);
  const summary = plainText(record.summary, ASSISTANT_LIMITS.maxSummaryChars);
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
          const cleanTitle = plainText(title, ASSISTANT_LIMITS.maxTipTitleChars);
          const cleanDetail = plainText(detail, ASSISTANT_LIMITS.maxTipDetailChars);
          return cleanTitle && cleanDetail ? [{ title: cleanTitle, detail: cleanDetail }] : [];
        })
        .slice(0, ASSISTANT_LIMITS.maxExtraTips)
    : [];

  return { headline, summary, priorityIds, extraTips };
}

export function parseAnswer(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null) return null;
  return plainText((raw as Record<string, unknown>).answer, ASSISTANT_LIMITS.maxAnswerChars);
}
