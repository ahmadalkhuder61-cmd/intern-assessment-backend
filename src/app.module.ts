import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { randomBytes } from 'node:crypto';
import { db } from './db/config';
import { Attendance, Project, Task, TimeEntry, User } from './db/entities';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { ProjectsController } from './board/projects.controller';
import { TasksController } from './board/tasks.controller';
import { BoardService } from './board/board.service';
import { AttendanceController } from './attendance/attendance.controller';
import { AttendanceService } from './attendance/attendance.service';
import { TrackingController } from './tracking/tracking.controller';
import { TrackingService } from './tracking/tracking.service';

@Module({
  imports: [
    TypeOrmModule.forRoot(db),
    TypeOrmModule.forFeature([User, Project, Task, Attendance, TimeEntry]),
    JwtModule.register({
      secret: process.env.JWT_SECRET || randomBytes(32),
      signOptions: { expiresIn: '8h' },
    }),
  ],
  controllers: [AuthController, ProjectsController, TasksController, AttendanceController, TrackingController],
  providers: [BoardService, AttendanceService, TrackingService, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
