import {
  normalizeSkill,
  SKILL_ALIASES as CV_ALIASES,
} from '../recruitment/scoring.js';

/**
 * Skill names for the question library. This extends the list used to score CVs
 * without changing it, so existing CV scores stay as they are.
 */
const MORE: Record<string, string[]> = {
  JavaScript: ['js'],
  TypeScript: ['ts'],
  'Node.js': ['node'],
  'Next.js': ['next js'],
  React: ['react js'],
  Vue: ['vue js'],
  Angular: ['angularjs'],
  'React Native': ['react native'],
  Kubernetes: ['k8'],
  AWS: ['amazon web services'],
  'CI/CD': ['ci cd', 'ci-cd'],
  HTML: ['html', 'html5'],
  CSS: ['css', 'css3'],
  Sass: ['sass', 'scss'],
  'Tailwind CSS': ['tailwind css', 'tailwind', 'tailwindcss'],
  Redux: ['redux'],
  jQuery: ['jquery'],
  Express: ['express.js', 'expressjs'],
  Django: ['django'],
  Flask: ['flask'],
  FastAPI: ['fastapi'],
  Spring: ['spring', 'spring framework'],
  Hibernate: ['hibernate'],
  SQL: ['sql'],
  NoSQL: ['nosql'],
  'SQL Server': ['sql server', 'mssql', 'ms sql', 'ms sql server'],
  Oracle: ['oracle', 'oracle database'],
  Elasticsearch: ['elasticsearch', 'elastic search'],
  Kafka: ['kafka', 'apache kafka'],
  RabbitMQ: ['rabbitmq'],
  Airflow: ['airflow', 'apache airflow'],
  Spark: ['spark', 'apache spark', 'pyspark'],
  Hadoop: ['hadoop'],
  dbt: ['dbt'],
  'Data Warehouse': ['data warehouse', 'kho dữ liệu'],
  Azure: ['azure', 'microsoft azure'],
  GCP: ['gcp', 'google cloud', 'google cloud platform'],
  Terraform: ['terraform'],
  Ansible: ['ansible'],
  Jenkins: ['jenkins'],
  Nginx: ['nginx'],
  Linux: ['linux'],
  Prometheus: ['prometheus'],
  Grafana: ['grafana'],
  Playwright: ['playwright'],
  Selenium: ['selenium'],
  Cypress: ['cypress'],
  Postman: ['postman'],
  Jest: ['jest'],
  Flutter: ['flutter'],
  Dart: ['dart'],
  Firebase: ['firebase'],
  Android: ['android'],
  iOS: ['ios'],
  Swift: ['swift'],
  Kotlin: ['kotlin'],
  PHP: ['php'],
  Laravel: ['laravel'],
  Ruby: ['ruby'],
  'Ruby on Rails': ['ruby on rails', 'rails'],
  Rust: ['rust'],
  Scala: ['scala'],
  '.NET': ['.net', 'dotnet', '.net core'],
  'ASP.NET': ['asp.net', 'asp.net core', 'asp.net mvc'],
  'Entity Framework': ['entity framework', 'ef core'],
  PyTorch: ['pytorch'],
  TensorFlow: ['tensorflow'],
  'scikit-learn': ['scikit-learn', 'sklearn'],
  Pandas: ['pandas'],
  NumPy: ['numpy'],
  'Machine Learning': ['machine learning', 'học máy'],
  'Deep Learning': ['deep learning', 'học sâu'],
  NLP: ['nlp', 'xử lý ngôn ngữ tự nhiên', 'natural language processing'],
  'REST API': ['rest api', 'restful api', 'restful', 'rest apis'],
  gRPC: ['grpc'],
  Microservices: ['microservices', 'microservice'],
  MVC: ['mvc'],
};
const ALIASES: [alias: string, name: string][] = [
  ...Object.entries(CV_ALIASES),
  ...Object.entries(MORE).flatMap(([name, list]) =>
    list.map((alias): [string, string] => [alias, name]),
  ),
];
const squash = (text: string) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s._-]+/g, '');
const byKey = new Map(ALIASES.map(([alias, name]) => [squash(alias), name]));

/** The library's name for a skill: "ReactJS", "react.js" and "React" are one. */
export const canonicalSkill = (value: string) =>
  byKey.get(squash(value)) ?? normalizeSkill(value.normalize('NFC'));
/** Equal for the same skill, also for skills that are not in the list above. */
export const skillKey = (value: string) => squash(canonicalSkill(value));
export const uniqueSkills = (list: string[]) => [
  ...new Map(
    list
      .map(canonicalSkill)
      .filter(Boolean)
      .map((s) => [skillKey(s), s] as const),
  ).values(),
];

const matcher = (alias: string) =>
  new RegExp(
    '(?<![\\p{L}\\p{N}])' +
      alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+') +
      '(?![\\p{L}\\p{N}#+])',
    'giu',
  );
// Longest first, so "SQL Server" is not also read as "SQL".
const matchers = [...ALIASES]
  .sort((a, b) => b[0].length - a[0].length)
  // "Go", "next", "node" and "spring" alone are also everyday words.
  .map(([alias, name]) => ({
    name,
    find: matcher(alias),
    exact: /^(go|express|spring|dart|swift|rust|spark|node|rails)$/.test(alias),
  }));

/** Known skills that the text names. */
export function findSkills(text: string): string[] {
  let rest = text.normalize('NFC');
  const found: { name: string; at: number }[] = [];
  for (const { name, find, exact } of matchers)
    rest = rest.replace(find, (hit, at: number) => {
      // An everyday word counts only when written as a name.
      if (exact && hit === hit.toLowerCase()) return hit;
      found.push({ name, at });
      return ' '.repeat(hit.length);
    });
  return [
    ...new Set(found.sort((a, b) => a.at - b.at).map((skill) => skill.name)),
  ];
}
/** The name as a word of its own, also in lower case. Not Java in JavaScript. */
export const hasWord = (text: string, name: string) =>
  matcher(name.normalize('NFC')).test(text.normalize('NFC'));
/** Does this text really name the skill, not just something like it? */
export function mentions(text: string, skill: string) {
  const name = canonicalSkill(skill);
  return byKey.has(squash(skill))
    ? findSkills(text).includes(name)
    : matcher(name).test(text.normalize('NFC'));
}
