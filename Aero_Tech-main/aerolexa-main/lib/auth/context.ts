"use client";

import { useEffect, useState } from "react";

/**
 * Client-side view of the signed-in account.
 *
 * The server owns authentication (`lib/auth/guard.ts`): every API call is
 * authorized from the session cookie, so a client page never needs a token of
 * its own. It does need to know which organization it is looking at and which
 * role the user holds there, and both are already served by
 * `GET /api/organization` (`role`, `isOwner`). This hook reads that snapshot
 * alongside `GET /api/auth/session` so client pages can gate their UI on the
 * same facts the server enforces.
 */
export interface AuthData {
  user: { id: string | null; email: string | null; name: string | null };
  organization: { id: string; name: string } | null;
  organizationRole: string | null;
}

export interface AuthState {
  data: AuthData | null;
  loading: boolean;
}

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ data: null, loading: true });

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const [sessionResponse, organizationResponse] = await Promise.all([
          fetch("/api/auth/session", { credentials: "include" }),
          fetch("/api/organization", { credentials: "include" }),
        ]);

        const session = sessionResponse.ok ? await sessionResponse.json() : null;
        const organizationPayload = organizationResponse.ok
          ? await organizationResponse.json()
          : null;
        const organization = organizationPayload?.organization ?? null;

        if (cancelled) return;
        setState({
          data: {
            user: {
              id: session?.user?.id ?? null,
              email: session?.user?.email ?? null,
              name: session?.user?.name ?? null,
            },
            organization: organization
              ? { id: organization.id as string, name: organization.name as string }
              : null,
            organizationRole: (organization?.role as string | null) ?? null,
          },
          loading: false,
        });
      } catch {
        if (!cancelled) setState({ data: null, loading: false });
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
