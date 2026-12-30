import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1767225600000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "user" (
        "id" SERIAL NOT NULL,
        "email" character varying NOT NULL,
        "passwordHash" character varying NOT NULL,
        "role" character varying NOT NULL DEFAULT 'employee',
        CONSTRAINT "UQ_e12875dfb3b1d92d7d7c5377e22" UNIQUE ("email"),
        CONSTRAINT "PK_cace4a159ff9f2512dd42373760" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "project" (
        "id" SERIAL NOT NULL,
        "name" character varying NOT NULL,
        "ownerId" integer NOT NULL,
        "archivedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_4d68b1358bb5b766d3e78f32f57" PRIMARY KEY ("id"),
        CONSTRAINT "FK_9884b2ee80eb70b7db4f12e8aed" FOREIGN KEY ("ownerId")
          REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "task" (
        "id" SERIAL NOT NULL,
        "projectId" integer NOT NULL,
        "title" character varying NOT NULL,
        "status" character varying NOT NULL DEFAULT 'todo',
        "priority" character varying NOT NULL DEFAULT 'normal',
        "assigneeId" integer,
        "estimatedHours" double precision DEFAULT 0,
        CONSTRAINT "PK_fb213f79ee45060ba925ecd576e" PRIMARY KEY ("id"),
        CONSTRAINT "FK_3797a20ef5553ae87af126bc2fe" FOREIGN KEY ("projectId")
          REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_7384988f7eeb777e44802a0baca" FOREIGN KEY ("assigneeId")
          REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "attendance" (
        "id" SERIAL NOT NULL,
        "employeeId" integer NOT NULL,
        "workDate" date NOT NULL,
        "clockIn" TIMESTAMP WITH TIME ZONE NOT NULL,
        "clockOut" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_ee0ffe42c1f1a01e72b725c0cb2" PRIMARY KEY ("id"),
        CONSTRAINT "FK_07731c02b0333dc9b2678f98213" FOREIGN KEY ("employeeId")
          REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "time_entry" (
        "id" SERIAL NOT NULL,
        "taskId" integer NOT NULL,
        "employeeId" integer NOT NULL,
        "startedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "endedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "hours" double precision NOT NULL,
        "note" character varying NOT NULL DEFAULT '',
        "deletedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_8bc1870af1779c749f9026ec508" PRIMARY KEY ("id"),
        CONSTRAINT "FK_71f8e40daa17b22aec1d131469d" FOREIGN KEY ("taskId")
          REFERENCES "task"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_637dfbf7edacac04385484ce746" FOREIGN KEY ("employeeId")
          REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query('CREATE INDEX "IDX_9884b2ee80eb70b7db4f12e8ae" ON "project" ("ownerId")');
    await queryRunner.query('CREATE INDEX "IDX_3797a20ef5553ae87af126bc2f" ON "task" ("projectId")');
    await queryRunner.query('CREATE INDEX "IDX_75cb805e29316682ac06f11dd9" ON "attendance" ("employeeId", "clockIn")');
    await queryRunner.query('CREATE INDEX "IDX_71f8e40daa17b22aec1d131469" ON "time_entry" ("taskId")');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "time_entry"');
    await queryRunner.query('DROP TABLE "attendance"');
    await queryRunner.query('DROP TABLE "task"');
    await queryRunner.query('DROP TABLE "project"');
    await queryRunner.query('DROP TABLE "user"');
  }
}
