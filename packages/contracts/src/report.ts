export type ReportUsage = {
  sessions: number;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  estimatedApiCostUsd: number;
};

export type DeveloperReportPerson = ReportUsage & {
  personId: number;
  developer: string;
  team: string | null;
  usageRepositories: number;
  syncedCommits: number | null;
};

export type DeveloperReportDetail = Pick<DeveloperReportPerson, 'personId' | 'developer' | 'team'> & {
  repository: string | null;
  repositoryType: 'Work' | 'Outside configured work' | 'No repository reported' | 'Work namespaces unavailable';
} & (
  { source: 'Claude Code'; model: string; effort: string | null; usage: ReportUsage } |
  { source: 'Git sync'; commits: number }
);

export type DeveloperReport = {
  from: string;
  to: string;
  timezone: string;
  gitSyncConfigured: boolean;
  people: DeveloperReportPerson[];
  detail: DeveloperReportDetail[];
};
