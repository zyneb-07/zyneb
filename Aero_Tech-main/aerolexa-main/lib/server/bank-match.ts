/** 
 * Bank‑statement auto‑match library. 
 * Takes a raw CSV text and a bank name, normalises the rows, 
 * and attempts to match each row against the ledger invoices 
 * stored in Prisma. 
 * 
 * Exported function: matchBankStatement(workspaceId, csvText, bankName) 
 * Returns an array of { bankRow, ledgerId?, amountMatch, note }. 
 */ 
import { prisma } from '@/lib/db'; 

/** 
 * A row from a bank statement CSV. 
 */ 
export interface BankRow { 
  date: Date; 
  description: string; 
  debit: number; 
  credit: number; 
} 

export interface MatchResult { 
  bankRow: BankRow; 
  ledgerId?: string; 
  ledgerDescription?: string; 
  amountMatch: boolean; 
  note?: string; 
} 

/** 
 * Simple CSV splitter – first line is header, subsequent lines have 
 * Date,Description,Debit,Credit (comma‑separated). 
 */ 
function splitCsvRows(csvText: string): string[][] { 
  const lines = csvText.split('\n').filter((l) => l.trim()); 
  if (lines.length < 2) return []; 
  // skip header line 
  return lines.slice(1).map((line) => line.split(',').map((p) => p.trim())); 
} 

/** 
 * Parser map – each entry maps a row (as [date,description,debit,credit]) to BankRow. 
 * All accesses to array elements are guarded with fallback defaults. 
 */ 
const bankParsers: Record<  string,  (row: string[]) => BankRow> = { 
  icici: (row) => ({ 
    date: new Date(row[0] || '1970-01-01'), 
    description: row[1] || '', 
    debit: parseFloat(row[2] || '0'), 
    credit: parseFloat(row[3] || '0'), 
  }), 
  hdfc: (row) => ({ 
    date: new Date(row[0] || '1970-01-01'), 
    description: row[1] || '', 
    debit: parseFloat(row[2] || '0'), 
    credit: parseFloat(row[3] || '0'), 
  }), 
  sbi: (row) => ({ 
    date: new Date(row[0] || '1970-01-01'), 
    description: row[1] || '', 
    debit: parseFloat(row[2] || '0'), 
    credit: parseFloat(row[3] || '0'), 
  }), 
  // add more as needed 
}; 

/** 
 * Parse CSV into BankRow[] using the selected bank parser. 
 */ 
export function parseCsvBankStatement(csvText: string, bankName: string): BankRow[] { 
  const rowsRaw = splitCsvRows(csvText); 
  const parser = bankParsers[bankName]; 
  if (!parser) { 
    throw new Error(`Unsupported bank name: ${bankName}`); 
  } 
  // Only keep rows that have at least 4 columns; otherwise skip them. 
  return rowsRaw 
    .filter((r) => r.length >= 4) 
    .map((r) => parser(r)); 
} 

/** 
 * Calculate a match score between a bank row and a ledger invoice. 
 * Score components: 
 *   - amountMatch: 0.4 weight, exact match 
 *   - referenceMatch: 0.3 weight, substring match on description 
 *   - dateProximity: 0.3 weight, within 7 days 
 */ 
export function calculateMatchScore( 
  bankRow: BankRow, 
  ledgerInvoice: { amount: number; date: Date; description: string }, 
  daysDiff: number, 
  refWeight: number = 0.6 
): number { 
  const amountMatch = bankRow.debit === ledgerInvoice.amount ? 1 : 0; 
  const refMatch = 
    ledgerInvoice.description.toLowerCase().includes(bankRow.description.toLowerCase()) ? 1 : 0; 
  const dateProximity = daysDiff <= 7 ? 1 : daysDiff <= 30 ? 0.5 : 0; 
  return amountMatch * 0.4 + refMatch * refWeight * 0.3 + dateProximity * 0.3; 
} 

/** 
 * Generate a human-readable note for a match result. 
 */ 
export function generateMatchNote( 
  bankRow: BankRow, 
  ledgerInvoice: { amount: number; date: Date; description: string }, 
  confidence: number 
): string { 
  const parts: string[] = []; 
 
  if (confidence >= 0.9) { 
    parts.push('High confidence match'); 
  } else if (confidence >= 0.7) { 
    parts.push('Good match'); 
  } else if (confidence >= 0.5) { 
    parts.push('Partial match'); 
  } 
 
  const amountDiff = Math.abs(bankRow.debit - ledgerInvoice.amount); 
  if (amountDiff > 0.5) { 
    parts.push(`Amount differs by ₹${amountDiff.toFixed(2)}`); 
  } 
 
  const dateDiff = Math.abs( 
    (bankRow.date.getTime() - ledgerInvoice.date.getTime()) / (1000 * 60 * 60 * 24) 
  ); 
  if (dateDiff > 7) { 
    parts.push(`Date difference of ${Math.round(dateDiff)} days`); 
  } 
 
  return parts.join('. '); 
} 

/** 
 * Main entry point – match a full statement. 
 * 
 * @param workspaceId Ledgerly workspace id 
 * @param csvText     Raw CSV text uploaded by the user 
 * @param bankName    One of 'icici' | 'hdfc' | 'sbi' | 'kotak' | 'axis' 
 * @returns MatchResult[] 
 */ 
export async function matchBankStatement( 
  workspaceId: string, 
  csvText: string, 
  bankName: string 
): Promise<MatchResult[]> { 
  // 1️⃣  Parse the CSV. 
  const rows: BankRow[] = parseCsvBankStatement(csvText, bankName); 

  // 2️⃣  For each row, try to find a ledger invoice by description/substring match 
  //     and by amount proximity (< 1 c). 
  const results: MatchResult[] = []; 

  for (const row of rows) { 
    const ledger = await prisma.invoice.findFirst({ 
      where: { 
        workspaceId, 
        OR: [ 
          { description: { contains: row.description } }, 
          { notes: { contains: row.description } }, 
        ], 
      }, 
      select: { id: true, description: true, amount: true }, 
    }); 

    if (ledger) { 
      const amountDiff = Math.abs(row.debit - ledger.amount); 
      const amountMatch = amountDiff < 0.01; // within one paisa 
      results.push({ 
        bankRow: row, 
        ledgerId: ledger.id, 
        ledgerDescription: ledger.description, 
        amountMatch, 
        note: amountMatch ? 'Matched' : `Amount differ by ₹${amountDiff.toFixed(2)}`, 
      }); 
    } else { 
      results.push({ 
        bankRow: row, 
        ledgerId: null as unknown as string, 
        amountMatch: false, 
        note: 'No ledger match', 
      }); 
    } 
  } 

  return results; 
}