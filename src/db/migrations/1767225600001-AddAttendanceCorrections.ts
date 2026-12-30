import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAttendanceCorrections1767225600001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "attendance_correction" (
        "id" SERIAL NOT NULL,
        "attendanceId" integer NOT NULL,
        "employeeId" integer NOT NULL,
        "proposedClockOut" TIMESTAMP WITH TIME ZONE NOT NULL,
        "reason" text NOT NULL,
        "status" character varying NOT NULL DEFAULT 'pending',
        "reviewedById" integer,
        "decidedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_78dd08875e17578a3c8fe9b1b74" PRIMARY KEY ("id"),
        CONSTRAINT "FK_9925f6c7e0deb7e64a221616b8e" FOREIGN KEY ("attendanceId")
          REFERENCES "attendance"("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT "FK_fa67df59f79e19e25a87ef313dd" FOREIGN KEY ("employeeId")
          REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT "FK_0f0731f4c189b891da667225eee" FOREIGN KEY ("reviewedById")
          REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_attendance_correction_pending_attendance"
      ON "attendance_correction" ("attendanceId") WHERE "status" = 'pending'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "attendance_correction"');
  }
}
