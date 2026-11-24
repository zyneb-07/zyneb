import {
  canManageMember,
  hasPermission,
  permissionsForRole,
  roleRank,
} from "@/lib/server/firm-collaboration";

describe("firm collaboration", () => {
  it("grants the owner every permission", () => {
    expect(permissionsForRole("OWNER")).toHaveLength(7);
    expect(hasPermission("OWNER", "billing")).toBe(true);
    expect(hasPermission("OWNER", "manage-members")).toBe(true);
  });

  it("keeps billing out of the admin role", () => {
    expect(hasPermission("ADMIN", "billing")).toBe(false);
    expect(hasPermission("ADMIN", "approve-signoff")).toBe(true);
    expect(hasPermission("ADMIN", "manage-members")).toBe(true);
  });

  it("makes auditors read-only", () => {
    expect(permissionsForRole("AUDITOR").sort()).toEqual(["export-reports", "view-engagements"]);
    expect(hasPermission("AUDITOR", "create-engagements")).toBe(false);
    expect(hasPermission("AUDITOR", "approve-signoff")).toBe(false);
    expect(hasPermission(null, "view-engagements")).toBe(false);
  });

  it("enforces the role hierarchy", () => {
    expect(roleRank("OWNER")).toBeGreaterThan(roleRank("ADMIN"));
    expect(roleRank("ADMIN")).toBeGreaterThan(roleRank("MEMBER"));
    expect(roleRank("MEMBER")).toBeGreaterThan(roleRank("AUDITOR"));

    expect(canManageMember("OWNER", "ADMIN")).toBe(true);
    expect(canManageMember("ADMIN", "MEMBER")).toBe(true);
    expect(canManageMember("ADMIN", "ADMIN")).toBe(false);
    expect(canManageMember("MEMBER", "AUDITOR")).toBe(false);
    expect(canManageMember(null, "MEMBER")).toBe(false);
  });
});
