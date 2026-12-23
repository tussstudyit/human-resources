import { parseSkills } from './recruitment-utils';

// Match a whole technology name. Keep punctuation in C++, C# and .NET.
const names = [
  'Node.js',
  'NestJS',
  'React Native',
  'React',
  'Next.js',
  'JavaScript',
  'TypeScript',
  'Vue.js',
  'Angular',
  'Tailwind CSS',
  'HTML',
  'CSS',
  'Flutter',
  'Dart',
  'Swift',
  'Kotlin',
  'Android',
  'iOS',
  'Go',
  'Java',
  'Spring Boot',
  'Python',
  'Django',
  'FastAPI',
  'PHP',
  'Laravel',
  'Ruby',
  'Rust',
  'C++',
  'C#',
  '.NET',
  'PostgreSQL',
  'MySQL',
  'Redis',
  'MongoDB',
  'SQL Server',
  'SQL',
  'NoSQL',
  'Kafka',
  'RabbitMQ',
  'REST API',
  'GraphQL',
  'Microservices',
  'Git',
  'CI/CD',
  'Docker',
  'Kubernetes',
  'Terraform',
  'Linux',
  'AWS',
  'Azure',
  'GCP',
  'Playwright',
  'Selenium',
  'Jest',
  'Cypress',
  'Spark',
  'LLM',
  'RAG',
  'PyTorch',
  'TensorFlow',
  'Figma',
];
const aliases: Record<string, string[]> = {
  'Node.js': ['NodeJS'],
  React: ['ReactJS', 'React.js'],
  'Vue.js': ['VueJS'],
  'Next.js': ['NextJS'],
  Go: ['Golang'],
  PostgreSQL: ['Postgres'],
  Kubernetes: ['K8s'],
  'REST API': ['RESTful API', 'REST APIs'],
  NestJS: ['Nest.js'],
};
function escapeTerm(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function matcher(terms: string[]) {
  return new RegExp(
    '(?:^|[^a-z0-9])(?:' + terms.map(escapeTerm).join('|') + ')(?![a-z0-9])',
    'i',
  );
}
const patterns = names.map((name) => {
  const terms = [name, ...(aliases[name] || [])];
  return { name, terms, test: matcher(terms) };
});
const lookup = new Map(
  patterns.flatMap((group) =>
    group.terms.map((term) => [term.toLowerCase(), group] as const),
  ),
);
export function mentionsSkill(text: string, skill: string) {
  return (lookup.get(skill.toLowerCase())?.test ?? matcher([skill])).test(text);
}
export function jobSkills(requirements: string) {
  const result = new Map<string, string>();
  for (const part of parseSkills(requirements)) {
    const exact = lookup.get(part.toLowerCase());
    if (exact) result.set(exact.name, part);
    else {
      const matches = patterns.filter(({ test }) => test.test(part));
      if (!matches.length && /^[A-Za-z][\w+#.-]{1,20}$/.test(part))
        result.set(part, part);
      for (const { name } of matches)
        if (!result.has(name)) result.set(name, name);
    }
  }
  return [...result.values()];
}
