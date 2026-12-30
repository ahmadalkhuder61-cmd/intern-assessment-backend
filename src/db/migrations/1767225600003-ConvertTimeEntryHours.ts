import { MigrationInterface, QueryRunner } from 'typeorm';

export class ConvertTimeEntryHours1767225600003 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('UPDATE "time_entry" SET "hours" = "hours" / 3600000.0');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('UPDATE "time_entry" SET "hours" = "hours" * 3600000.0');
  }
}
