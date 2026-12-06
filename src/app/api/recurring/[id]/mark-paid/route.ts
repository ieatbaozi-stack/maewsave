import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { RATE_LIMIT_RULES } from "@/domain/rate-limit";
import {
  authenticateApiRequest,
  enforceSameOrigin,
  enforceUserRateLimit,
  mapFinanceErrorToResponse,
  NO_STORE_HEADERS,
  validateUuidParam,
} from "@/lib/api-helpers";
import { markRecurringPaidSchema } from "@/lib/validation/finance";
import { markRecurringBillPaid } from "@/services/recurring";

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function parseOptionalJsonBody(
  request: Request,
): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  try {
    const raw = await request.text();
    if (raw.trim().length === 0) {
      return { ok: true, body: {} };
    }
    const body: unknown = JSON.parse(raw);
    return { ok: true, body };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "INVALID_BODY" },
        { status: 400, headers: NO_STORE_HEADERS },
      ),
    };
  }
}

export async function POST(
  request: Request,
  context: RouteContext,
): Promise<NextResponse> {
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
    RATE_LIMIT_RULES.FINANCE_MUTATION_USER_1M,
  );
  if (rateLimitError) {
    return rateLimitError;
  }

  const { id: rawId } = await context.params;
  const idCheck = validateUuidParam(rawId);
  if (!idCheck.ok) {
    return idCheck.response;
  }

  const parsedBody = await parseOptionalJsonBody(request);
  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  const validated = markRecurringPaidSchema.safeParse(parsedBody.body);
  if (!validated.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const result = await markRecurringBillPaid(
      db,
      auth.session.userId,
      idCheck.id,
      validated.data,
    );
    return NextResponse.json(result, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return mapFinanceErrorToResponse(err);
  }
}
