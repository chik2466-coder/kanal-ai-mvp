import { redirect } from "next/navigation";

import ChannelPortfolio from "./channel-portfolio";
import { listChannels } from "../lib/channel-store";
import { getProjectSummaries } from "../lib/project-list";

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ project?: string | string[] }>;
}) {
  const requestedProject = (await searchParams).project;
  if (requestedProject === "history" || requestedProject === "medieval") {
    redirect(`/projects/${requestedProject}`);
  }

  const [projects, channels] = await Promise.all([
    getProjectSummaries(),
    listChannels(),
  ]);
  return (
    <ChannelPortfolio
      initialChannels={channels}
      initialProjects={projects}
    />
  );
}
