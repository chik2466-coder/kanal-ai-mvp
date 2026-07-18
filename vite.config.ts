import vinext from "vinext";
import { defineConfig } from "vite";
import hostingConfig from "./.openai/hosting.json";
import { sites } from "./build/sites-vite-plugin";

const SITE_CREATOR_PLACEHOLDER_DATABASE_ID =
  "00000000-0000-4000-8000-000000000000";

const { d1, r2 } = hostingConfig;

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";

// The workspace also contains large research exports and recorded browser
// journeys. They are runtime data, not source code, and some files may be held
// open by desktop applications. Excluding them keeps HMR focused on the site
// and prevents Windows watcher errors such as EBUSY.
const ignoredWorkspaceData = [
  "**/.git/**",
  "**/.next/**",
  "**/.vinext/**",
  "**/.wrangler/**",
  "**/dist/**",
  "**/examples/**",
  "**/node_modules/**",
  "**/outputs/**",
  "**/proteus-gui-journey-*/**",
  "**/work/**",
];

const localBindingConfig = {
  main: "./worker/index.ts",
  compatibility_flags: ["nodejs_compat"],
  d1_databases: d1
    ? [
        {
          binding: d1,
          database_name: "site-creator-d1",
          database_id: SITE_CREATOR_PLACEHOLDER_DATABASE_ID,
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: "site-creator-r2",
        },
      ]
    : [],
};

export default defineConfig(async () => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  const watch = {
    ignored: ignoredWorkspaceData,
    ...(isCodexSeatbeltSandbox
      ? { useFsEvents: false, usePolling: true }
      : {}),
  };

  return {
    server: {
      port: 5173,
      strictPort: true,
      watch,
    },
    plugins: [
      vinext(),
      sites(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        config: localBindingConfig,
      }),
    ],
  };
});
