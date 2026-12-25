import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
  Equals,
} from 'class-validator';
import { CLIENT_EVENTS, PHOTO_REASONS } from '../monitoring.js';
import { LEVELS, type Level } from '../blueprint.js';
import { DIFFICULTIES, type Difficulty } from '../question.js';
import { DECISIONS, type Decision } from '../results.js';

const MAX_AGO = 24 * 3_600_000;

export class QuestionDto {
  @IsString() @MaxLength(1200) text: string;
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @MaxLength(400, { each: true })
  options: string[];
  @IsInt() @Min(0) @Max(5) correct: number;
  @IsString() @MaxLength(100) skill: string;
  @IsIn(DIFFICULTIES) difficulty: Difficulty;
  @IsOptional() @IsString() @MaxLength(1200) explanation?: string;
}
export class SeenQuestionDto {
  @IsUUID('4') id: string;
  /** From the list, so nobody approves a version they did not see. */
  @IsISO8601({ strict: true }) updatedAt: string;
}
export class ApproveQuestionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => SeenQuestionDto)
  questions: SeenQuestionDto[];
}
export class QuestionListDto {
  @IsOptional() @IsIn(['DRAFT', 'APPROVED', 'RETIRED']) status?: string;
  @IsOptional() @IsString() @MaxLength(100) skill?: string;
  @IsOptional() @IsIn(DIFFICULTIES) difficulty?: Difficulty;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) page?: number;
}
export class LevelCountsDto {
  @IsInt() @Min(0) @Max(60) EASY: number;
  @IsInt() @Min(0) @Max(60) MEDIUM: number;
  @IsInt() @Min(0) @Max(60) HARD: number;
}
export class GenerateDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  skills: string[];
  @IsInt() @Min(1) @Max(60) count: number;
  @IsIn([...DIFFICULTIES, 'MIXED']) difficulty: Difficulty | 'MIXED';
  /** Exactly how many of each difficulty; count and difficulty are then ignored. */
  @IsOptional()
  @ValidateNested()
  @Type(() => LevelCountsDto)
  levels?: LevelCountsDto;
}
export class SkillChoiceDto {
  @IsString() @MinLength(1) @MaxLength(60) skill: string;
  @IsBoolean() required: boolean;
}
export class ProposalDto {
  @IsInt() @Min(5) @Max(60) count: number;
  @IsIn(LEVELS) level: Level;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => SkillChoiceDto)
  skills: SkillChoiceDto[];
}
export class BlueprintRowDto extends LevelCountsDto {
  @IsString() @MinLength(1) @MaxLength(60) skill: string;
  @IsBoolean() required: boolean;
}
export class JobTestDto {
  @IsBoolean() enabled: boolean;
  @IsInt() @Min(5) @Max(60) questionCount: number;
  @IsInt() @Min(5) @Max(180) durationMinutes: number;
  @IsInt() @Min(0) @Max(30) openAfterDays: number;
  @IsInt() @Min(0) @Max(60) closeAfterDays: number;
  /** Share of right answers needed to pass. */
  @IsInt() @Min(1) @Max(100) passPercent: number = 60;
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  skills: string[];
  /** Absent only for tests set up before blueprints. */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => BlueprintRowDto)
  blueprint?: BlueprintRowDto[];
}
export class AnswerDto {
  @ValidateIf((dto: AnswerDto) => dto.choice !== null)
  @IsInt()
  @Min(0)
  @Max(5)
  choice: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(MAX_AGO) ago?: number;
}
export class StartDto {
  /** Camera, photos and the honesty statement. */
  @Equals(true) consent: true;
}
export class EventDto {
  @IsUUID('4') id: string;
  @IsIn(CLIENT_EVENTS) type: (typeof CLIENT_EVENTS)[number];
  @IsInt() @Min(0) @Max(MAX_AGO) ago: number;
  @IsOptional() @IsInt() @Min(0) @Max(MAX_AGO) duration?: number;
}
export class EventsDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => EventDto)
  events: EventDto[];
}
export class PhotoDto {
  @IsIn(PHOTO_REASONS) reason: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(MAX_AGO) ago: number;
}
export class DecisionDto {
  @IsIn(DECISIONS) decision: Decision;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
  /** With NOT_PASSED: also send the answer mail. */
  @IsOptional() @IsBoolean() notify?: boolean;
}
/** The interview rules themselves are checked where the mail is made. */
export class InterviewDto {
  @IsString() @MaxLength(40) start: string;
  @IsEmail() interviewer: string;
  @IsIn(['ONLINE', 'OFFLINE']) interviewType: string;
}
export class ReasonDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason: string;
}
export class AttemptChangeDto extends ReasonDto {
  @IsIn(['OPEN_NOW', 'EXTEND', 'ADD_TIME', 'WAIVE_CAMERA'])
  action: 'OPEN_NOW' | 'EXTEND' | 'ADD_TIME' | 'WAIVE_CAMERA';
  @IsOptional() @IsISO8601() closesAt?: string;
  @IsOptional() @IsInt() @Min(1) @Max(120) minutes?: number;
}
export class SupportDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  note: string;
}

export class NoticeClaimDto {
  @IsString()
  @Length(10, 100)
  token!: string;
}
export class NoticeResultDto extends NoticeClaimDto {
  @IsIn(['SENT', 'FAILED', 'UNKNOWN'])
  status!: 'SENT' | 'FAILED' | 'UNKNOWN';
}
