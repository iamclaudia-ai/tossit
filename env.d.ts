/**
 * Additions to the generated Env (.cloudflare/types, from `cf workers types`).
 *
 * Bindings (DB, BUCKET), plain vars (APP_URL) and secrets all come from cloudflare.config.ts;
 * secret values live in .dev.vars locally and in Worker secrets in production. Keep the secret
 * list in cloudflare.config.ts in sync with .dev.vars.example and PLAN.md §9.
 */
/** Workers rate-limiting binding shape (not covered by generated types). */
interface RateLimitBinding {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

interface Env {
	/** Absent in local dev; the helper treats that as "allow". */
	DOWNLOAD_RATE?: RateLimitBinding;
	INVITE_RATE?: RateLimitBinding;
}
