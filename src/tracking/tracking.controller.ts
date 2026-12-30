import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { Actor, Identity } from '../auth/identity';
import { EntryInput, EntryPatch, EntryRejection } from './tracking.dto';
import { TrackingService } from './tracking.service';

@Controller()
export class TrackingController {
  constructor(private readonly tracking: TrackingService) {}

  @Post('tasks/:id/time-entries')
  add(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number, @Body() dto: EntryInput) {
    return this.tracking.add(user.sub, id, dto);
  }

  @Get('tasks/:id/time-entries')
  list(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.tracking.list(user.sub, id);
  }

  @Patch('time-entries/:id')
  edit(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number, @Body() dto: EntryPatch) {
    return this.tracking.edit(user.sub, id, dto);
  }

  @Delete('time-entries/:id') @HttpCode(204)
  remove(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.tracking.remove(user.sub, id);
  }

  @Get('time-entries/pending')
  pending(@Actor() user: Identity) {
    if (user.role !== 'admin') throw new ForbiddenException();
    return this.tracking.pendingEntries();
  }

  @Post('time-entries/:id/approve') @HttpCode(200)
  approve(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    if (user.role !== 'admin') throw new ForbiddenException();
    return this.tracking.approveEntry(user.sub, id);
  }

  @Post('time-entries/:id/reject') @HttpCode(200)
  reject(
    @Actor() user: Identity,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EntryRejection,
  ) {
    if (user.role !== 'admin') throw new ForbiddenException();
    return this.tracking.rejectEntry(user.sub, id, dto.reason);
  }

  @Get('tasks/:id/time-summary')
  taskSummary(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.tracking.taskSummary(user.sub, id);
  }

  @Get('projects/:id/time-summary')
  projectSummary(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.tracking.projectSummary(user.sub, id);
  }
}
