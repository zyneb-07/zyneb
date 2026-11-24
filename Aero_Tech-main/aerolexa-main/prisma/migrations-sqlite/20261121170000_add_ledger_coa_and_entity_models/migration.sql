-- Ledger, chart-of-accounts, multi-entity consolidation and marketplace tables.
--
-- These models have shipped in prisma/schema.prisma since the accounting and
-- consolidation phases, but no migration ever created their tables, so a freshly
-- migrated database failed with P2021 ("no such table") the moment the
-- chart-of-accounts or consolidation modules were used. The schema-drift gate
-- holds both shipped migration sets to every declared model.

CREATE TABLE "AccountGroup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "classification" TEXT NOT NULL,
    "parentId" TEXT,
    "code" TEXT,
    "isPostable" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "kind" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AccountGroup_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "AccountGroup" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AccountGroup_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "AccountGroup_organizationId_parentId_idx" ON "AccountGroup"("organizationId", "parentId");
CREATE INDEX "AccountGroup_organizationId_code_idx" ON "AccountGroup"("organizationId", "code");
CREATE INDEX "AccountGroup_organizationId_isActive_idx" ON "AccountGroup"("organizationId", "isActive");

CREATE TABLE "Account" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "parentId" TEXT,
    "classification" TEXT NOT NULL,
    "normalBalance" TEXT NOT NULL,
    "isPostable" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "openingBalance" DECIMAL NOT NULL DEFAULT 0,
    "currentBalance" DECIMAL NOT NULL DEFAULT 0,
    "organizationId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Account_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "AccountGroup" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Account_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Account" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Account_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Account_organizationId_code_key" ON "Account"("organizationId", "code");
CREATE INDEX "Account_organizationId_isActive_idx" ON "Account"("organizationId", "isActive");
CREATE INDEX "Account_organizationId_classification_idx" ON "Account"("organizationId", "classification");

CREATE TABLE "AccountBalanceSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "balance" DECIMAL NOT NULL,
    "asOf" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AccountBalanceSnapshot_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "AccountBalanceSnapshot_accountId_asOf_key" ON "AccountBalanceSnapshot"("accountId", "asOf");
CREATE INDEX "AccountBalanceSnapshot_accountId_asOf_idx" ON "AccountBalanceSnapshot"("accountId", "asOf");

CREATE TABLE "Entity" (
    "id" TEXT NOT NULL PRIMARY KEY,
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Entity_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "Entity_engagementId_gstin_idx" ON "Entity"("engagementId", "gstin");
CREATE INDEX "Entity_engagementId_currency_idx" ON "Entity"("engagementId", "currency");
CREATE INDEX "Entity_engagementId_isActive_idx" ON "Entity"("engagementId", "isActive");

CREATE TABLE "CurrencyConfig" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityId" TEXT,
    "engagementId" TEXT,
    "organizationId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "symbol" TEXT NOT NULL DEFAULT '₹',
    "isBase" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE UNIQUE INDEX "CurrencyConfig_engagementId_currency_key" ON "CurrencyConfig"("engagementId", "currency");
CREATE INDEX "CurrencyConfig_entityId_idx" ON "CurrencyConfig"("entityId");
CREATE INDEX "CurrencyConfig_organizationId_idx" ON "CurrencyConfig"("organizationId");

CREATE TABLE "ExchangeRate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fromCurrency" TEXT NOT NULL,
    "toCurrency" TEXT NOT NULL,
    "rate" DECIMAL NOT NULL,
    "rateDate" DATETIME NOT NULL,
    "source" TEXT,
    "isApproved" BOOLEAN NOT NULL DEFAULT false,
    "approvedById" TEXT,
    "approvedAt" DATETIME,
    "notes" TEXT
);

CREATE INDEX "ExchangeRate_fromCurrency_toCurrency_rateDate_idx" ON "ExchangeRate"("fromCurrency", "toCurrency", "rateDate");
CREATE INDEX "ExchangeRate_fromCurrency_toCurrency_isApproved_idx" ON "ExchangeRate"("fromCurrency", "toCurrency", "isApproved");

CREATE TABLE "IntercompanyTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fromEntityId" TEXT NOT NULL,
    "toEntityId" TEXT NOT NULL,
    "transactionDate" DATETIME NOT NULL,
    "amount" DECIMAL NOT NULL,
    "fromCurrency" TEXT NOT NULL,
    "toCurrency" TEXT NOT NULL,
    "amountInToCurrency" DECIMAL NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedAt" DATETIME NOT NULL,
    CONSTRAINT "IntercompanyTransaction_fromEntityId_fkey" FOREIGN KEY ("fromEntityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IntercompanyTransaction_toEntityId_fkey" FOREIGN KEY ("toEntityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "IntercompanyTransaction_fromEntityId_toEntityId_transactionDate_idx" ON "IntercompanyTransaction"("fromEntityId", "toEntityId", "transactionDate");
CREATE INDEX "IntercompanyTransaction_fromEntityId_status_idx" ON "IntercompanyTransaction"("fromEntityId", "status");
CREATE INDEX "IntercompanyTransaction_toEntityId_status_idx" ON "IntercompanyTransaction"("toEntityId", "status");

CREATE TABLE "EliminationEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "engagementId" TEXT NOT NULL,
    "description" TEXT,
    "eliminationDate" DATETIME NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EliminationEntry_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "EliminationEntry_engagementId_status_idx" ON "EliminationEntry"("engagementId", "status");

CREATE TABLE "EliminationLineItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eliminationId" TEXT NOT NULL,
    "accountCode" TEXT NOT NULL,
    "entityFromId" TEXT NOT NULL,
    "entityToId" TEXT NOT NULL,
    "debit" DECIMAL NOT NULL,
    "credit" DECIMAL NOT NULL,
    "description" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EliminationLineItem_eliminationId_fkey" FOREIGN KEY ("eliminationId") REFERENCES "EliminationEntry" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EliminationLineItem_accountCode_fkey" FOREIGN KEY ("accountCode") REFERENCES "Account" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "EliminationLineItem_entityFromId_fkey" FOREIGN KEY ("entityFromId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EliminationLineItem_entityToId_fkey" FOREIGN KEY ("entityToId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "EliminationLineItem_eliminationId_idx" ON "EliminationLineItem"("eliminationId");

CREATE TABLE "MarketplacePlugin" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "price" TEXT NOT NULL DEFAULT 'free',
    "priceAmount" INTEGER,
    "rating" REAL NOT NULL DEFAULT 0,
    "reviews" INTEGER NOT NULL DEFAULT 0,
    "imageUrl" TEXT,
    "isInstalled" BOOLEAN NOT NULL DEFAULT false,
    "installCount" INTEGER NOT NULL DEFAULT 0,
    "supportedPlatforms" JSON NOT NULL DEFAULT '[]',
    "previewUrl" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE INDEX "MarketplacePlugin_category_idx" ON "MarketplacePlugin"("category");
CREATE INDEX "MarketplacePlugin_rating_idx" ON "MarketplacePlugin"("rating");
