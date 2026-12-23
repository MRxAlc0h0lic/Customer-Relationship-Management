-- CreateEnum
CREATE TYPE "AttendanceMethod" AS ENUM ('PASSKEY_BIOMETRIC', 'DEVICE_PIN');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('ON_TIME', 'LATE', 'CHECKED_OUT', 'MANUAL_OVERRIDE');

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "allowed_geo_radius_m" INTEGER,
ADD COLUMN     "grace_minutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "office_lat" DOUBLE PRECISION,
ADD COLUMN     "office_lng" DOUBLE PRECISION,
ADD COLUMN     "require_biometric" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "work_start_time" TEXT NOT NULL DEFAULT '09:00';

-- CreateTable
CREATE TABLE "attendance_credentials" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "credential_id" TEXT NOT NULL,
    "public_key" BYTEA NOT NULL,
    "device_name" TEXT NOT NULL,
    "counter" BIGINT NOT NULL DEFAULT 0,
    "transports" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3),

    CONSTRAINT "attendance_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_logs" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "clock_in_at" TIMESTAMP(3) NOT NULL,
    "clock_out_at" TIMESTAMP(3),
    "duration_minutes" INTEGER,
    "method" "AttendanceMethod" NOT NULL,
    "clock_out_method" "AttendanceMethod",
    "credential_ref" TEXT,
    "device_hash" TEXT,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "geo_lat" DOUBLE PRECISION,
    "geo_lng" DOUBLE PRECISION,
    "status" "AttendanceStatus" NOT NULL,
    "late_minutes" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_challenges" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "challenge" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "attendance_credentials_credential_id_key" ON "attendance_credentials"("credential_id");

-- CreateIndex
CREATE INDEX "attendance_credentials_user_id_idx" ON "attendance_credentials"("user_id");

-- CreateIndex
CREATE INDEX "attendance_logs_company_id_date_idx" ON "attendance_logs"("company_id", "date");

-- CreateIndex
CREATE INDEX "attendance_logs_user_id_company_id_clock_out_at_idx" ON "attendance_logs"("user_id", "company_id", "clock_out_at");

-- CreateIndex
CREATE INDEX "attendance_challenges_user_id_purpose_idx" ON "attendance_challenges"("user_id", "purpose");

-- AddForeignKey
ALTER TABLE "attendance_credentials" ADD CONSTRAINT "attendance_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
