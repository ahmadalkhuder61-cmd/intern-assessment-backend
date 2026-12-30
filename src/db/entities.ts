import { Column, Entity, Index, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

@Entity()
export class User {
  @PrimaryGeneratedColumn() id: number;
  @Column({ unique: true }) email: string;
  @Column({ select: false }) passwordHash: string;
  @Column({ default: 'employee' }) role: string;
}

@Entity()
export class Project {
  @PrimaryGeneratedColumn() id: number;
  @Column() name: string;
  @Index() @Column() ownerId: number;
  @ManyToOne(() => User, { nullable: false }) owner: User;
  @Column({ type: 'timestamptz', nullable: true }) archivedAt: Date | null;
}

@Entity()
export class Task {
  @PrimaryGeneratedColumn() id: number;
  @Index() @Column() projectId: number;
  @ManyToOne(() => Project, { nullable: false, onDelete: 'CASCADE' }) project: Project;
  @Column() title: string;

  // Board workflow: todo -> in_progress -> done.
  @Column({ default: 'todo' }) status: string;
  @Column({ default: 'normal' }) priority: string;
  @Column({ type: 'integer', nullable: true }) assigneeId: number | null;
  @ManyToOne(() => User, { nullable: true }) assignee: User | null;
  @Column({ type: 'double precision', nullable: true, default: 0 }) estimatedHours: number | null;
}

@Entity()
@Index(['employeeId', 'clockIn'])
export class Attendance {
  @PrimaryGeneratedColumn() id: number;
  @Column() employeeId: number;
  @ManyToOne(() => User, { nullable: false }) employee: User;
  @Column({ type: 'date' }) workDate: string;
  @Column({ type: 'timestamptz' }) clockIn: Date;
  @Column({ type: 'timestamptz', nullable: true }) clockOut: Date | null;
}

@Entity()
export class TimeEntry {
  @PrimaryGeneratedColumn() id: number;
  @Index() @Column() taskId: number;
  @ManyToOne(() => Task, { nullable: false, onDelete: 'CASCADE' }) task: Task;
  @Column() employeeId: number;
  @ManyToOne(() => User, { nullable: false }) employee: User;
  @Column({ type: 'timestamptz' }) startedAt: Date;
  @Column({ type: 'timestamptz' }) endedAt: Date;
  @Column({ type: 'double precision' }) hours: number;
  @Column({ default: '' }) note: string;
  @Column({ type: 'timestamptz', nullable: true }) deletedAt: Date | null;
}
