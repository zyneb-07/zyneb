-- Ledger, chart-of-accounts, multi-entity consolidation and marketplace tables.
--
-- These models have shipped in prisma/schema.prisma since the accounting and
-- consolidation phases, but no migration ever created their tables, so a freshly
-- migrated database failed with P2021 ("no such table") the moment the
-- chart-of-accounts or consolidation modules were used. The schema-drift gate
-- holds both shipped migration sets to every declared model.

-- CreateTable
CREATE TABLE "AccountGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "classification" TEXT NOT NULL,
    "parentId" TEXT,
    "code" TEXT,
    "isPostable" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "kind" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountGroup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccountGroup_organizationId_parentId_idx" ON "AccountGroup"("organizationId", "parentId");

-- CreateIndex
CREATE INDEX "AccountGroup_organizationId_code_idx" ON "AccountGroup"("organizationId", "code");

-- CreateIndex
CREATE INDEX "AccountGroup_organizationId_isActive_idx" ON "AccountGroup"("organizationId", "isActive");

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "parentId" TEXT,
    "classification" TEXT NOT NULL,
    "normalBalance" TEXT NOT NULL,
    "isPostable" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "openingBalance" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "currentBalance" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "organizationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Account_organizationId_code_key" ON "Account"("organizationId", "code");

-- CreateIndex
CREATE INDEX "Account_organizationId_isActive_idx" ON "Account"("organizationId", "isActive");

-- CreateIndex
CREATE INDEX "Account_organizationId_classification_idx" ON "Account"("organizationId", "classification");

-- CreateTable
CREATE TABLE "AccountBalanceSnapshot" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "balance" DECIMAL(65,30) NOT NULL,
    "asOf" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountBalanceSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccountBalanceSnapshot_accountId_asOf_key" ON "AccountBalanceSnapshot"("accountId", "asOf");

-- CreateIndex
CREATE INDEX "AccountBalanceSnapshot_accountId_asOf_idx" ON "AccountBalanceSnapshot"("accountId", "asOf");

-- CreateTable
CREATE TABLE "Entity" (
    "id" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "gstin" TEXT,
    "constitution" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "baseCurrency" TEXT NOT NULL DEFAULT 'INR',
    "country" TEXT,
    "state" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Entity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Entity_engagementId_gstin_idx" ON "Entity"("engagementId", "gstin");

-- CreateIndex
CREATE INDEX "Entity_engagementId_currency_idx" ON "Entity"("engagementId", "currency");

-- CreateIndex
CREATE INDEX "Entity_engagementId_isActive_idx" ON "Entity"("engagementId", "isActive");

-- CreateTable
CREATE TABLE "CurrencyConfig" (
    "id" TEXT NOT NULL,
    "entityId" TEXT,
    "engagementId" TEXT,
    "organizationId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "symbol" TEXT NOT NULL DEFAULT '₹',
    "isBase" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CurrencyConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CurrencyConfig_engagementId_currency_key" ON "CurrencyConfig"("engagementId", "currency");

-- CreateIndex
CREATE INDEX "CurrencyConfig_entityId_idx" ON "CurrencyConfig"("entityId");

-- CreateIndex
CREATE INDEX "CurrencyConfig_organizationId_idx" ON "CurrencyConfig"("organizationId");

-- CreateTable
CREATE TABLE "ExchangeRate" (
    "id" TEXT NOT NULL,
    "fromCurrency" TEXT NOT NULL,
    "toCurrency" TEXT NOT NULL,
    "rate" DECIMAL(65,30) NOT NULL,
    "rateDate" TIMESTAMP(3) NOT NULL,
    "source" TEXT,
    "isApproved" BOOLEAN NOT NULL DEFAULT false,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "notes" TEXT,

    CONSTRAINT "ExchangeRate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExchangeRate_fromCurrency_toCurrency_rateDate_idx" ON "ExchangeRate"("fromCurrency", "toCurrency", "rateDate");

-- CreateIndex
CREATE INDEX "ExchangeRate_fromCurrency_toCurrency_isApproved_idx" ON "ExchangeRate"("fromCurrency", "toCurrency", "isApproved");

-- CreateTable
CREATE TABLE "IntercompanyTransaction" (
    "id" TEXT NOT NULL,
    "fromEntityId" TEXT NOT NULL,
    "toEntityId" TEXT NOT NULL,
    "transactionDate" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "fromCurrency" TEXT NOT NULL,
    "toCurrency" TEXT NOT NULL,
    "amountInToCurrency" DECIMAL(65,30) NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntercompanyTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IntercompanyTransaction_fromEntityId_toEntityId_transactionDate_idx" ON "IntercompanyTransaction"("fromEntityId", "toEntityId", "transactionDate");

-- CreateIndex
CREATE INDEX "IntercompanyTransaction_fromEntityId_status_idx" ON "IntercompanyTransaction"("fromEntityId", "status");

-- CreateIndex
CREATE INDEX "IntercompanyTransaction_toEntityId_status_idx" ON "IntercompanyTransaction"("toEntityId", "status");

-- CreateTable
CREATE TABLE "EliminationEntry" (
    "id" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "description" TEXT,
    "eliminationDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EliminationEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EliminationEntry_engagementId_status_idx" ON "EliminationEntry"("engagementId", "status");

-- CreateTable
CREATE TABLE "EliminationLineItem" (
    "id" TEXT NOT NULL,
    "eliminationId" TEXT NOT NULL,
    "accountCode" TEXT NOT NULL,
    "entityFromId" TEXT NOT NULL,
    "entityToId" TEXT NOT NULL,
    "debit" DECIMAL(65,30) NOT NULL,
    "credit" DECIMAL(65,30) NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EliminationLineItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EliminationLineItem_eliminationId_idx" ON "EliminationLineItem"("eliminationId");

-- CreateTable
CREATE TABLE IF NOT EXISTS "MarketplacePlugin" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "price" TEXT NOT NULL DEFAULT 'free',
    "priceAmount" INTEGER,
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reviews" INTEGER NOT NULL DEFAULT 0,
    "imageUrl" TEXT,
    "isInstalled" BOOLEAN NOT NULL DEFAULT false,
    "installCount" INTEGER NOT NULL DEFAULT 0,
    "supportedPlatforms" JSONB NOT NULL DEFAULT '[]',
    "previewUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketplacePlugin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex (idempotent)
CREATE INDEX IF NOT EXISTS "MarketplacePlugin_category_idx" ON "MarketplacePlugin"("category");

-- CreateIndex (idempotent)
CREATE INDEX IF NOT EXISTS "MarketplacePlugin_rating_idx" ON "MarketplacePlugin"("rating");

-- AddForeignKey
ALTER TABLE "AccountGroup" ADD CONSTRAINT "AccountGroup_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "AccountGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountGroup" ADD CONSTRAINT "AccountGroup_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "AccountGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountBalanceSnapshot" ADD CONSTRAINT "AccountBalanceSnapshot_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entity" ADD CONSTRAINT "Entity_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntercompanyTransaction" ADD CONSTRAINT "IntercompanyTransaction_fromEntityId_fkey" FOREIGN KEY ("fromEntityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntercompanyTransaction" ADD CONSTRAINT "IntercompanyTransaction_toEntityId_fkey" FOREIGN KEY ("toEntityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EliminationEntry" ADD CONSTRAINT "EliminationEntry_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EliminationLineItem" ADD CONSTRAINT "EliminationLineItem_eliminationId_fkey" FOREIGN KEY ("eliminationId") REFERENCES "EliminationEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EliminationLineItem" ADD CONSTRAINT "EliminationLineItem_accountCode_fkey" FOREIGN KEY ("accountCode") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EliminationLineItem" ADD CONSTRAINT "EliminationLineItem_entityFromId_fkey" FOREIGN KEY ("entityFromId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EliminationLineItem" ADD CONSTRAINT "EliminationLineItem_entityToId_fkey" FOREIGN KEY ("entityToId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
