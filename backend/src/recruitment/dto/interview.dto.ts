import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class InterviewQuestionDto {
  @IsString() @MaxLength(500) text: string;
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(4)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  expectedPoints: string[];
  @IsOptional() @IsInt() @Min(0) @Max(120) prepSeconds?: number;
  @IsOptional() @IsInt() @Min(30) @Max(180) maxSeconds?: number;
  @IsOptional() @IsInt() @Min(1) @Max(3) maxTakes?: number;
}
export class InterviewAlternativeDto {
  @IsIn(['IN_PERSON', 'TEXT']) preference: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
export class UpdateInterviewDto {
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => InterviewQuestionDto)
  questions?: InterviewQuestionDto[];
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(/(Z|[+-]\d\d:\d\d)$/, { message: 'Hạn nộp cần có múi giờ.' })
  deadline?: string;
  @IsOptional() @IsBoolean() approve?: boolean;
}
