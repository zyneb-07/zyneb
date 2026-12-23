import { describe, expect, it } from "@jest/globals";

import {
  buildAccountGroupTree,
  buildBookAccountTree,
  type AccountGroupRow,
  type AccountRow,
  type BookAccountRow,
} from "@/lib/server/coa-hierarchy";

describe("buildAccountGroupTree", () => {
  const groups: AccountGroupRow[] = [
    {
      id: "g1",
      name: "Assets",
      code: "1000",
      parentId: null,
      classification: "ASSETS",
      kind: "GROUP",
      isPostable: false,
      isActive: true,
    },
    {
      id: "g2",
      name: "Current Assets",
      code: "1100",
      parentId: "g1",
      classification: "CURRENT_ASSET",
      kind: "GROUP",
      isPostable: false,
      isActive: true,
    },
    {
      id: "g3",
      name: "Bank Accounts",
      code: "1110",
      parentId: "g2",
      classification: "BANK_ACCOUNT",
      kind: "LEDGER",
      isPostable: true,
      isActive: true,
    },
  ];
  const accounts: AccountRow[] = [
    {
      id: "a2",
      code: "1112",
      name: "HDFC Current",
      groupId: "g3",
      parentId: null,
      classification: "BANK_ACCOUNT",
      normalBalance: "DEBIT",
      isPostable: true,
      isActive: true,
    },
    {
      id: "a1",
      code: "1111",
      name: "ICICI Current",
      groupId: "g3",
      parentId: null,
      classification: "BANK_ACCOUNT",
      normalBalance: "DEBIT",
      isPostable: true,
      isActive: true,
    },
  ];

  it("nests groups, ledgers and accounts by parentId, sorted by code", () => {
    const tree = buildAccountGroupTree(groups, accounts);
    expect(tree).toHaveLength(1);
    expect(tree[0]).toMatchObject({ id: "group:g1", name: "Assets" });
    const current = tree[0]!.children[0]!;
    expect(current.id).toBe("group:g2");
    const bank = current.children[0]!;
    expect(bank.id).toBe("group:g3");
    expect(bank.children.map((node) => node.name)).toEqual(["ICICI Current", "HDFC Current"]);
    expect(bank.children[0]!.code).toBe("1111");
  });

  it("handles an account child of another account", () => {
    const child: AccountRow = {
      ...accounts[0]!,
      id: "a3",
      code: "1112.1",
      name: "HDFC Collection",
      parentId: "a2",
    };
    const tree = buildAccountGroupTree(groups, [accounts[0]!, accounts[1]!, child]);
    const bank = tree[0]!.children[0]!.children[0]!;
    const hdfc = bank.children[1]!;
    expect(hdfc.name).toBe("HDFC Current");
    expect(hdfc.children[0]!.name).toBe("HDFC Collection");
  });

  it("returns an empty tree when there are no groups or accounts", () => {
    expect(buildAccountGroupTree([], [])).toEqual([]);
  });
});

describe("buildBookAccountTree", () => {
  const rows: BookAccountRow[] = [
    { id: "b2", code: "1020", name: "Plant and Machinery", type: "asset", category: "fixed-assets" },
    { id: "b1", code: "1010", name: "Land and Buildings", type: "asset", category: "fixed-assets" },
    { id: "b3", code: "4010", name: "Sales", type: "income", category: "sales" },
    { id: "b4", code: "1011", name: "Office Building", type: "asset", category: "fixed-assets" },
  ];

  it("groups by type then category, sorted by code", () => {
    const tree = buildBookAccountTree(rows);
    expect(tree.map((node) => node.name)).toEqual(["Asset", "Income"]);
    const asset = tree[0]!;
    expect(asset.children[0]!.name).toBe("Fixed Assets");
    expect(asset.children[0]!.children.map((node) => node.name)).toEqual([
      "Land and Buildings",
      "Office Building",
      "Plant and Machinery",
    ]);
    expect(tree[1]!.children[0]!.name).toBe("Sales");
  });
});
