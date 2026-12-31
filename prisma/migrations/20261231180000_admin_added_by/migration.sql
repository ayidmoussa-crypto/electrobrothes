-- Who added a manager from the panel; null for accounts made by the script.
ALTER TABLE "AdminUser" ADD COLUMN "addedBy" TEXT;
