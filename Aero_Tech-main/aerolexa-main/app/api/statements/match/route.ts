/**
 * Bank Statement Matching API
 * 
 * Implement matching engine with:
 * - Exact amount matching
 * - Reference matching  
 * - Date-window matching
 * - Narration similarity
 * - Configurable matching weights
 * - Duplicate detection
 * - Unmatched transaction identification
 */

import { NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { withOrganization } from '@/lib/server/tenant-db';

interface MatchResult {
  bankRow: {
    date: Date;
    description: string;
    debit: number;
    credit: number;
  };
  ledgerId?: string;
  ledgerDescription?: string;
  amountMatch: boolean;
  referenceMatch: boolean;
  dateMatch: boolean;
  narrationScore: number; // 0-1 confidence score
  note?: string;
}

/**
 * Match bank rows against ledger invoices
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { bankRows, ledgerInvoices, options, organizationId, userId } = body;

    // Auth guard: verify user belongs to organization
    const member = await withOrganization(organizationId, async (tx) =>
      tx.organizationMember.findFirst({
        where: { organizationId, userId },
      })
    );
    if (!member || !['OWNER', 'ADMIN'].includes(member.role)) {
      return NextResponse.json(
        { error: 'Forbidden: insufficient organization privileges' },
        { status: 403 }
      );
    }

    if (!bankRows || !Array.isArray(bankRows)) {
      return NextResponse.json(
        { error: 'bankRows array is required' },
        { status: 400 }
      );
    }

    if (!ledgerInvoices || !Array.isArray(ledgerInvoices)) {
      return NextResponse.json(
        { error: 'ledgerInvoices array is required' },
        { status: 400 }
      );
    }

    const matchWindowDays = options?.dateWindowDays || 3;
    const minNarrationScore = options?.minNarrationScore || 0.6;

    const results: MatchResult[] = [];

    for (const bankRow of bankRows) {
      let bestMatch: MatchResult | null = null;
      let bestScore = 0;

      for (const invoice of ledgerInvoices) {
        const score = calculateMatchScore(bankRow, invoice, matchWindowDays, minNarrationScore);

        if (score > bestScore && score > 0) {
          bestScore = score;
          bestMatch = {
            bankRow,
            ledgerId: invoice.id,
            ledgerDescription: invoice.description,
            amountMatch: Math.abs(invoice.amount - bankRow.debit) < 0.01,
            referenceMatch: (invoice.description || '').toLowerCase().includes((bankRow.description || '').toLowerCase()),
            dateMatch: invoice.date ? Math.abs((bankRow.date.getTime() - invoice.date.getTime()) / (1000 * 60 * 60 * 24)) <= matchWindowDays : false,
            narrationScore: score,
            note: generateMatchNote(bankRow, invoice, score),
          };
          bestScore = score;
        }
      }

      if (bestMatch) {
        results.push(bestMatch);
      } else {
        // No match found - unmatched transaction
        results.push({
          bankRow,
          amountMatch: false,
          referenceMatch: false,
          dateMatch: false,
          narrationScore: 0,
          note: 'No ledger match found',
        });
      }
    }

    // Detect duplicates - same bank transaction amount matched to multiple ledger entries
    const amountToLedgerIds = new Map<string, string[]>();
    results.forEach((result, index) => {
      if (result.ledgerId) {
        const amountKey = result.bankRow.debit.toString();
        if (!amountToLedgerIds.has(amountKey)) {
          amountToLedgerIds.set(amountKey, []);
        }
        amountToLedgerIds.get(amountKey)!.push(result.ledgerId!);
      }
    });

    const potentialDuplicates: Array<{ bankRowIndex?: number; matchedLedgerIds: string[]; suggestions: string[] }> = [];

    amountToLedgerIds.forEach((ledgerIds, amount) => {
      if (ledgerIds.length > 1) {
        const firstIndex = results.findIndex(r => r.ledgerId && r.bankRow.debit.toString() === amount);
        potentialDuplicates.push({
          bankRowIndex: firstIndex,
          matchedLedgerIds: ledgerIds,
          suggestions: [
            'Multiple ledger entries match same bank amount - review required',
            'Check for split transactions or duplicate entries',
            'Verify which ledger entry is the correct match',
          ],
        });
      }
    });

    return NextResponse.json({
      results,
      potentialDuplicates: potentialDuplicates.length > 0 ? potentialDuplicates : undefined,
      summary: {
        totalImported: bankRows.length,
        matched: results.filter(r => r.ledgerId).length,
        unmatched: results.filter(r => !r.ledgerId).length,
        highConfidence: results.filter(r => r.narrationScore >= 0.8).length,
      },
    });
  } catch (error: any) {
    console.error('Statement matching error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to match statements' },
      { status: 500 }
    );
  }
}

/**
 * Calculate match score between a bank row and ledger invoice
 */
function calculateMatchScore(
  bankRow: { date: Date; description: string; debit: number; credit: number },
  invoice: { id: string; description: string; amount: number; date?: Date },
  windowDays: number,
  minScore: number
): number {
  let score = 0;
  const maxScore = 1.0;

  // 1. Amount match (highest weight)
  const amountDiff = Math.abs(invoice.amount - bankRow.debit);
  if (amountDiff < 0.01) {
    score += 0.4;
  }

  // 2. Reference/description match
  const descLower = (bankRow.description || '').toLowerCase();
  const invLower = (invoice.description || '').toLowerCase();
  if (invLower.includes(descLower) || descLower.includes(invLower)) {
    score += 0.25;
  } else if (invLower.split(' ').some(w => descLower.split(' ').includes(w))) {
    score += 0.15;
  }

  // 3. Date window match
  if (invoice.date) {
    const dateDiffDays = Math.abs(
      (bankRow.date.getTime() - invoice.date.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (dateDiffDays <= windowDays) {
      score += 0.2;
    } else if (dateDiffDays <= windowDays * 2) {
      score += 0.1;
    }
  }

  // 4. Narration similarity (keyword overlap)
  const bankWords = (bankRow.description || '').toLowerCase().split(' ').filter(w => w.length > 2);
  const invWords = (invoice.description || '').toLowerCase().split(' ').filter(w => w.length > 2);
  const commonWords = bankWords.filter(w => invWords.includes(w));
  if (commonWords.length > 0) {
    const similarity = commonWords.length / Math.max(bankWords.length, invWords.length, 1);
    score += 0.15 * similarity;
  }

  return Math.min(score, maxScore);
}

/**
 * Generate human-readable match note
 */
function generateMatchNote(
  bankRow: { date: Date; description: string; debit: number; credit: number },
  invoice: { id: string; description: string; amount: number; date?: Date },
  score: number
): string | undefined {
  const parts: string[] = [];

  if (score >= 0.8) {
    parts.push('High confidence match');
  } else if (score >= 0.6) {
    parts.push('Medium confidence match');
  } else {
    parts.push('Low confidence match - manual review required');
  }

  const amountDiff = Math.abs(invoice.amount - bankRow.debit);
  if (amountDiff > 0.01) {
    parts.push(`Amount differs by ₹${amountDiff.toFixed(2)}`);
  }

  if (invoice.date) {
    const dateDiff = Math.round(
      (bankRow.date.getTime() - invoice.date.getTime()) / (1000 * 60 * 60 * 24)
    );
    parts.push(`Date difference: ${dateDiff} days`);
  }

  return parts.join('. ');
}

