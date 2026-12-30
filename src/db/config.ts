import 'reflect-metadata';
import 'dotenv/config';
import { DataSourceOptions } from 'typeorm';
import { Attendance, AttendanceCorrection, Project, Task, TimeEntry, User } from './entities';

export const db: DataSourceOptions = {
  type: 'postgres',
  url: process.env.DATABASE_URL ?? 'postgres://teamboard:teamboard@localhost:5432/teamboard',
  entities: [User, Project, Task, Attendance, AttendanceCorrection, TimeEntry],
  synchronize: process.env.NODE_ENV === 'development',
  extra: { options: `-c timezone=${process.env.TZ ?? 'UTC'}` },
};
