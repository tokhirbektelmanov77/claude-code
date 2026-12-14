-- CreateEnum
CREATE TYPE "BreakReason" AS ENUM ('NAMAZ', 'LUNCH', 'PERSONAL', 'OTHER');

-- AlterTable
ALTER TABLE "schedule_exceptions" ADD COLUMN     "reason" "BreakReason";

-- CreateTable
CREATE TABLE "schedule_breaks" (
    "id" UUID NOT NULL,
    "barber_id" UUID NOT NULL,
    "weekdays" INTEGER[],
    "start_min" INTEGER NOT NULL,
    "end_min" INTEGER NOT NULL,
    "reason" "BreakReason" NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "schedule_breaks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "schedule_breaks_barber_id_idx" ON "schedule_breaks"("barber_id");

-- AddForeignKey
ALTER TABLE "schedule_breaks" ADD CONSTRAINT "schedule_breaks_barber_id_fkey" FOREIGN KEY ("barber_id") REFERENCES "barbers"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: keep breaks inside one local day with at least one valid ISO weekday.
ALTER TABLE "schedule_breaks" ADD CONSTRAINT "schedule_breaks_time_check"
  CHECK ("start_min" >= 0 AND "end_min" <= 1440 AND "end_min" > "start_min");
ALTER TABLE "schedule_breaks" ADD CONSTRAINT "schedule_breaks_weekdays_check"
  CHECK (cardinality("weekdays") BETWEEN 1 AND 7 AND "weekdays" <@ ARRAY[1,2,3,4,5,6,7]);
