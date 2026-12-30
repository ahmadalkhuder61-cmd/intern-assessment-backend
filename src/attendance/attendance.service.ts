import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, QueryFailedError, Repository } from 'typeorm';
import { Attendance, AttendanceCorrection } from '../db/entities';
import { attendanceWorkDate } from './attendance-date';
import { AttendanceCorrectionInput, RangeQuery } from './attendance.dto';

@Injectable()
export class AttendanceService {
  constructor(
    @InjectRepository(Attendance) private readonly records: Repository<Attendance>,
    @InjectRepository(AttendanceCorrection) private readonly corrections: Repository<AttendanceCorrection>,
  ) {}

  async clockIn(employeeId: number) {
    const openRecord = await this.records.findOne({ where: { employeeId, clockOut: IsNull() } });
    if (openRecord) throw new BadRequestException('Attendance period already open');
    const clockIn = new Date();
    return this.records.save({ employeeId, clockIn, workDate: attendanceWorkDate(clockIn), clockOut: null });
  }

  async clockOut(employeeId: number) {
    const record = await this.records.findOne({
      where: { employeeId, clockOut: IsNull() }, order: { clockIn: 'DESC', id: 'DESC' },
    });
    if (!record) throw new NotFoundException('No open attendance period');
    record.clockOut = new Date();
    return this.records.save(record);
  }

  async requestCorrection(employeeId: number, attendanceId: number, dto: AttendanceCorrectionInput) {
    if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(dto.proposedClockOut)) {
      throw new BadRequestException('Proposed clock-out must include a timezone offset');
    }
    const proposedClockOut = new Date(dto.proposedClockOut);
    if (!Number.isFinite(proposedClockOut.getTime())) {
      throw new BadRequestException('Invalid proposed clock-out');
    }

    try {
      return await this.corrections.manager.transaction(async manager => {
        const attendance = await manager.findOne(Attendance, {
          where: { id: attendanceId, employeeId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!attendance) throw new NotFoundException('Attendance unavailable');
        if (!attendance.clockOut) throw new BadRequestException('Attendance period is still open');
        if (proposedClockOut < attendance.clockIn) {
          throw new BadRequestException('Proposed clock-out cannot precede clock-in');
        }
        const pending = await manager.findOne(AttendanceCorrection, {
          where: { attendanceId, status: 'pending' },
        });
        if (pending) throw new ConflictException('A correction request is already pending');
        return manager.save(AttendanceCorrection, {
          attendanceId,
          employeeId,
          proposedClockOut,
          reason: dto.reason,
          status: 'pending',
          reviewedById: null,
          decidedAt: null,
        });
      });
    } catch (error) {
      if (error instanceof QueryFailedError &&
          error.driverError.code === '23505' &&
          error.driverError.constraint === 'IDX_attendance_correction_pending_attendance') {
        throw new ConflictException('A correction request is already pending');
      }
      throw error;
    }
  }

  pendingCorrections() {
    return this.corrections.find({
      where: { status: 'pending' },
      relations: { attendance: true, employee: true },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
  }

  async approveCorrection(reviewerId: number, id: number) {
    return this.decideCorrection(reviewerId, id, 'approved');
  }

  async rejectCorrection(reviewerId: number, id: number) {
    return this.decideCorrection(reviewerId, id, 'rejected');
  }

  private decideCorrection(reviewerId: number, id: number, status: 'approved' | 'rejected') {
    return this.corrections.manager.transaction(async manager => {
      const correction = await manager.findOne(AttendanceCorrection, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!correction) throw new NotFoundException('Correction request unavailable');
      if (correction.status !== 'pending') throw new ConflictException('Correction request already decided');

      if (status === 'approved') {
        const attendance = await manager.findOne(Attendance, {
          where: { id: correction.attendanceId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!attendance) throw new NotFoundException('Attendance unavailable');
        attendance.clockOut = correction.proposedClockOut;
        await manager.save(Attendance, attendance);
      }

      correction.status = status;
      correction.reviewedById = reviewerId;
      correction.decidedAt = new Date();
      return manager.save(AttendanceCorrection, correction);
    });
  }

  mine(employeeId: number, { from, to }: RangeQuery) {
    if (from && to && from > to) throw new BadRequestException('Invalid date range');
    const qb = this.records.createQueryBuilder('a').where('a.employeeId = :employeeId', { employeeId });
    if (from && to) qb.andWhere('a.workDate BETWEEN :from AND :to', { from, to });
    else if (from) qb.andWhere('a.workDate >= :from', { from });
    else if (to) qb.andWhere('a.workDate <= :to', { to });
    return qb.orderBy('a.clockIn', 'DESC').getMany();
  }

  async summary(employeeId: number, month: string) {
    const rows = await this.records.createQueryBuilder('a')
      .where('a.employeeId = :employeeId', { employeeId })
      .andWhere("a.workDate >= CAST(:start AS date) AND a.workDate < CAST(:start AS date) + interval '1 month'",
        { start: month + '-01' }).getMany();
    const daysWorked = new Set(rows.map(row => row.workDate)).size;
    const totalHours = rows.reduce((sum, row) =>
      sum + (row.clockOut ? (row.clockOut.getTime() - row.clockIn.getTime()) / 3600000 : 0), 0);
    return { month, daysWorked, totalHours, overtimeHours: totalHours - 8 * daysWorked };
  }

  team(date = attendanceWorkDate()) {
    return this.records.find({ where: { workDate: date }, order: { employeeId: 'ASC', clockIn: 'ASC' } });
  }
}
