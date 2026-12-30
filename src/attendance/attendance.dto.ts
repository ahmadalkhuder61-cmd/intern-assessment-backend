import { IsDateString, IsOptional, Matches } from 'class-validator';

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
