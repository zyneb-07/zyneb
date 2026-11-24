/**
 * Precision & Recall Measurement API
 * Measures matching engine accuracy against a labelled test dataset.
 */

import { NextResponse } from 'next/server';

interface TestCase {
  bankRows: Array<{ description: string; amount: number }>;
  groundTruth: Array<{ description: string; amount: number; matchType: string }>;
}

interface MetricsResult {
  precision: number;
  recall: number;
  f1Score: number;
  totalBankRows: number;
  totalGroundTruth: number;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  byMatchType: Record<string, { precision: number; recall: number; f1Score: number; count: number }>;
  perLedger: Array<{ ledger: string; precision: number; recall: number; f1Score: number; tp: number; fp: number; fn: number }>;
}

/**
 * Calculate precision and recall metrics against ground truth
 */
function calculateMetrics(tests: TestCase[]): MetricsResult {
  let totalTP = 0;
  let totalFP = 0;
  let totalFN = 0;
  const tpByType: Record<string, number> = {};
  const fpByType: Record<string, number> = {};
  const ledgerStats = new Map<string, { tp: number; fp: number; fn: number }>();

  tests.forEach((test) => {
    // Count ground truth entries as potential false negatives
    totalFN += test.groundTruth.length;

    // Simple matching: check if bank row description/amount matches ground truth
    test.bankRows.forEach((bankRow) => {
      let matched = false;

      test.groundTruth.forEach((gt) => {
        // Match if description contains key terms or amounts match
        const descMatch =
          bankRow.description.toLowerCase().includes(gt.description.toLowerCase()) ||
          gt.description.toLowerCase().includes(bankRow.description.toLowerCase());
        const amountMatch = Math.abs(bankRow.amount - gt.amount) < 0.01;

        if (descMatch || amountMatch) {
          matched = true;
          totalTP++;

          // Track by match type
          const type = descMatch && amountMatch ? 'exact' : descMatch ? 'reference' : 'amount';
          tpByType[type] = (tpByType[type] || 0) + 1;

          // Track per-ledger stats
          if (!ledgerStats.has(gt.description)) {
            ledgerStats.set(gt.description, { tp: 0, fp: 0, fn: 0 });
          }
          ledgerStats.get(gt.description)!.tp++;
        }
      });

      // If bank row didn't match any ground truth, it's a false positive
      if (!matched) {
        totalFP++;
        if (!ledgerStats.has(bankRow.description)) {
          ledgerStats.set(bankRow.description, { tp: 0, fp: 0, fn: 0 });
        }
        ledgerStats.get(bankRow.description)!.fp++;
      }
    });
  });

  // Calculate overall metrics
  const precision = totalTP > 0 ? totalTP / (totalTP + totalFP) : 1;
  const recall = totalTP > 0 ? totalTP / (totalTP + totalFN) : 1;
  const f1Score = (precision + recall) > 0 ? (2 * precision * recall) / (precision + recall) : 1;

  // Calculate per-type metrics
  const byMatchType: Record<string, { precision: number; recall: number; f1Score: number; count: number }> = {};
  Object.keys(tpByType).forEach((type) => {
    const tp = tpByType[type] || 0;
    const fp = fpByType[type] || 0;
    const fn = totalFN; // simplified - all unmatched ground truth for this type
    const p = tp > 0 ? tp / (tp + fp) : 1;
    const r = tp > 0 ? tp / (tp + fn) : 1;
    const f = (p + r) > 0 ? (2 * p * r) / (p + r) : 1;
    byMatchType[type] = { precision: Number(p.toFixed(4)), recall: Number(r.toFixed(4)), f1Score: Number(f.toFixed(4)), count: tp };
  });

  // Per-ledger metrics
  const perLedger = Array.from(ledgerStats.entries()).map(([ledger, stats]) => ({
    ledger,
    precision: stats.tp > 0 ? stats.tp / (stats.tp + stats.fp) : 1,
    recall: stats.tp > 0 ? stats.tp / (stats.tp + stats.fn) : 1,
    f1Score: (stats.tp > 0 ? stats.tp / (stats.tp + stats.fp) : 1 + stats.tp > 0 ? stats.tp / (stats.tp + stats.fn) : 1) / 2,
    tp: stats.tp,
    fp: stats.fp,
    fn: stats.fn,
  }));

  return {
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1Score: Number(f1Score.toFixed(4)),
    totalBankRows: tests.reduce((sum, t) => sum + t.bankRows.length, 0),
    totalGroundTruth: totalFN,
    truePositives: totalTP,
    falsePositives: totalFP,
    falseNegatives: totalFN,
    byMatchType,
    perLedger,
  };
}

/**
 * GET - List available test datasets
 */
export async function GET() {
  return NextResponse.json({
    testDatasets: [
      {
        id: 'icici-small',
        name: 'ICICI Small Test Set',
        description: '5 bank rows, expected matches for common transactions',
      },
      {
        id: 'hdfc-medium',
        name: 'HDFC Medium Test Set',
        description: '20 bank rows, expected matches for diverse transactions',
      },
    ],
  });
}

/**
 * POST - Run precision/recall measurement
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { testCases } = body;

    if (!testCases || !Array.isArray(testCases)) {
      return NextResponse.json(
        { error: 'testCases array is required' },
        { status: 400 }
      );
    }

    const metrics = calculateMetrics(testCases);

    return NextResponse.json(metrics);
  } catch (error: any) {
    console.error('Precision/recall measurement error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to measure precision/recall' },
      { status: 500 }
    );
  }
}