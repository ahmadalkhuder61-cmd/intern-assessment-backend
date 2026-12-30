import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTimeEntryApproval1767225600002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "time_entry"
      ADD "approvalStatus" character varying NOT NULL DEFAULT 'approved'
    `);
    await queryRunner.query('ALTER TABLE "time_entry" ADD "reviewReason" text');
    await queryRunner.query('ALTER TABLE "time_entry" ADD "reviewedById" integer');
    await queryRunner.query('ALTER TABLE "time_entry" ADD "reviewedAt" TIMESTAMP WITH TIME ZONE');
    await queryRunner.query(`
      ALTER TABLE "time_entry"
      ADD CONSTRAINT "FK_1fa88ec189146f20cd4a9d53088" FOREIGN KEY ("reviewedById")
      REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
    `);
    await queryRunner.query('CREATE INDEX "IDX_time_entry_approval_status" ON "time_entry" ("approvalStatus")');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "IDX_time_entry_approval_status"');
    await queryRunner.query('ALTER TABLE "time_entry" DROP CONSTRAINT "FK_1fa88ec189146f20cd4a9d53088"');
    await queryRunner.query('ALTER TABLE "time_entry" DROP COLUMN "reviewedAt"');
    await queryRunner.query('ALTER TABLE "time_entry" DROP COLUMN "reviewedById"');
    await queryRunner.query('ALTER TABLE "time_entry" DROP COLUMN "reviewReason"');
    await queryRunner.query('ALTER TABLE "time_entry" DROP COLUMN "approvalStatus"');
  }
}
