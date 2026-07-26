// Runtime bindings owned by Sites/Cloudflare. Keeping this augmentation in one
// place makes `cloudflare:workers` strongly typed in application modules while
// `.openai/hosting.json` remains the source of truth for provisioning.
declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    DEEPSEEK_API_KEY?: string;
    KANAL_AI_STATS_IMPORT_SECRET?: string;
  }
}
