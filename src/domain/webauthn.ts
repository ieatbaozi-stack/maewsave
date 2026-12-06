export interface WebAuthnConfigInput {
  rpId?: string;
  origin?: string;
  betterAuthUrl: string;
}

export interface WebAuthnConfig {
  rpName: "maewsave";
  rpID: string;
  origin: string[];
}

function parseHttpUrl(rawUrl: string | undefined): URL | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function normalizeRpId(rawRpId: string | undefined): string | null {
  const trimmed = rawRpId?.trim().replace(/\/+$/, "").toLowerCase();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

/**
 * Resolve deterministic WebAuthn Relying Party config from env inputs without throwing.
 */
export function resolveWebAuthnConfig(input: WebAuthnConfigInput): WebAuthnConfig {
  const baseUrl = parseHttpUrl(input.betterAuthUrl);
  const explicitOrigin = parseHttpUrl(input.origin)?.origin ?? null;
  const resolvedOrigin = explicitOrigin ?? baseUrl?.origin ?? null;

  return {
    rpName: "maewsave",
    rpID: normalizeRpId(input.rpId) ?? baseUrl?.hostname ?? "localhost",
    origin: resolvedOrigin ? [resolvedOrigin] : [],
  };
}
