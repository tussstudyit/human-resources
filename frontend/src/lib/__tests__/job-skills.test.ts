import { expect, it } from 'vitest';
import { jobSkills, mentionsSkill } from '../job-skills';
it('keeps skill tags short and understands aliases in Vietnamese requirements', () => {
  expect(
    jobSkills(
      'Có kinh nghiệm với Node.js, NestJS hoặc Python. Sử dụng PostgreSQL, Redis và Kafka.',
    ),
  ).toEqual(['Node.js', 'NestJS', 'Python', 'PostgreSQL', 'Redis', 'Kafka']);
  expect(mentionsSkill('Kinh nghiệm NodeJS & Postgres', 'Node.js')).toBe(true);
  expect(mentionsSkill('Kinh nghiệm NodeJS & Postgres', 'PostgreSQL')).toBe(
    true,
  );
});
it('matches literal tech names and avoids accidental substring matches', () => {
  expect(mentionsSkill('JavaScript', 'Java')).toBe(false);
  expect(mentionsSkill('PostgreSQL', 'SQL')).toBe(false);
  expect(mentionsSkill('C++ và C#', 'C++')).toBe(true);
  expect(mentionsSkill('C++ và C#', 'C#')).toBe(true);
  expect(mentionsSkill('NET', '.NET')).toBe(false);
  expect(jobSkills('Có kinh nghiệm làm việc nhóm')).toEqual([]);
});
