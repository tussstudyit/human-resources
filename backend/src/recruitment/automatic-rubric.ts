import { normalizeSkill, suggestSkills } from './scoring.js';

export const RUBRIC_VERSION = 2;

function listedSkills(term: string) {
  const known = suggestSkills(term);
  if (known.length) return known;
  return term.length <= 60 &&
    /^[A-Za-z][A-Za-z0-9 .+#/()-]*$/.test(term) &&
    term.split(/\s+/).length <= 4 &&
    !/\b(years?|experience|required|must|preferred|knowledge|ability|familiar|strong)\b/i.test(
      term,
    )
    ? [normalizeSkill(term)]
    : [];
}

// Keep the persisted list editable by HR. Each entry is a single requirement.
export function automaticRequiredSkills(job: {
  title: string;
  description: string;
  requirements: string;
}): string[] {
  const required = new Set<string>();
  const preferred = new Set<string>();
  for (const line of job.requirements.split(/[\n;•]+|[.!?]\s+/)) {
    let optional = false;
    for (const part of line.split(
      /(ưu tiên|nice to have|preferred|optional|bắt buộc|required)/i,
    )) {
      if (/^(ưu tiên|nice to have|preferred|optional)$/i.test(part)) {
        optional = true;
        continue;
      }
      if (/^(bắt buộc|required)$/i.test(part)) {
        optional = false;
        continue;
      }
      for (const item of part.split(',')) {
        const choices = item
          .replace(/^[\s:*–-]+/, '')
          .trim()
          .split(/\s+(?:hoặc|or)\s+/i);
        const skills = [
          ...new Set(choices.flatMap((s) => listedSkills(s.trim()))),
        ];
        if (!skills.length) continue;
        const target = optional ? preferred : required;
        if (choices.length > 1) target.add(skills.join(' hoặc '));
        else skills.forEach((skill) => target.add(skill));
      }
    }
  }
  if (!required.size && !preferred.size)
    return suggestSkills(job.title + ' ' + job.description).slice(0, 40);
  return [
    ...required,
    ...[...preferred]
      .filter((s) => !required.has(s))
      .map((s) => 'Ưu tiên: ' + s),
  ].slice(0, 40);
}
