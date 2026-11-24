import { NextResponse } from 'next/server';

import { matchBankStatement } from '@/lib/server/bank-match';

/**
 * Bank Statement Matching API (App Router).
 *
 * Accepts either multipart form data (`file`/`statement` + `workspaceId` +
 * `bankName`) or a JSON body (`workspaceId` + `bankName` + `csv`) and matches
 * the statement rows against the ledger.
 */
export async function POST(request: Request) {
  try {
    const contentType = request.headers.get('content-type') ?? '';
    let workspaceId: string | undefined;
    let bankName: string | undefined;
    let csvText: string | undefined;

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      workspaceId = (form.get('workspaceId') as string | null) ?? undefined;
      bankName = (form.get('bankName') as string | null) ?? undefined;

      const file = form.get('file') ?? form.get('statement');
      if (file instanceof File) {
        csvText = await file.text();
      } else if (typeof file === 'string') {
        csvText = file;
      }

      const csvField = form.get('csv');
      if (!csvText && typeof csvField === 'string') {
        csvText = csvField;
      }
    } else {
      const body = (await request.json()) as {
        workspaceId?: string;
        bankName?: string;
        csv?: string;
      };
      workspaceId = body.workspaceId;
      bankName = body.bankName;
      csvText = body.csv;
    }

    if (!workspaceId || !bankName) {
      return NextResponse.json(
        { error: 'missing workspaceId or bankName' },
        { status: 400 },
      );
    }

    if (!csvText) {
      return NextResponse.json({ error: 'no CSV data provided' }, { status: 400 });
    }

    const matches = await matchBankStatement(workspaceId, csvText, bankName);
    return NextResponse.json({ matches });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Bank match failed';
    console.error('Bank match error', e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
