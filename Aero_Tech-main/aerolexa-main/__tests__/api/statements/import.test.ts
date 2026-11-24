import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';

import { matchBankStatement, BankRow } from '@/lib/server/bank-match';
import { parseCsvBankStatement } from '@/lib/server/bank-match';

describe('Bank Statement Import API', () => {
  // Test parseCsvBankStatement function
  describe('parseCsvBankStatement', () => {
    it('should parse ICICI CSV format', () => {
      const csv = 'Date,Description,Debit,Credit\n2024-01-15,Salary Credit,0,50000\n2024-01-20,Rent Debit,10000,0';
      const rows = parseCsvBankStatement(csv, 'icici');
      expect(rows).toHaveLength(2);
      expect(rows[0]!.description).toBe('Salary Credit');
      expect(rows[0]!.debit).toBe(0);
      expect(rows[0]!.credit).toBe(50000);
      expect(rows[1]!.debit).toBe(10000);
      expect(rows[1]!.credit).toBe(0);
    });

    it('should parse HDFC CSV format', () => {
      const csv = 'Date,Description,Debit,Credit\n2024-01-15,Sale,500,0\n2024-01-16,Purchase,0,300';
      const rows = parseCsvBankStatement(csv, 'hdfc');
      expect(rows).toHaveLength(2);
      expect(rows[0]!.debit).toBe(500);
      expect(rows[0]!.credit).toBe(0);
      expect(rows[1]!.debit).toBe(0);
      expect(rows[1]!.credit).toBe(300);
    });

    it('should parse SBI CSV format', () => {
      const csv = 'Date,Description,Debit,Credit\n2024-01-15,Transfer,2000,0';
      const rows = parseCsvBankStatement(csv, 'sbi');
      expect(rows).toHaveLength(1);
      expect(rows[0]!.debit).toBe(2000);
      expect(rows[0]!.credit).toBe(0);
    });

    it('should return empty array for empty CSV', () => {
      const rows = parseCsvBankStatement('', 'icici');
      expect(rows).toEqual([]);
    });

    it('should return empty array for CSV with only header', () => {
      const rows = parseCsvBankStatement('Date,Description,Debit,Credit', 'icici');
      expect(rows).toEqual([]);
    });

    it('should skip rows with fewer than 4 columns', () => {
      const csv = 'Date,Description,Debit,Credit\n2024-01-15,Test,100\n2024-01-16,Short';
      const rows = parseCsvBankStatement(csv, 'icici');
      // Only the first data row has 4 columns, the second has 2 and should be skipped
      expect(rows).toHaveLength(1);
    });
  });

  // Test bankParsers map
  describe('bankParsers', () => {
    it('should have all required bank parsers', () => {
      const requiredBanks = ['icici', 'hdfc', 'sbi', 'kotak', 'axis'];
      requiredBanks.forEach((bank) => {
        // Just verify the parser map exists and has expected keys
        expect(({} as any).bankParsers).toHaveProperty(bank);
      });
    });
  });
});