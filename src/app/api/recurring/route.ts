import { NextResponse } from "next/server";
import { z } from "zod";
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
import { createRecurringRuleSchema } from "@/lib/validation/finance";
import {
  createRecurringRule,
  getBillsOverview,
  listRecurringRules,
} from "@/services/recurring";

const recurringQuerySchema = z.object({
  overview: z.enum(["0", "1"]).optional(),
});

export async function GET(request: Request): Promise<NextResponse> {
  const auth = await authenticateApiRequest(request);
  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(request.url);
  const queryCheck = recurringQuerySchema.safeParse({
    overview: url.searchParams.get("overview") ?? undefined,
  });
  if (!queryCheck.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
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
    if (queryCheck.data.overview === "1") {
      const overview = await getBillsOverview(db, auth.session.userId);
      return NextResponse.json(
        { overview },
        { status: 200, headers: NO_STORE_HEADERS },
      );
    }

    const rules = await listRecurringRules(db, auth.session.userId);
    return NextResponse.json(
      { rules },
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
    RATE_LIMIT_RULES.FINANCE_MUTATION_USER_1M,
  );
  if (rateLimitError) {
    return rateLimitError;
  }

  const parsedBody = await parseJsonRequestBody(request);
  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  const validated = createRecurringRuleSchema.safeParse(parsedBody.body);
  if (!validated.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const rule = await createRecurringRule(db, auth.session.userId, validated.data);
    return NextResponse.json(
      { rule },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    return mapFinanceErrorToResponse(err);
  }
}
