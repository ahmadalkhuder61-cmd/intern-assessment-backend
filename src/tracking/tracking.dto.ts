import { PartialType } from '@nestjs/mapped-types';
import { IsISO8601, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

export class EntryInput {
  @IsISO8601({ strict: true }) @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/) startedAt: string;
  @IsISO8601({ strict: true }) @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/) endedAt: string;
  @ValidateIf((_, v) => v !== undefined) @IsString() @MaxLength(1000) note?: string;
}

export class EntryPatch extends PartialType(EntryInput, { skipNullProperties: false }) {}
