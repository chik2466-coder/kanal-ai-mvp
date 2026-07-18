import { getD1 } from "../../../db";
import { errorResponse, jsonResponse } from "../../../lib/history-http";
import { initializeProjects } from "../../../lib/project-store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await initializeProjects();
    const result = await getD1()
      .prepare(
        `SELECT id, slug, name, niche, status, source_label, updated_at
         FROM projects WHERE id IN ('history', 'medieval')
         ORDER BY CASE id WHEN 'history' THEN 1 ELSE 2 END`,
      )
      .all<Record<string, unknown>>();
    return jsonResponse({
      projects: result.results.map((project) => ({
        id: String(project.id),
        slug: String(project.slug),
        name: String(project.name),
        niche: String(project.niche),
        status: String(project.status),
        sourceLabel: String(project.source_label),
        updatedAt: String(project.updated_at),
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
