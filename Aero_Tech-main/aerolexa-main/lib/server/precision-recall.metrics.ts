/**
 * Precision & Recall Metrics Calculation
 * Standalone function - no Prisma dependency
 * Measures matching engine accuracy against a labelled test dataset.
 */

interface BankRow {
  description: string;
  amount: number;
}

interface GroundTruth {
  description: string;
  amount: number;
  matchType: string;
}

interface TestCase {
  bankRows: BankRow[];
  groundTruth: GroundTruth[];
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
}

/**
 * Calculate precision and recall metrics against ground truth
 */
export function calculateMetrics(tests: TestCase[]): MetricsResult {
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
  const precision = totalTP > 0 ? totalTP / (totalFP + totalTP) : 1;
  const recall = totalTP > 0 ? totalTP / (totalFN + totalTP) : 1;
  const f1Score = (precision + recall) > 0 ? (2 * precision * recall) / (precision + recall) : 1;

  // Calculate per-type metrics
  const byMatchType: Record<string, { precision: number; recall: number; f1Score: number; count: number }> = {};
  Object.keys(tpByType).forEach((type) => {
    const tp = tpByType[type] || 0;
    const fp = fpByType[type] || 0;
    const p = tp > 0 ? tp / (tp + fp) : 1;
    const r = totalFN > 0 ? tp / (tp + totalFN) : 1;
    const f = (p + r) > 0 ? (2 * p * r) / (p + r) : 1;
    byMatchType[type] = { precision: Number(p.toFixed(4)), recall: Number(r.toFixed(4)), f1Score: Number(f.toFixed(4)), count: tp };
  });

  // Per-ledger metrics
  const perLedger = ledgerStats.size; // Simplified - could expand if needed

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
  };
}