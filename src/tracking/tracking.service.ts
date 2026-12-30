import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { BoardService } from '../board/board.service';
import { Task, TimeEntry } from '../db/entities';
import { EntryInput, EntryPatch } from './tracking.dto';

export function duration(start: Date, end: Date) {
  const elapsed = end.getTime() - start.getTime();
  if (!Number.isFinite(elapsed) || elapsed < 0) throw new BadRequestException('Invalid time interval');
  return elapsed / 3600000;
}

@Injectable()
export class TrackingService {
  constructor(
    @InjectRepository(TimeEntry) private readonly entries: Repository<TimeEntry>,
    @InjectRepository(Task) private readonly tasks: Repository<Task>,
    private readonly board: BoardService,
  ) {}

  private async accessibleTask(userId: number, id: number) {
    const task = await this.tasks.createQueryBuilder('t')
      .innerJoinAndSelect('t.project', 'p')
      .where('t.id = :id', { id })
      .andWhere(qb => {
        const membership = qb.subQuery().select('1').from(Task, 'other')
          .where('other.projectId = t.projectId AND other.assigneeId = :userId').getQuery();
        return `(p.ownerId = :userId OR EXISTS ${membership})`;
      }, { userId }).getOne();
    if (!task) throw new NotFoundException('Task unavailable');
    return task;
  }

  private assertTaskWritable(task: Task) {
    if (task.project?.archivedAt) throw new ForbiddenException('Archived projects are read-only');
  }

  private async writableTask(taskId: number) {
    const task = await this.tasks.findOne({ where: { id: taskId }, relations: { project: true } });
    if (!task) throw new NotFoundException('Task unavailable');
    this.assertTaskWritable(task);
  }

  async add(employeeId: number, taskId: number, dto: EntryInput) {
    const task = await this.accessibleTask(employeeId, taskId);
    this.assertTaskWritable(task);
    const startedAt = new Date(dto.startedAt);
    const endedAt = new Date(dto.endedAt);
    return this.entries.save({ employeeId, taskId, startedAt, endedAt, hours: duration(startedAt, endedAt),
      note: dto.note ?? '', deletedAt: null, approvalStatus: 'pending',
      reviewReason: null, reviewedById: null, reviewedAt: null });
  }

  async list(userId: number, taskId: number) {
    await this.accessibleTask(userId, taskId);
    return this.entries.find({ where: { taskId, deletedAt: IsNull() }, order: { startedAt: 'DESC', id: 'DESC' } });
  }

  async edit(employeeId: number, id: number, dto: EntryPatch) {
    return this.entries.manager.transaction(async manager => {
      const entry = await manager.findOne(TimeEntry, { where: { id, employeeId, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' } });
      if (!entry) throw new NotFoundException('Entry unavailable');
      await this.writableTask(entry.taskId);
      if (entry.approvalStatus !== 'rejected') {
        throw new ForbiddenException('Only rejected time entries can be edited');
      }
      if (dto.startedAt) entry.startedAt = new Date(dto.startedAt);
      if (dto.endedAt) entry.endedAt = new Date(dto.endedAt);
      if (dto.note !== undefined) entry.note = dto.note;
      entry.hours = duration(entry.startedAt, entry.endedAt);
      entry.approvalStatus = 'pending';
      entry.reviewReason = null;
      entry.reviewedById = null;
      entry.reviewedAt = null;
      return manager.save(entry);
    });
  }

  async remove(employeeId: number, id: number) {
    return this.entries.manager.transaction(async manager => {
      const entry = await manager.findOne(TimeEntry, {
        where: { id, employeeId, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      if (!entry) throw new NotFoundException('Entry unavailable');
      await this.writableTask(entry.taskId);
      if (entry.approvalStatus !== 'rejected') {
        throw new ForbiddenException('Only rejected time entries can be deleted');
      }
      const result = await manager.update(
        TimeEntry,
        { id, employeeId, deletedAt: IsNull() },
        { deletedAt: new Date() },
      );
      if (!result.affected) throw new NotFoundException('Entry unavailable');
    });
  }

  pendingEntries() {
    return this.entries.find({
      where: { approvalStatus: 'pending', deletedAt: IsNull() },
      relations: { employee: true, task: true },
      order: { startedAt: 'ASC', id: 'ASC' },
    });
  }

  approveEntry(reviewerId: number, id: number) {
    return this.decideEntry(reviewerId, id, 'approved');
  }

  rejectEntry(reviewerId: number, id: number, reason: string) {
    if (!reason?.trim()) throw new BadRequestException('A rejection reason is required');
    return this.decideEntry(reviewerId, id, 'rejected', reason.trim());
  }

  private decideEntry(reviewerId: number, id: number, status: 'approved' | 'rejected', reason?: string) {
    return this.entries.manager.transaction(async manager => {
      const entry = await manager.findOne(TimeEntry, {
        where: { id, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      if (!entry) throw new NotFoundException('Time entry unavailable');
      if (entry.approvalStatus !== 'pending') throw new ConflictException('Time entry already reviewed');
      const reviewReason = status === 'rejected' ? reason?.trim() : null;
      if (status === 'rejected' && !reviewReason) {
        throw new BadRequestException('A rejection reason is required');
      }
      entry.approvalStatus = status;
      entry.reviewReason = reviewReason ?? null;
      entry.reviewedById = reviewerId;
      entry.reviewedAt = new Date();
      return manager.save(entry);
    });
  }

  async taskSummary(userId: number, taskId: number) {
    const task = await this.accessibleTask(userId, taskId);
    const totals = await this.entries.createQueryBuilder('e')
      .select('COALESCE(SUM(e.hours), 0)', 'hours').addSelect('COUNT(*)', 'count')
      .where('e.taskId = :taskId', { taskId })
      .andWhere('e.deletedAt IS NULL')
      .andWhere("e.approvalStatus = 'approved'").getRawOne();
    const totalLoggedHours = Number(totals.hours);
    return { taskId, estimatedHours: task.estimatedHours, totalLoggedHours,
      remainingHours: (task.estimatedHours ?? 0) - totalLoggedHours, entryCount: Number(totals.count) };
  }

  async projectSummary(userId: number, projectId: number) {
    await this.board.project(userId, projectId);
    const rows = await this.entries.createQueryBuilder('e')
      .innerJoin('e.task', 't')
      .select('e.employeeId', 'employeeId')
      .addSelect("to_char(e.startedAt, 'YYYY-MM-DD')", 'date')
      .addSelect('SUM(e.hours)', 'hours')
      .where('t.projectId = :projectId', { projectId })
      .andWhere('e.deletedAt IS NULL')
      .andWhere("e.approvalStatus = 'approved'")
      .groupBy('e.employeeId').addGroupBy("to_char(e.startedAt, 'YYYY-MM-DD')")
      .orderBy('date', 'ASC').getRawMany();
    const employees = new Map<number | null, number>();
    const days = new Map<string, number>();
    let totalLoggedHours = 0;
    for (const row of rows) {
      const hours = Number(row.hours);
      employees.set(row.employeeId, (employees.get(row.employeeId) ?? 0) + hours);
      days.set(row.date, (days.get(row.date) ?? 0) + hours);
      totalLoggedHours += hours;
    }
    return { projectId, totalLoggedHours,
      perEmployee: Array.from(employees, ([employeeId, hours]) => ({ employeeId, hours })),
      perDay: Array.from(days, ([date, hours]) => ({ date, hours })) };
  }
}
