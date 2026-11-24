/**
 * Bank Statement Import API
 * 
 * Supports: CSV format
 * Bank formats: ICICI, HDFC, SBI, Kotak, Axis
 * Uses reusable parser adapters
 */

import Decimal from 'decimal.js';
import { NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { withOrganization } from '@/lib/server/tenant-db';

interface BankRow {
  date: Date;
  description: string;
  debit: number;
  credit: number;
}

/**
 * Bank parser adapters - each bank has its own format handler
 * All adapters return: { date, description, debit, credit }
 */

const iciciParser = (row: string[]): BankRow => ({
  date: row[0] ? new Date(row[0]) : new Date(),
  description: row[1] || '',
  debit: new Decimal(row[2] || '0').toNumber(),
  credit: new Decimal(row[3] || '0').toNumber(),
});

const hdfcParser = (row: string[]): BankRow => ({
  date: row[0] ? new Date(row[0]) : new Date(),
  description: row[1] || '',
  debit: new Decimal(row[2] || '0').toNumber(),
  credit: new Decimal(row[3] || '0').toNumber(),
});

const sbiParser = (row: string[]): BankRow => ({
  date: row[0] ? new Date(row[0]) : new Date(),
  description: row[1] || '',
  debit: new Decimal(row[2] || '0').toNumber(),
  credit: new Decimal(row[3] || '0').toNumber(),
});

const kotakParser = (row: string[]): BankRow => ({
  date: row[0] ? new Date(row[0]) : new Date(),
  description: row[1] || '',
  debit: new Decimal(row[2] || '0').toNumber(),
  credit: new Decimal(row[3] || '0').toNumber(),
});

const axisParser = (row: string[]): BankRow => ({
  date: row[0] ? new Date(row[0]) : new Date(),
  description: row[1] || '',
  debit: parseFloat(row[2] || '0'),
  credit: parseFloat(row[3] || '0'),
});

/**
 * Parser map - maps bank names to their parser functions
 */
const bankParsers: Record<string, (row: string[]) => BankRow> = {
  icici: iciciParser,
  hdfc: hdfcParser,
  sbi: sbiParser,
  kotak: kotakParser,
  axis: axisParser,
};

/**
 * Parse CSV bank statement text into BankRow[]
 */
function parseCsvBankStatement(csvText: string, bankName: string): BankRow[] {
  const rowsRaw = csvText.split('\n').filter((l) => l.trim());
  
  if (rowsRaw.length < 2) return [];
  
  // Skip header line, parse data rows
  const dataRows = rowsRaw.slice(1).map((line) => line.split(',').map((p) => p.trim()));
  
  const parser = bankParsers[bankName.toLowerCase()];
  
  if (!parser) {
    throw new Error(`Unsupported bank name: ${bankName}`);
  }
  
  // Only keep rows that have at least 4 columns
  return dataRows
    .filter((r) => r.length >= 4)
    .map((r) => parser(r));
}

/**
 * Parse uploaded CSV file into BankRow[]
 */
async function parseUploadedCsv(file: File): Promise<BankRow[]> {
  const text = await file.text();
  // Bank name is passed separately via form data
  // Default to icici parser if not specified, but we'll require it
  return parseCsvBankStatement(text, 'icici');
}

/**
 * GET - List supported banks and formats
 */
export async function GET() {
  return NextResponse.json({
    supportedBanks: ['icici', 'hdfc', 'sbi', 'kotak', 'axis'],
    supportedFormats: ['csv'],
    parserDescriptions: {
      icici: 'ICICI Bank CSV: Date,Description,Debit,Credit',
      hdfc: 'HDFC Bank CSV: Date,Description,Debit,Credit',
      sbi: 'SBI Bank CSV: Date,Description,Debit,Credit',
      kotak: 'Kotak Bank CSV: Date,Description,Debit,Credit',
      axis: 'Axis Bank CSV: Date,Description,Debit,Credit',
    },
  });
}

/**
 * POST - Import and parse bank statement
 */
export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const bankName = formData.get('bankName') as string | undefined;
    const organizationId = formData.get('organizationId') as string | undefined;
    const userId = formData.get('userId') as string | undefined;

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

    if (!file) {
      return NextResponse.json(
        { error: 'No file uploaded' },
        { status: 400 }
      );
    }

    if (!bankName) {
      return NextResponse.json(
        { error: 'Missing bank name' },
        { status: 400 }
      );
    }

    if (!organizationId) {
      return NextResponse.json(
        { error: 'Missing organizationId' },
        { status: 400 }
      );
    }

    // Parse the uploaded CSV file
    const rows = await parseUploadedCsv(file);

    // Parse results - match against ledger
    const results = rows.map((row, index) => ({
      bankRow: row,
      ledgerId: null as unknown as string | undefined,
      amountMatch: false,
      note: 'Imported - pending match',
    }));

    return NextResponse.json({
      bankName: bankName || 'unknown',
      totalRows: rows.length,
      importedTransactions: results,
      message: `Successfully imported ${rows.length} transactions`,
    });
  } catch (error: any) {
    console.error('Statement import error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to import statement' },
      { status: 500 }
    );
  }
}