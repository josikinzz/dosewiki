import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@auth";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import { safeAuthRedirect } from "@/lib/auth/returnPath";

const MAX_CREDENTIAL_BODY_BYTES = 16_384;

type NextAuthRouteContext = {
  params: Promise<{ nextauth: string[] }>;
};

type CredentialBody =
  | { kind: "username"; username: string }
  | { kind: "none" }
  | { kind: "too-large" };

function handleAuthRequest(request: Request, context: NextAuthRouteContext) {
  const origin = new URL(request.url).origin;
  const handler = NextAuth({
    ...authOptions,
    callbacks: {
      ...authOptions.callbacks,
      async redirect({ url }) {
        return safeAuthRedirect(url, origin);
      },
    },
  });
  return handler(request, context);
}

function rateLimitedResponse(request: Request, limited: Response) {
  return NextResponse.json(
    { url: new URL("/sign-in?error=RateLimited", request.url).toString() },
    {
      status: 429,
      headers: {
        "Retry-After": limited.headers.get("Retry-After") ?? "60",
        "Cache-Control": "no-store",
      },
    },
  );
}

function usernameFrom(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const username = value.trim().toLowerCase();
  return username ? username : null;
}

async function readCredentialBody(request: Request): Promise<CredentialBody> {
  const contentType = request.headers.get("content-type") ?? "";
  const json = contentType.includes("application/json");
  if (!json && !contentType.includes("application/x-www-form-urlencoded")) return { kind: "none" };
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_CREDENTIAL_BODY_BYTES) return { kind: "too-large" };

  let text: string;
  try {
    text = await request.clone().text();
  } catch {
    return { kind: "none" };
  }
  if (new TextEncoder().encode(text).byteLength > MAX_CREDENTIAL_BODY_BYTES) return { kind: "too-large" };

  let username: string | null = null;
  try {
    if (json) {
      const parsed: unknown = JSON.parse(text);
      username = parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? usernameFrom((parsed as Record<string, unknown>).username)
        : null;
    } else {
      username = usernameFrom(Object.fromEntries(new URLSearchParams(text)).username);
    }
  } catch {
    username = null;
  }
  return username ? { kind: "username", username } : { kind: "none" };
}

export async function POST(request: Request, context: NextAuthRouteContext) {
  const { nextauth } = await context.params;
  if (nextauth?.[0] === "callback") {
    const limited = await enforceRateLimit(request, "authCredentialAttempt", { keySuffix: "auth:callback" });
    if (limited) return rateLimitedResponse(request, limited);

    const body = await readCredentialBody(request);
    if (body.kind === "too-large") {
      return NextResponse.json(
        { error: "Request body too large." },
        { status: 413, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (body.kind === "username") {
      const userLimited = await enforceRateLimit(request, "authCredentialUsername", {
        clientIp: "any",
        keySuffix: `auth:user:${body.username}`,
      });
      if (userLimited) return rateLimitedResponse(request, userLimited);
    }
  }

  return handleAuthRequest(request, context);
}

export async function GET(request: Request, context: NextAuthRouteContext) {
  return handleAuthRequest(request, context);
}
