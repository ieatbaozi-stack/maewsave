import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { NO_STORE_HEADERS } from "@/lib/api-helpers";
import { getServerEnv } from "@/lib/env";
import { constantTimeStringEqual } from "@/lib/request-security";
import { processDailyRecurringCron } from "@/services/recurring";

export async function GET(request: Request): Promise<NextResponse> {
  let cronSecret: string | undefined;
  try {
    cronSecret = getServerEnv().CRON_SECRET;
  } catch {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  if (!cronSecret) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${cronSecret}`;
  if (!constantTimeStringEqual(authHeader, expected)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const summary = await processDailyRecurringCron(getDb());
    return NextResponse.json(
      { ok: true, summary },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      { error: "INTERNAL_ERROR" },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
