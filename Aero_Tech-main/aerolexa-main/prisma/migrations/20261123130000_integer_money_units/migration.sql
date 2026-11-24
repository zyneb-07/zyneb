-- GOV-04: money must be integer minor units, never Float.
-- AssistantRun.costUsd (USD) becomes costMicroUsd (millionths of a USD).
ALTER TABLE "AssistantRun" RENAME COLUMN "costUsd" TO "costMicroUsd";
ALTER TABLE "AssistantRun"
  ALTER COLUMN "costMicroUsd" TYPE INTEGER
  USING (CASE WHEN "costMicroUsd" IS NULL THEN NULL ELSE ROUND("costMicroUsd" * 1000000) END);

-- Plugin.priceAmount is a whole-currency amount.
ALTER TABLE "Plugin"
  ALTER COLUMN "priceAmount" TYPE INTEGER
  USING (CASE WHEN "priceAmount" IS NULL THEN NULL ELSE ROUND("priceAmount") END);
