-- Firm expenses for the profitability view (PostgreSQL dialect).

CREATE TABLE "PracticeExpense" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "expenseDate" TEXT NOT NULL,
    "paidTo" TEXT,
    "reference" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PracticeExpense_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PracticeExpense_organizationId_expenseDate_idx"
    ON "PracticeExpense"("organizationId", "expenseDate");
CREATE INDEX "PracticeExpense_organizationId_category_idx"
    ON "PracticeExpense"("organizationId", "category");
CREATE INDEX "PracticeExpense_createdById_idx"
    ON "PracticeExpense"("createdById");

ALTER TABLE "PracticeExpense"
    ADD CONSTRAINT "PracticeExpense_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
