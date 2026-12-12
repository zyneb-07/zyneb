-- Firm expenses for the profitability view, SQLite dialect.
CREATE TABLE "PracticeExpense" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "expenseDate" TEXT NOT NULL,
    "paidTo" TEXT,
    "reference" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PracticeExpense_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PracticeExpense_organizationId_expenseDate_idx"
    ON "PracticeExpense"("organizationId", "expenseDate");
CREATE INDEX "PracticeExpense_organizationId_category_idx"
    ON "PracticeExpense"("organizationId", "category");
CREATE INDEX "PracticeExpense_createdById_idx"
    ON "PracticeExpense"("createdById");
