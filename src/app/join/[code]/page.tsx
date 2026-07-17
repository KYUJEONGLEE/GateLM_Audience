import { notFound } from "next/navigation";

import { AudienceExperienceClient } from "@/components/audience-experience-client";
import { getServerEnv } from "@/lib/server/env";
import { getAudienceStore } from "@/lib/server/store";
import { getOperationalState } from "@/lib/shared/types";

export const dynamic = "force-dynamic";

export default async function JoinPage({
  params
}: {
  params: Promise<{ code: string }>;
}) {
  const { code: rawCode } = await params;
  const code = rawCode.toUpperCase();
  if (!/^[2-9A-HJ-NP-Z]{6}$/.test(code)) {
    notFound();
  }
  const session = await getAudienceStore().getSessionByCode(code);
  if (!session) {
    notFound();
  }

  return (
    <AudienceExperienceClient
      initialSession={{
        code: session.code,
        operationalState: getOperationalState(session),
        runtimeMode: getServerEnv().AUDIENCE_RUNTIME_MODE,
        challengeActive: session.challengeActive
      }}
    />
  );
}
