import { MaxLength, IsEmail, IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import { Transform } from 'class-transformer';

export class ApplyJobDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional() @IsString() @MaxLength(120)
  salaryExpectation?: string;

  @IsOptional() @IsString() @MaxLength(4000)
  coverNote?: string;

  @IsUUID()
  @IsNotEmpty()
  jobId: string;
}
