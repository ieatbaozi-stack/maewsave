import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { MAX_UPLOAD_PAYLOAD_BYTES } from "@/domain/file-validation";
import { RATE_LIMIT_RULES } from "@/domain/rate-limit";
import {
  authenticateApiRequest,
  enforceSameOrigin,
  enforceUserRateLimit,
  mapFinanceErrorToResponse,
  NO_STORE_HEADERS,
} from "@/lib/api-helpers";
import { reconcileParseFieldsSchema } from "@/lib/validation/finance";
import {
  MAX_RECONCILE_FILES,
  parseStatementForReconciliation,
  type ReconcileUploadedFile,
} from "@/services/reconciliation";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_MULTIPART_BODY_BYTES = 4_500_000;

function isUploadedFile(entry: FormDataEntryValue): entry is File {
  return (
    typeof entry === "object" &&
    entry !== null &&
    "arrayBuffer" in entry &&
    typeof entry.arrayBuffer === "function"
  );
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
    RATE_LIMIT_RULES.RECONCILE_PARSE_USER_1M,
  );
  if (rateLimitError) {
    return rateLimitError;
  }

  const contentLengthRaw = request.headers.get("content-length");
  if (contentLengthRaw !== null) {
    const contentLength = Number(contentLengthRaw);
    if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_BODY_BYTES) {
      return NextResponse.json(
        { error: "PAYLOAD_TOO_LARGE" },
        { status: 413, headers: NO_STORE_HEADERS },
      );
    }
  }

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("multipart/form-data")) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "INVALID_BODY" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const rawWalletId = formData.get("walletId");
  const rawPdfPassword = formData.get("pdfPassword");
  if (
    typeof rawWalletId !== "string" ||
    (rawPdfPassword !== null && typeof rawPdfPassword !== "string")
  ) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const validatedFields = reconcileParseFieldsSchema.safeParse({
    walletId: rawWalletId,
    pdfPassword:
      typeof rawPdfPassword === "string" && rawPdfPassword.length > 0
        ? rawPdfPassword
        : undefined,
  });

  if (!validatedFields.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const rawFiles = [
    ...formData.getAll("files"),
    ...formData.getAll("file"),
  ].filter(isUploadedFile);

  if (rawFiles.length === 0 || rawFiles.length > MAX_RECONCILE_FILES) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  let declaredTotalSize = 0;
  for (const file of rawFiles) {
    declaredTotalSize += file.size;
  }
  if (declaredTotalSize > MAX_UPLOAD_PAYLOAD_BYTES) {
    return NextResponse.json(
      { error: "PAYLOAD_TOO_LARGE" },
      { status: 413, headers: NO_STORE_HEADERS },
    );
  }

  const files: ReconcileUploadedFile[] = [];
  let actualTotalBytes = 0;
  for (const file of rawFiles) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    actualTotalBytes += bytes.byteLength;
    if (actualTotalBytes > MAX_UPLOAD_PAYLOAD_BYTES) {
      return NextResponse.json(
        { error: "PAYLOAD_TOO_LARGE" },
        { status: 413, headers: NO_STORE_HEADERS },
      );
    }
    files.push({
      name: file.name ?? "statement",
      mimeType: file.type ?? "",
      bytes,
    });
  }

  try {
    const result = await parseStatementForReconciliation(db, auth.session.userId, {
      walletId: validatedFields.data.walletId,
      pdfPassword: validatedFields.data.pdfPassword,
      files,
    });
    return NextResponse.json(
      { result },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    return mapFinanceErrorToResponse(err);
  }
}
