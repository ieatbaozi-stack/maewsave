import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { RATE_LIMIT_RULES } from "@/domain/rate-limit";
import {
  authenticateApiRequest,
  enforceSameOrigin,
  enforceUserRateLimit,
  mapFinanceErrorToResponse,
  NO_STORE_HEADERS,
  parseJsonRequestBody,
} from "@/lib/api-helpers";
import {
  pushSubscriptionSchema,
  pushUnsubscribeSchema,
} from "@/lib/validation/finance";
import {
  deletePushSubscription,
  getPushStatus,
  upsertPushSubscription,
} from "@/services/push";

export async function GET(request: Request): Promise<NextResponse> {
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) {
    return auth.response;
  }

  const db = getDb();
  const rateLimitError = await enforceUserRateLimit(
    db,
    auth.session.userId,
    RATE_LIMIT_RULES.FINANCE_OVERVIEW_USER_1M,
  );
  if (rateLimitError) {
    return rateLimitError;
  }

  try {
    const status = await getPushStatus(db, auth.session.userId);
    return NextResponse.json(
      { status },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    return mapFinanceErrorToResponse(err);
  }
}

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
    RATE_LIMIT_RULES.PUSH_SUBSCRIPTION_USER_1M,
  );
  if (rateLimitError) {
    return rateLimitError;
  }

  const parsedBody = await parseJsonRequestBody(request);
  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  const validated = pushSubscriptionSchema.safeParse(parsedBody.body);
  if (!validated.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const subscription = await upsertPushSubscription(
      db,
      auth.session.userId,
      validated.data,
    );
    return NextResponse.json(
      { subscription },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    return mapFinanceErrorToResponse(err);
  }
}

export async function DELETE(request: Request): Promise<NextResponse> {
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
    RATE_LIMIT_RULES.PUSH_SUBSCRIPTION_USER_1M,
  );
  if (rateLimitError) {
    return rateLimitError;
  }

  const parsedBody = await parseJsonRequestBody(request);
  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  const validated = pushUnsubscribeSchema.safeParse(parsedBody.body);
  if (!validated.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const result = await deletePushSubscription(
      db,
      auth.session.userId,
      validated.data.endpoint,
    );
    return NextResponse.json(result, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return mapFinanceErrorToResponse(err);
  }
}
