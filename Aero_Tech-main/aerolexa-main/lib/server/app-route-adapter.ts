import type { NextApiRequest, NextApiResponse } from "next";
import { NextResponse } from "next/server";

/**
 * Adapter for running a legacy Pages Router API handler
 * (`(req: NextApiRequest, res: NextApiResponse) => …`) from an App Router
 * route. It builds a minimal request/response pair, runs the handler, and
 * converts whatever the handler wrote into a `Response`.
 *
 * This keeps existing handler bodies working after a route moves to
 * `app/api/**\/route.ts`, where a default export is not a valid route field.
 */
export type LegacyApiHandler = (
  req: NextApiRequest,
  res: NextApiResponse,
) => unknown | Promise<unknown>;

export async function legacyRoute(
  handler: LegacyApiHandler,
  request: Request,
): Promise<Response> {
  const url = new URL(request.url);

  let parsedBody: unknown;
  const contentType = request.headers.get("content-type") ?? "";
  if (request.method !== "GET" && request.method !== "HEAD") {
    try {
      if (contentType.includes("application/json")) {
        parsedBody = await request.json();
      } else if (
        contentType.includes("multipart/form-data") ||
        contentType.includes("application/x-www-form-urlencoded")
      ) {
        parsedBody = await request.formData();
      } else {
        parsedBody = await request.text();
      }
    } catch {
      parsedBody = {};
    }
  }

  const req = {
    method: request.method,
    url: request.url,
    headers: Object.fromEntries(request.headers.entries()),
    query: Object.fromEntries(url.searchParams.entries()),
    body: parsedBody,
  } as unknown as NextApiRequest;

  let status = 200;
  let body: BodyInit | null = null;
  const headers = new Headers();
  let handled = false;

  const res = {
    status(code: number) {
      status = code;
      return res;
    },
    json(data: unknown) {
      headers.set("content-type", "application/json");
      body = JSON.stringify(data);
      handled = true;
      return res;
    },
    send(data: unknown) {
      body = data as BodyInit;
      handled = true;
      return res;
    },
    end(data?: unknown) {
      if (data !== undefined) body = data as BodyInit;
      handled = true;
      return res;
    },
    setHeader(name: string, value: string | number) {
      headers.set(name, String(value));
      return res;
    },
    getHeader(name: string) {
      return headers.get(name) ?? undefined;
    },
  } as unknown as NextApiResponse;

  await handler(req, res);

  if (!handled) {
    return new NextResponse(null, { status });
  }
  return new NextResponse(body, { status, headers });
}
