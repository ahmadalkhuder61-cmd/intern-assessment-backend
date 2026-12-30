import { Body, Controller, ForbiddenException, Get, HttpCode, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { Actor, Identity } from '../auth/identity';
import { AttendanceCorrectionInput, DayQuery, MonthQuery, RangeQuery } from './attendance.dto';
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

  @Post(':attendanceId/corrections')
  requestCorrection(
    @Actor() user: Identity,
    @Param('attendanceId', ParseIntPipe) attendanceId: number,
    @Body() dto: AttendanceCorrectionInput,
  ) {
    return this.attendance.requestCorrection(user.sub, attendanceId, dto);
  }

  @Get('corrections/pending')
  pendingCorrections(@Actor() user: Identity) {
    if (user.role !== 'admin') throw new ForbiddenException();
    return this.attendance.pendingCorrections();
  }

  @Post('corrections/:id/approve') @HttpCode(200)
  approveCorrection(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    if (user.role !== 'admin') throw new ForbiddenException();
    return this.attendance.approveCorrection(user.sub, id);
  }

  @Post('corrections/:id/reject') @HttpCode(200)
  rejectCorrection(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    if (user.role !== 'admin') throw new ForbiddenException();
    return this.attendance.rejectCorrection(user.sub, id);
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
