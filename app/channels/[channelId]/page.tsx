import ExistingChannelWorkspace from "./workspace";

export default async function ExistingChannelPage({
  params,
}: {
  params: Promise<{ channelId: string }>;
}) {
  const { channelId } = await params;
  return <ExistingChannelWorkspace channelId={channelId} />;
}
