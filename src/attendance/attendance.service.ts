import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Attendance } from '../db/entities';
import { attendanceWorkDate } from './attendance-date';
import { RangeQuery } from './attendance.dto';

@Injectable()
export class AttendanceService {
  constructor(@InjectRepository(Attendance) private readonly records: Repository<Attendance>) {}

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
