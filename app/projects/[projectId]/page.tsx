import { notFound } from "next/navigation";

import ProjectWorkspace from "../../project-workspace";

type ProjectId = "history" | "medieval";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  if (projectId !== "history" && projectId !== "medieval") notFound();

  return <ProjectWorkspace initialProjectId={projectId as ProjectId} />;
}
