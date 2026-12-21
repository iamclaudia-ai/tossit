/**
 * tossit.sh — Worker configuration (Vite plugin v2 / `cf`).
 * Migrated from wrangler.jsonc with `cf migrate`. Docs:
 * https://developers.cloudflare.com/workers/vite-plugin/
 *
 * Static assets are wired up by @cloudflare/vite-plugin, so there is deliberately no assets
 * binding here.
 */
import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
	/**
	 * 3VOtech, which owns tossit-files and the tossit D1. A Cloudflare login that sees more than
	 * one account otherwise stops the dev server's remote R2 and `cf deploy` with "More than one
	 * account available". CLOUDFLARE_ACCOUNT_ID still wins, and a deploy fails if they differ.
	 */
	accountId: "c962d98b21bb7fa9be36ceda8ba37df3",

	worker: {
		name: "tossit",
		// Pinned: moving it changes runtime semantics, so bump it in a change of its own. Never set
		// it past the newest date the installed workerd supports, or local dev silently falls back
		// and dev and prod run different semantics.
		compatibilityDate: "2025-11-25",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint: "./workers/app.ts",
		observability: {
			enabled: true,
		},

		/**
		 * Custom domain only. workersDev and previewUrls are off on purpose: a second public
		 * origin would mean download links exist at two hostnames, and passkeys would break there
		 * anyway because the WebAuthn rpID must match the domain exactly. Preview and version URLs
		 * live on workers.dev even with workersDev off, so they're pinned off too.
		 */
		workersDev: false,
		previewUrls: false,
		domains: ["tossit.sh"],

		/** Daily cleanup: expired files, abandoned multipart uploads, dead invites/OTPs/sessions. */
		triggers: [triggers.scheduled({ schedule: "17 4 * * *" })],

		env: {
			APP_URL: bindings.text("https://tossit.sh"),

			/**
			 * D1 — all relational data (see PLAN.md §3). Migrations live in drizzle/migrations;
			 * the v2 config has no migrations_dir, so the `db:migrate` scripts pass `--dir`.
			 */
			DB: bindings.d1({
				name: "tossit",
				id: "c4562c60-0716-48bb-b92a-d32f77c5b6f1",
			}),

			/**
			 * R2 — download path ONLY. Uploads never touch this binding; the whole multipart
			 * lifecycle goes over the S3 API via aws4fetch. See PLAN.md §6.
			 *
			 * Reads the real bucket even in local dev. Uploads go browser → R2 directly via
			 * presigned URLs, so they always land in the real bucket; with the local simulation
			 * every download in dev would 404 on a file that plainly exists. D1 stays local, so
			 * dev metadata never touches production.
			 */
			BUCKET: bindings.r2({
				name: "tossit-files",
				dev: { remote: true },
			}),

			/**
			 * Edge rate limiting for the public lookup paths. These must never write to D1 — a
			 * database write per download request would be the most expensive operation in the app.
			 */
			DOWNLOAD_RATE: bindings.rateLimit({
				namespace: "1001",
				simple: { limit: 120, period: 60 },
			}),
			INVITE_RATE: bindings.rateLimit({
				namespace: "1002",
				simple: { limit: 30, period: 60 },
			}),

			/** Secrets: values live in .dev.vars locally and in Worker secrets in production. */
			SESSION_SECRET: bindings.secret(),
			R2_ACCOUNT_ID: bindings.secret(),
			R2_BUCKET: bindings.secret(),
			R2_S3_ENDPOINT: bindings.secret(),
			R2_ACCESS_KEY_ID: bindings.secret(),
			R2_SECRET_ACCESS_KEY: bindings.secret(),
			RESEND_API_KEY: bindings.secret(),
			OTP_FROM_EMAIL: bindings.secret(),
			OWNER_EMAIL: bindings.secret(),
		},
	},
});
