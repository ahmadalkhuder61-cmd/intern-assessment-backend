import { Transform } from 'class-transformer';
import { IsDateString, IsOptional, IsString, Length, Matches } from 'class-validator';

export class RangeQuery {
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) to?: string;
}

export class MonthQuery {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) month: string;
}

export class DayQuery {
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) date?: string;
}

export class AttendanceCorrectionInput {
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/i)
  @IsDateString({ strict: true })
  proposedClockOut: string;

  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Length(1, 1000)
  reason: string;
}
