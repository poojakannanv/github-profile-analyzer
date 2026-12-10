import { NextResponse } from "next/server";
import {
  GithubFetchError,
  getLanguageBreakdown,
  getUserProfile,
  getUserRepos,
} from "@/lib/github";
import { generateUkAnalysis, isAiConfigured } from "@/lib/ai";
import {
  analysisCache,
  analysisCacheKey,
  analyzeLimiter,
  type CachedAnalysis,
} from "@/lib/analyze-guards";
import { clientKey } from "@/lib/rate-limit";
import { validateGithubUsername } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** AI calls are slow — give the route plenty of time. */
export const maxDuration = 30;

interface AnalyzeRequestBody {
  username?: unknown;
}

/**
 * POST /api/analyze
 * Body: { username: string }
 * Returns: { profile, topRepos, languages, aiSummary, aiError }
 *
 * Order of work, cheapest first:
 *  1. Validate the body. Costs nothing, so bad input is never rate limited.
 *  2. Serve from the cache if this profile was analysed in the last few
 *     minutes. Also free, so cache hits do not count against the limit.
 *  3. Only now check the rate limit, because everything after this point
 *     spends GitHub or AI quota.
 *  4. Fetch from GitHub (unless cached), then ask the AI.
 *
 * The AI is optional: if it is unconfigured or fails, the response is still
 * a 200 with aiSummary null and an aiError string.
 */
export async function POST(request: Request) {
  let body: AnalyzeRequestBody;

  try {
    body = (await request.json()) as AnalyzeRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400 },
    );
  }

  if (typeof body.username !== "string") {
    return NextResponse.json(
      { error: "`username` (string) is required." },
      { status: 400 },
    );
  }

  const validation = validateGithubUsername(body.username);
  if (!validation.valid) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const username = validation.value;
  const cacheKey = analysisCacheKey(username);
  const cached = analysisCache.get(cacheKey);

  // Complete hit: nothing upstream to call.
  if (cached?.aiSummary) {
    return respond(cached, null, "HIT");
  }

  const limit = analyzeLimiter.check(clientKey(request));
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Too many analyses in a short time. Try again in ${limit.retryAfterSeconds} seconds.`,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(limit.retryAfterSeconds),
          "RateLimit-Limit": String(limit.limit),
          "RateLimit-Remaining": "0",
        },
      },
    );
  }

  try {
    let analysis: CachedAnalysis;

    if (cached) {
      // GitHub data is cached but the AI part failed last time: retry only that.
      analysis = cached;
    } else {
      // Step 1: profile + repos in parallel
      const [profile, topRepos] = await Promise.all([
        getUserProfile(username),
        getUserRepos(username),
      ]);

      // Step 2: language breakdown across those repos
      const languages = await getLanguageBreakdown(username, topRepos);

      analysis = { profile, topRepos, languages, aiSummary: null };
    }

    // Step 3: AI analysis, with graceful degradation if the key is missing
    // or the provider fails. The basic profile data is still valuable.
    let aiError: string | null = null;

    if (isAiConfigured()) {
      try {
        const aiSummary = await generateUkAnalysis({
          profile: analysis.profile,
          topRepos: analysis.topRepos,
          languages: analysis.languages,
        });
        analysis = { ...analysis, aiSummary };
      } catch (err) {
        console.error("AI analysis failed:", err);
        aiError = err instanceof Error ? err.message : "AI analysis failed.";
      }
    } else {
      aiError = "AI not configured — add OPENAI_API_KEY to .env.local.";
    }

    // A failed AI call is stored as aiSummary: null, so the GitHub data is
    // reused but the AI is tried again on the next request.
    analysisCache.set(cacheKey, analysis);

    return respond(analysis, aiError, cached ? "PARTIAL" : "MISS");
  } catch (err) {
    if (err instanceof GithubFetchError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Unexpected /api/analyze error", err);
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 },
    );
  }
}

/** The success payload, with an X-Cache header saying where it came from. */
function respond(
  analysis: CachedAnalysis,
  aiError: string | null,
  cache: "HIT" | "PARTIAL" | "MISS",
) {
  return NextResponse.json(
    {
      profile: analysis.profile,
      topRepos: analysis.topRepos,
      languages: analysis.languages,
      aiSummary: analysis.aiSummary,
      aiError,
    },
    { headers: { "X-Cache": cache } },
  );
}
