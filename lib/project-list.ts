import { getD1 } from "../db";
import { ensureChannelStatsSchema } from "./channel-store";
import { initializeProjects } from "./project-store";

export type ProjectSummary = {
  id: string;
  slug: string;
  name: string;
  niche: string;
  status: string;
  sourceLabel: string;
  updatedAt: string;
  competitorCount: number;
  articleCount: number;
  qualifiedCount: number;
  planCount: number;
};

export async function getProjectSummaries(): Promise<ProjectSummary[]> {
  await initializeProjects();
  await ensureChannelStatsSchema();

  const result = await getD1()
    .prepare(
      `SELECT
         p.id,
         p.slug,
         p.name,
         p.niche,
         p.status,
         p.source_label,
         p.updated_at,
         (SELECT COUNT(*) FROM channels c WHERE c.project_id = p.id) AS competitor_count,
         COALESCE((
           SELECT cs.article_count
           FROM competitor_snapshots cs
           WHERE cs.project_id = p.id
             AND cs.is_successful = 1
             AND cs.article_count > 0
           ORDER BY cs.version DESC
           LIMIT 1
         ), 0) AS article_count,
         COALESCE((
           SELECT cs.qualified_count
           FROM competitor_snapshots cs
           WHERE cs.project_id = p.id
             AND cs.is_successful = 1
             AND cs.article_count > 0
           ORDER BY cs.version DESC
           LIMIT 1
         ), 0) AS qualified_count,
         (SELECT COUNT(*) FROM calendar_items ci
          WHERE ci.project_id = p.id AND ci.source_order IS NOT NULL) AS plan_count
       FROM projects p
       WHERE p.channel_origin <> 'imported'
       ORDER BY p.created_at ASC, p.id ASC`,
    )
    .all<Record<string, unknown>>();

  return result.results.map((project) => ({
    id: String(project.id),
    slug: String(project.slug),
    name: String(project.name),
    niche: String(project.niche),
    status: String(project.status),
    sourceLabel: String(project.source_label),
    updatedAt: String(project.updated_at),
    competitorCount: Number(project.competitor_count),
    articleCount: Number(project.article_count),
    qualifiedCount: Number(project.qualified_count),
    planCount: Number(project.plan_count),
  }));
}
