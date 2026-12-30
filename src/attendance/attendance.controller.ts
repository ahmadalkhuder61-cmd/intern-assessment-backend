import { Controller, ForbiddenException, Get, Post, Query } from '@nestjs/common';
import { Actor, Identity } from '../auth/identity';
import { DayQuery, MonthQuery, RangeQuery } from './attendance.dto';
import { AttendanceService } from './attendance.service';

@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Post('clock-in')
  clockIn(@Actor() user: Identity) {
    return this.attendance.clockIn(user.sub);
  }

  @Post('clock-out')
  clockOut(@Actor() user: Identity) {
    return this.attendance.clockOut(user.sub);
  }

  @Get('me')
  mine(@Actor() user: Identity, @Query() query: RangeQuery) {
    return this.attendance.mine(user.sub, query);
  }

  @Get('summary')
  summary(@Actor() user: Identity, @Query() query: MonthQuery) {
    return this.attendance.summary(user.sub, query.month);
  }

  @Get('team')
  team(@Actor() user: Identity, @Query() query: DayQuery) {
    if (user.role !== 'admin') throw new ForbiddenException();
    return this.attendance.team(query.date);
  }
}
