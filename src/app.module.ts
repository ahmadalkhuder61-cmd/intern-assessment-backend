import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { getJwtSecret } from './auth/jwt-secret';
import { db } from './db/config';
import { Attendance, AttendanceCorrection, Project, Task, TimeEntry, User } from './db/entities';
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
    TypeOrmModule.forFeature([User, Project, Task, Attendance, AttendanceCorrection, TimeEntry]),
    JwtModule.register({
      secret: getJwtSecret(),
      signOptions: { expiresIn: '8h' },
    }),
    ThrottlerModule.forRoot([{ ttl: 15 * 60 * 1000, limit: 10 }]),
  ],
  controllers: [AuthController, ProjectsController, TasksController, AttendanceController, TrackingController],
  providers: [BoardService, AttendanceService, TrackingService, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
