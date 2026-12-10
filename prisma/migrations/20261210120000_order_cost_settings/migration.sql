-- The two per-order costs counted in the margin shown while taking an order. Defaults only: nothing else changes.
ALTER TABLE "Settings" ADD COLUMN "confirmCostPerOrder" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN "otherCostPerOrder" INTEGER NOT NULL DEFAULT 5;
