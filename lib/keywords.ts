/**
 * Whole-word keyword matching for free text such as repo descriptions.
 *
 * A plain `text.includes(keyword)` reads keywords out of the middle of
 * unrelated words: "ml" is inside "html", "ai" is inside "email" and
 * "maintain", "rag" is inside "storage". With short keywords that turned an
 * HTML email template into an AI project.
 *
 * A keyword matches only when it is not glued to other letters or digits.
 * Two deliberate allowances keep real mentions matching:
 *  - a trailing "s", so "llm" matches "LLMs" and "game" matches "games"
 *  - a hyphen in the keyword also matches a space, so "machine-learning"
 *    matches "machine learning"
 */

const patterns = new Map<string, RegExp>();

function patternFor(keyword: string): RegExp {
  let pattern = patterns.get(keyword);
  if (!pattern) {
    const escaped = keyword
      .toLowerCase()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/-/g, "[- ]");
    pattern = new RegExp(`(?<![a-z0-9])${escaped}s?(?![a-z0-9])`);
    patterns.set(keyword, pattern);
  }
  return pattern;
}

/** True when `text` mentions `keyword` as a word of its own. Case-insensitive. */
export function mentionsKeyword(text: string, keyword: string): boolean {
  if (!keyword) return false;
  return patternFor(keyword).test(text.toLowerCase());
}
