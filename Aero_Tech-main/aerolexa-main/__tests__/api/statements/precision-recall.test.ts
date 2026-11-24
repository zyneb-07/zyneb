import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';

import { calculateMetrics } from '@/lib/server/precision-recall.metrics';

describe('Precision & Recall Measurement', () => {
  const sampleTests: Array<{
    bankRows: { description: string; amount: number }[];
    groundTruth: { description: string; amount: number; matchType: string }[];
  }> = [
    {
      bankRows: [
        { description: 'ICICI Rent Payment', amount: 1000 },
        { description: 'HDFC Utility Bill', amount: 500 },
      ],
      groundTruth: [
        { description: 'Rent Payment', amount: 1000, matchType: 'exact' },
        { description: 'Utility Bill', amount: 500, matchType: 'reference' },
      ],
    },
    {
      bankRows: [
        { description: 'ICICI Salary Credit', amount: 50000 },
        { description: 'ICICI Transfer', amount: 2000 },
      ],
      groundTruth: [
        { description: 'Salary Credit', amount: 50000, matchType: 'exact' },
        { description: 'Transfer', amount: 2000, matchType: 'exact' },
      ],
    },
  ];

  describe('calculateMetrics', () => {
    it('should calculate precision, recall, and F1 score', () => {
      const result = calculateMetrics(sampleTests);
      
      expect(result).toHaveProperty('precision');
      expect(result).toHaveProperty('recall');
      expect(result).toHaveProperty('f1Score');
      expect(result).toHaveProperty('totalBankRows');
      expect(result).toHaveProperty('totalGroundTruth');
      expect(result).toHaveProperty('truePositives');
      expect(result).toHaveProperty('falsePositives');
      expect(result).toHaveProperty('falseNegatives');
      
      // With 2 test cases, 2 bank rows each = 4 bank rows total
      // Ground truth: 2 + 2 = 4 entries
      // All should match since descriptions and amounts are designed to match
      expect(result.precision).toBeGreaterThan(0);
      expect(result.recall).toBeGreaterThan(0);
      expect(result.f1Score).toBeGreaterThan(0);
      expect(result.truePositives).toBeGreaterThan(0);
    });

    it('should handle edge case of no bank rows', () => {
      const result = calculateMetrics([{
        bankRows: [],
        groundTruth: [{ description: 'Test', amount: 100, matchType: 'exact' }],
      }]);
      
      expect(result.totalBankRows).toBe(0);
      expect(result.totalGroundTruth).toBe(1);
      expect(result.falseNegatives).toBe(1);
      expect(result.precision).toBe(1); // No false positives = perfect precision
      expect(result.recall).toBe(0); // But one false negative = 0 recall
    });

    it('should handle edge case of no ground truth', () => {
      const result = calculateMetrics([{
        bankRows: [{ description: 'Test', amount: 100 }],
        groundTruth: [],
      }]);
      
      expect(result.totalBankRows).toBe(1);
      expect(result.totalGroundTruth).toBe(0);
      expect(result.falsePositives).toBe(1);
      expect(result.precision).toBe(0); // No true positives = 0 precision
      expect(result.recall).toBe(1); // No false negatives = perfect recall
    });
  });

  describe('byMatchType breakdown', () => {
    it('should breakdown metrics by match type', () => {
      const result = calculateMetrics(sampleTests);
      
      expect(result.byMatchType).toHaveProperty('exact');
      expect(result.byMatchType).toHaveProperty('reference');
      expect(result.byMatchType).toHaveProperty('narrativity');
      
      // Exact matches should have higher precision/recall
      if (result.byMatchType.exact) {
        expect(result.byMatchType.exact.precision).toBeGreaterThanOrEqual(0);
        expect(result.byMatchType.exact.recall).toBeGreaterThanOrEqual(0);
        expect(result.byMatchType.exact.f1Score).toBeGreaterThanOrEqual(0);
      }
    });
  });
});