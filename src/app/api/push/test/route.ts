import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { RATE_LIMIT_RULES } from "@/domain/rate-limit";
import {
  authenticateApiRequest,
  enforceSameOrigin,
  enforceUserRateLimit,
  mapFinanceErrorToResponse,
  NO_STORE_HEADERS,
} from "@/lib/api-helpers";
import { sendTestPushToUser } from "@/services/push";

export async function POST(request: Request): Promise<NextResponse> {
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) {
    return auth.response;
  }

  const csrfError = enforceSameOrigin(request);
  if (csrfError) {
    return csrfError;
  }

  const db = getDb();
  const rateLimitError = await enforceUserRateLimit(
    db,
    auth.session.userId,
    RATE_LIMIT_RULES.PUSH_TEST_USER_1H,
  );
  if (rateLimitError) {
    return rateLimitError;
  }

  try {
    const result = await sendTestPushToUser(db, auth.session.userId);
    return NextResponse.json(
      { result },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    return mapFinanceErrorToResponse(err);
  }
}
