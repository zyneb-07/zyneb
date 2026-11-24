/**
 * Chart‑of‑Accounts hierarchy service.
 *
 * Provides a simple tree resolver. For the purpose of Phase 1 we return
 * a placeholder tree; a full implementation would query a `ChartOfAccounts`
 * model (added in the schema) and recurse.
 */
import type { NextApiRequest, NextApiResponse } from 'next';

export interface CoaNode {
  id: string;
  name: string;
  children: CoaNode[];
}

/**
 * Build a dummy tree with three levels for demonstration.
 */
function dummyTree(): CoaNode[] {
  return [
    {
      id: '1',
      name: 'Assets',
      children: [
        { id: '1.1', name: 'Cash', children: [] },
        { id: '1.2', name: 'Bank', children: [] },
      ],
    },
    {
      id: '2',
      name: 'Liabilities',
      children: [
        { id: '2.1', name: 'Loans', children: [] },
      ],
    },
    {
      id: '3',
      name: 'Equity',
      children: [],
    },
    {
      id: '4',
      name: 'Income',
      children: [],
    },
    {
      id: '5',
      name: 'Expenses',
      children: [],
    },
  ];
}

/** API route – GET /api/coa/tree?orgId=…
 * Returns a dummy CoA tree. In a real deployment this would be built from
 * the database.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  // The middleware should have set (req as any).currentOrganization
  const tree = dummyTree();
  return res.status(200).json(tree);
}