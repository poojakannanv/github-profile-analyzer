import { createRateLimiter } from "@/lib/rate-limit";
import { createTtlCache } from "@/lib/ttl-cache";
import type {
  GithubProfile,
  GithubRepo,
  LanguageBreakdown,
} from "@/types/github";

/**
 * The limiter and cache instances that protect /api/analyze.
 *
 * They live here rather than in the route file because a Next.js route
 * module may only export its handlers and config, and the tests need to
 * reach these to reset them between cases.
 */

/** Fresh (uncached) analyses allowed per client per window. */
export const ANALYZE_LIMIT = 10;
export const ANALYZE_WINDOW_MS = 60_000;

/** How long an analysis is reused before GitHub and the AI are asked again. */
export const ANALYSIS_TTL_MS = 10 * 60_000;

export interface CachedAnalysis {
  profile: GithubProfile;
  topRepos: GithubRepo[];
  languages: LanguageBreakdown[];
  /**
   * null when the AI call failed or is not configured. The GitHub data is
   * still worth keeping; the next request retries only the AI part.
   */
  aiSummary: string | null;
}

export const analyzeLimiter = createRateLimiter({
  limit: ANALYZE_LIMIT,
  windowMs: ANALYZE_WINDOW_MS,
});

export const analysisCache = createTtlCache<CachedAnalysis>({
  ttlMs: ANALYSIS_TTL_MS,
});

/** GitHub usernames are case-insensitive, so "Octocat" and "octocat" share an entry. */
export function analysisCacheKey(username: string): string {
  return username.toLowerCase();
}
