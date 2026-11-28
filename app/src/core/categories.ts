// Placeholder categories and their names in summaries ("9 people, 3 organisations"). Everything sensitive is always
// redacted; job titles, dates and money are the optional extras (pipeline.ts EXTRA_CATEGORIES).
export const CATEGORIES = ['PERSON', 'ORGANISATION', 'PROJECT', 'EMAIL', 'PHONE', 'URL', 'IP_ADDRESS', 'ADDRESS', 'LOCATION', 'NATIONAL_ID',
  'FINANCIAL_ACCOUNT', 'REFERENCE', 'DATE_OF_BIRTH', 'AGE', 'HEALTH', 'ETHNICITY', 'RELIGION', 'POLITICS', 'SEXUALITY', 'TRADE_UNION',
  'BIOMETRIC', 'CRIMINAL', 'SECRET', 'INTERNAL_HOST', 'JOB_TITLE', 'DATE', 'MONEY'];

// Plural names for summaries ("9 people, 3 organisations").
const NOUNS: Record<string, [string, string]> = {
  PERSON: ['person', 'people'], ORGANISATION: ['organisation', 'organisations'], PROJECT: ['project name', 'project names'],
  EMAIL: ['email address', 'email addresses'], PHONE: ['phone number', 'phone numbers'], URL: ['web link', 'web links'], IP_ADDRESS: ['IP address', 'IP addresses'],
  ADDRESS: ['address', 'addresses'], LOCATION: ['place', 'places'], NATIONAL_ID: ['ID number', 'ID numbers'], FINANCIAL_ACCOUNT: ['account number', 'account numbers'],
  REFERENCE: ['reference', 'references'], DATE_OF_BIRTH: ['date of birth', 'dates of birth'], AGE: ['age', 'ages'], HEALTH: ['health detail', 'health details'],
  ETHNICITY: ['ethnicity detail', 'ethnicity details'], RELIGION: ['religion detail', 'religion details'], POLITICS: ['political detail', 'political details'],
  SEXUALITY: ['sexuality detail', 'sexuality details'], TRADE_UNION: ['trade-union detail', 'trade-union details'], BIOMETRIC: ['biometric detail', 'biometric details'],
  CRIMINAL: ['criminal-record detail', 'criminal-record details'], SECRET: ['password or secret', 'passwords and secrets'], INTERNAL_HOST: ['internal host or path', 'internal hosts and paths'],
  JOB_TITLE: ['job title', 'job titles'], DATE: ['date', 'dates'], MONEY: ['money amount', 'money amounts'],
};
export const listJoin = (a: string[]) => a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
export const noun = (cat: string, n: number) => (NOUNS[cat] ?? [cat.toLowerCase(), cat.toLowerCase()])[n === 1 ? 0 : 1];
