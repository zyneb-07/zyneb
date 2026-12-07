/**
 * ErrorReport visibility + redaction.
 *
 * `ErrorReport` is deliberately instance-wide operational data: no FK to
 * Workspace and no RLS policy, so its tenancy rule lives in the application.
 * These tests pin that rule (an operator sees everything, a tenant sees only its
 * own rows) and the redaction that now runs on client-supplied error text.
 *
 * Scope of what this proves: the pure functions. It does not exercise the route
 * wiring or the database — that needs the API harness and a scratch Postgres.
 */

import { errorReportScope, redact } from "@/lib/server/error-tracking";

describe("errorReportScope", () => {
  it("lets an instance operator read every report", () => {
    expect(errorReportScope({ isAdmin: true, workspace: { id: "ws_a" } })).toEqual({});
  });

  it("restricts a normal caller to their own workspace", () => {
    expect(errorReportScope({ isAdmin: false, workspace: { id: "ws_a" } })).toEqual({
      workspaceId: "ws_a",
    });
  });

  it("never returns an unscoped filter for a non-operator", () => {
    // The regression this guards: an empty scope + no other predicate meant
    // `findMany({})` returned every tenant's paths, messages and user ids.
    const scope = errorReportScope({ isAdmin: false, workspace: { id: "ws_b" } });
    expect(Object.keys(scope)).toContain("workspaceId");
    expect(scope.workspaceId).toBe("ws_b");
  });
});

describe("redact", () => {
  it("removes addresses, bearer tokens and query-string secrets", () => {
    const input =
      "failed for priya.sharma@example.co.in via Bearer abcdef1234567890 at /api/x?token=superSecret123&ok=1";
    const output = redact(input);
    expect(output).not.toContain("priya.sharma@example.co.in");
    expect(output).not.toContain("abcdef1234567890");
    expect(output).not.toContain("superSecret123");
    expect(output).toContain("[email]");
    expect(output).toContain("[redacted]");
  });

  it("remove cuid/uuid identifiers so an error cannot point at a record", () => {
    const cuid = "clx1234567890abcdefghijkl";
    const uuid = "3f2504e0-4f89-11d3-9a0c-0305e82c3301";
    const output = redact(`record ${cuid} / ${uuid} failed`);
    expect(output).not.toContain(cuid);
    expect(output).not.toContain(uuid);
    expect(output).toContain("[id]");
  });
});
