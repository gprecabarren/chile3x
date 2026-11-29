import vinext from "vinext";
import { defineConfig } from "vite";
import hostingConfig from "./.openai/hosting.json";
import { sites } from "./build/sites-vite-plugin";
import { execFileSync } from "node:child_process";

function siteRelease() {
  try {
    const version = execFileSync("git", ["rev-parse", "--short=7", "HEAD"], { encoding: "utf8" }).trim();
    const committedAt = execFileSync("git", ["show", "-s", "--format=%cI", "HEAD"], { encoding: "utf8" }).trim();
    const date = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" }).format(new Date(committedAt));
    return `Última actualización: ${date} · Versión ${version}`;
  } catch {
    return "Versión de desarrollo";
  }
}

const CHILE3X_D1_DATABASE_ID = "ee8796f0-2217-4fdb-9fee-1561c52e3ae3";

const { d1 } = hostingConfig;

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";

const localBindingConfig = {
  main: "./worker/index.ts",
  // The flag also comes from wrangler.json; duplicating it prevents local
  // Miniflare from starting. Keep the preview date within bundled workerd.
  compatibility_date: "2026-05-22",
  d1_databases: d1
    ? [
        {
          binding: d1,
          database_name: "chile3x-db",
          database_id: CHILE3X_D1_DATABASE_ID,
          migrations_dir: "../../drizzle",
        },
      ]
    : [],
  // Private media for profile photos. Files are served through an application
  // route after checking their moderation state; the bucket has no public URL.
  r2_buckets: [
    {
      binding: "MEDIA",
      bucket_name: "chile3x-media",
    },
  ],
  // Transactional messages only: account verification and password recovery.
  // The domain must be onboarded in Cloudflare Email Service before delivery.
  send_email: [
    {
      name: "EMAIL",
    },
  ],
  queues: {
    producers: [
      {
        binding: "TELEGRAM_QUEUE",
        queue: "chile3x-telegram",
      },
    ],
    consumers: [
      {
        queue: "chile3x-telegram",
        max_batch_size: 5,
        max_batch_timeout: 5,
        max_retries: 5,
        dead_letter_queue: "chile3x-telegram-dlq",
        max_concurrency: 2,
        retry_delay: 30,
      },
    ],
  },
  triggers: {
    crons: ["*/5 * * * *"],
  },
};

export default defineConfig(async () => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  return {
    define: { __CHILE3X_RELEASE_LABEL__: JSON.stringify(siteRelease()) },
    build: { sourcemap: false },
    environments: {
      rsc: {
        build: {
          // Drizzle's table classes need their shared symbols initialized first.
          rolldownOptions: { output: { strictExecutionOrder: true } },
        },
      },
    },
    server: isCodexSeatbeltSandbox
      ? { watch: { useFsEvents: false, usePolling: true } }
      : undefined,
    plugins: [
      vinext(),
      sites(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        config: localBindingConfig,
        persistState: { path: ".wrangler/visual-state" },
      }),
    ],
  };
});
