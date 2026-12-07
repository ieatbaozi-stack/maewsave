import { NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  MAX_UPLOAD_PAYLOAD_BYTES,
  resolveNormalizedImageMime,
  validateUploadFile,
} from "@/domain/file-validation";
import { RATE_LIMIT_RULES } from "@/domain/rate-limit";
import {
  authenticateApiRequest,
  enforceSameOrigin,
  enforceUserRateLimit,
  mapFinanceErrorToResponse,
  NO_STORE_HEADERS,
  parseJsonRequestBody,
} from "@/lib/api-helpers";
import { aiTextParseSchema } from "@/lib/validation/finance";
import { parseQuickInputWithAi } from "@/services/ai-parser";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_MULTIPART_BODY_BYTES = 4_500_000;

function isUploadedFile(entry: FormDataEntryValue | null): entry is File {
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
    RATE_LIMIT_RULES.AI_QUICK_PARSE_USER_1M,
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

  if (contentType.includes("application/json")) {
    const parsedBody = await parseJsonRequestBody(request);
    if (!parsedBody.ok) {
      return parsedBody.response;
    }

    const validated = aiTextParseSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    try {
      const draft = await parseQuickInputWithAi(db, auth.session.userId, {
        text: validated.data.text,
      });
      return NextResponse.json(
        { draft },
        { status: 200, headers: NO_STORE_HEADERS },
      );
    } catch (err) {
      return mapFinanceErrorToResponse(err);
    }
  }

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "INVALID_BODY" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const rawTextField = formData.get("text");
    let textHint: string | undefined;
    if (rawTextField !== null) {
      if (typeof rawTextField !== "string") {
        return NextResponse.json(
          { error: "VALIDATION_ERROR" },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      const trimmed = rawTextField.trim();
      if (trimmed.length > 0) {
        if (trimmed.length > 1000) {
          return NextResponse.json(
            { error: "VALIDATION_ERROR" },
            { status: 400, headers: NO_STORE_HEADERS },
          );
        }
        textHint = trimmed;
      }
    }

    const rawFile = formData.get("file");
    if (rawFile === null) {
      if (!textHint) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR" },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      try {
        const draft = await parseQuickInputWithAi(db, auth.session.userId, {
          text: textHint,
        });
        return NextResponse.json(
          { draft },
          { status: 200, headers: NO_STORE_HEADERS },
        );
      } catch (err) {
        return mapFinanceErrorToResponse(err);
      }
    }

    if (!isUploadedFile(rawFile)) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (rawFile.size > MAX_UPLOAD_PAYLOAD_BYTES) {
      return NextResponse.json(
        { error: "PAYLOAD_TOO_LARGE" },
        { status: 413, headers: NO_STORE_HEADERS },
      );
    }

    const bytes = new Uint8Array(await rawFile.arrayBuffer());
    const validatedFile = validateUploadFile({
      name: rawFile.name ?? "slip.jpg",
      mimeType: rawFile.type ?? "",
      bytes,
      allowedKinds: ["jpeg", "png", "webp", "heic"],
    });

    if (!validatedFile.ok) {
      const status = validatedFile.code === "PAYLOAD_TOO_LARGE" ? 413 : 400;
      return NextResponse.json(
        { error: validatedFile.code },
        { status, headers: NO_STORE_HEADERS },
      );
    }

    if (
      validatedFile.kind !== "jpeg" &&
      validatedFile.kind !== "png" &&
      validatedFile.kind !== "webp" &&
      validatedFile.kind !== "heic"
    ) {
      return NextResponse.json(
        { error: "INVALID_FILE_TYPE" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    try {
      const draft = await parseQuickInputWithAi(db, auth.session.userId, {
        text: textHint,
        image: {
          bytes,
          mimeType: resolveNormalizedImageMime(
            validatedFile.kind,
            validatedFile.normalizedMime,
          ),
        },
      });
      return NextResponse.json(
        { draft },
        { status: 200, headers: NO_STORE_HEADERS },
      );
    } catch (err) {
      return mapFinanceErrorToResponse(err);
    }
  }

  return NextResponse.json(
    { error: "VALIDATION_ERROR" },
    { status: 400, headers: NO_STORE_HEADERS },
  );
}
