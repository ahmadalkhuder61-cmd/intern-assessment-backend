import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, Min, ValidateIf } from 'class-validator';
import { OmitType, PartialType } from '@nestjs/mapped-types';

export class ProjectInput {
  @IsString() @Length(1, 150) name: string;
}

export class TaskInput {
  @IsInt() @Min(1) projectId: number;
  @IsString() @Length(1, 200) title: string;
  @ValidateIf((_, v) => v !== undefined) @IsIn(['todo', 'in_progress', 'done']) status?: string;
  @ValidateIf((_, v) => v !== undefined) @IsIn(['low', 'normal', 'high']) priority?: string;
  @IsOptional() @IsNumber() @Min(0) estimatedHours?: number | null;
}

export class TaskPatch extends PartialType(OmitType(TaskInput, ['projectId']), { skipNullProperties: false }) {
  @IsOptional() @IsInt() @Min(1) assigneeId?: number | null;
}

export class PageQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsOptional() @IsString() @Length(1, 50) status?: string;
  @IsOptional() @IsString() @Length(1, 200) search?: string;
}
