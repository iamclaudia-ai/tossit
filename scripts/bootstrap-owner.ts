/**
 * Creates the owner row from OWNER_EMAIL so the first passkey has something to attach to.
 *
 *   bun run scripts/bootstrap-owner.ts            # local D1
 *   bun run scripts/bootstrap-owner.ts --remote   # production D1
 *
 * Idempotent: running it twice does nothing the second time. It deliberately does NOT create
 * a credential — the passkey is registered from the browser on first visit, and that bootstrap
 * window closes as soon as one exists.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const remote = process.argv.includes("--remote");

/** The D1 database from cloudflare.config.ts. `cf d1` takes ids, never names. */
const DATABASE_ID = "c4562c60-0716-48bb-b92a-d32f77c5b6f1";

function devVar(key: string): string {
	const raw = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8");
	for (const line of raw.split("\n")) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) continue;
		const eq = trimmed.indexOf("=");
		if (eq === -1) continue;
		if (trimmed.slice(0, eq).trim() === key) {
			return trimmed
				.slice(eq + 1)
				.trim()
				.replace(/^["']|["']$/g, "");
		}
	}
	throw new Error(`Missing ${key} in .dev.vars`);
}

type RawResult = {
	success: boolean;
	results: { columns: string[]; rows: unknown[][] };
};

/**
 * Runs one statement through `cf d1 raw`, with values bound as params, never spliced into the
 * SQL. `raw` rather than `query` because only `raw` has a local equivalent: `cf d1 query --local`
 * fails with "This command has no local equivalent", while `cf d1 raw --local` runs against
 * `.cloudflare/state`, the same local D1 that `bun run db:migrate` and the dev server use.
 */
function d1(sql: string, params: string[] = []): Record<string, unknown>[] {
	const args = ["cf", "d1", "raw", DATABASE_ID, "--quiet", "--sql", sql];
	// `--params=value`, not `--params value`: a nanoid can start with `-`, which cf would parse
	// as a flag.
	for (const param of params) args.push(`--params=${param}`);
	if (!remote) args.push("--local");
	const out = execFileSync("bunx", args, {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "inherit"],
	});
	const [result] = JSON.parse(out) as RawResult[];
	if (!result?.success) throw new Error(`cf d1 raw failed: ${out}`);
	const { columns, rows } = result.results;
	return rows.map((row) =>
		Object.fromEntries(columns.map((column, i) => [column, row[i]])),
	);
}

const email = devVar("OWNER_EMAIL");
const target = remote ? "remote" : "local";

const rows = d1("select id, role from users where email = ?", [email]);

if (rows.length > 0) {
	console.log(`Owner already exists in ${target} D1: ${email} (${rows[0].id})`);
	process.exit(0);
}

// nanoid, inlined so this script has no import cycle with app code.
const id = Array.from(crypto.getRandomValues(new Uint8Array(21)))
	.map(
		(byte) =>
			"useandom-26T198340PX75pxJACKVERYMINDBUSHWOLFGQZbfghjklqvwyzrict"[byte & 63],
	)
	.join("");

// cf sends every param as a string, so the integer timestamp goes in as a literal.
d1(
	`insert into users (id, email, name, role, created_at) values (?, ?, null, 'owner', ${Date.now()})`,
	[id, email],
);

console.log(`Created owner in ${target} D1: ${email} (${id})`);
console.log("Now open the app and click “Create your passkey”.");
