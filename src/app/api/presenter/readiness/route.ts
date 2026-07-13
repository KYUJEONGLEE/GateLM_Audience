import type { NextRequest } from "next/server";

import { requirePresenterSession } from "@/lib/server/auth";
import { jsonResponse, toErrorResponse } from "@/lib/server/http";
import { getDeploymentReadiness } from "@/lib/server/readiness";

export async function GET(request: NextRequest) {
  try {
    requirePresenterSession(request);
    return jsonResponse({ readiness: getDeploymentReadiness() });
  } catch (error) {
    return toErrorResponse(error);
  }
}
