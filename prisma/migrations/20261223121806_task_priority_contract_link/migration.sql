-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- AlterTable
ALTER TABLE "Activity" ADD COLUMN     "contractId" TEXT,
ADD COLUMN     "priority" "TaskPriority" DEFAULT 'MEDIUM';

-- CreateIndex
CREATE INDEX "Activity_contractId_idx" ON "Activity"("contractId");

-- CreateIndex
CREATE INDEX "Activity_companyId_assigneeId_status_idx" ON "Activity"("companyId", "assigneeId", "status");

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;
