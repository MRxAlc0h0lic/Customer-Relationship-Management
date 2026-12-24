-- Global attendance: one shift record per person across all six companies.
-- company_id becomes an optional workspace tag (existing rows keep their company). No data is removed:
-- the column is only relaxed to NULL-able, and deleting a company now clears the tag instead of
-- deleting the shifts.

-- DropForeignKey
ALTER TABLE "attendance_logs" DROP CONSTRAINT "attendance_logs_company_id_fkey";

-- DropIndex
DROP INDEX "attendance_logs_user_id_company_id_clock_out_at_idx";

-- AlterTable
ALTER TABLE "attendance_logs" ALTER COLUMN "company_id" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "attendance_logs_user_id_clock_out_at_idx" ON "attendance_logs"("user_id", "clock_out_at");

-- CreateIndex
CREATE INDEX "attendance_logs_date_idx" ON "attendance_logs"("date");

-- AddForeignKey
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;
