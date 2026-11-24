import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';

import { matchBankStatement } from '@/lib/server/bank-match';
import { calculateMatchScore, generateMatchNote } from '@/lib/server/bank-match';

describe('Bank Statement Matching', () => {
  describe('calculateMatchScore', () => {
    it('should give high score for exact amount match', () => {
      const bankRow = { date: new Date(), description: 'Rent', debit: 1000, credit: 0 };
      const invoice = { id: '1', description: 'Rent', amount: 1000, date: new Date() };
      const score = calculateMatchScore(bankRow, invoice, 3, 0.6);
      expect(score).toBeGreaterThan(0.7);
    });

    it('should give medium score for reference match only', () => {
      const bankRow = { date: new Date(), description: 'RENT', debit: 1000, credit: 0 };
      const invoice = { id: '1', description: 'Office Rent', amount: 999, date: new Date() };
      const score = calculateMatchScore(bankRow, invoice, 3, 0.6);
      expect(score).toBeGreaterThan(0.3);
      expect(score).toBeLessThanOrEqual(0.7);
    });

    it('should give low score for no match', () => {
      const bankRow = { date: new Date(), description: 'Unknown', debit: 1000, credit: 0 };
      const invoice = { id: '1', description: 'Completely Different', amount: 500, date: new Date() };
      const score = calculateMatchScore(bankRow, invoice, 3, 0.6);
      expect(score).toBeLessThan(0.3);
    });

    it('should consider date window', () => {
      const bankRow = { date: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000), description: 'Rent', debit: 1000, credit: 0 };
      const invoice = { id: '1', description: 'Rent', amount: 1000, date: new Date(Date.now()) };
      const score = calculateMatchScore(bankRow, invoice, 3, 0.6);
      // 3 days difference should give partial date score
      expect(score).toBeLessThan(1.0);
    });
  });

  describe('generateMatchNote', () => {
    it('should generate high confidence note', () => {
      const bankRow = { date: new Date(), description: 'Rent', debit: 1000, credit: 0 };
      const invoice = { id: '1', description: 'Rent', amount: 1000, date: new Date() };
      const note = generateMatchNote(bankRow, invoice, 0.9);
      expect(note).toContain('High confidence match');
    });

    it('should generate note about amount difference', () => {
      const bankRow = { date: new Date(), description: 'Rent', debit: 1000, credit: 0 };
      const invoice = { id: '1', description: 'Rent', amount: 1050, date: new Date() };
      const note = generateMatchNote(bankRow, invoice, 0.8);
      expect(note).toContain('Amount differs');
    });

    it('should generate note about date difference', () => {
      const bankRow = { date: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000), description: 'Rent', debit: 1000, credit: 0 };
      const invoice = { id: '1', description: 'Rent', amount: 1000, date: new Date() };
      const note = generateMatchNote(bankRow, invoice, 0.7);
      expect(note).toContain('Date difference');
    });
  });
});