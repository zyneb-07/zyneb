-- Reconcile AssistantRun with prisma/schema.prisma.
--
-- The data model stores cost as integer micro-USD (`costMicroUsd`) but the
-- shipped PostgreSQL baseline still declares the legacy floating-point
-- `costUsd` column, so every AssistantRun query failed with
-- "column AssistantRun.costMicroUsd does not exist". Add the column the
-- schema declares and backfill it from the legacy one before dropping it.
-- Guarded so re-running against a half-reconciled database is harmless.

ALTER TABLE "AssistantRun" ADD COLUMN IF NOT EXISTS "costMicroUsd" INTEGER;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'AssistantRun' AND column_name = 'costUsd'
  ) THEN
    UPDATE "AssistantRun"
    SET "costMicroUsd" = ROUND("costUsd" * 1000000)::INTEGER
    WHERE "costMicroUsd" IS NULL AND "costUsd" IS NOT NULL;

    ALTER TABLE "AssistantRun" DROP COLUMN "costUsd";
  END IF;
END $$;
