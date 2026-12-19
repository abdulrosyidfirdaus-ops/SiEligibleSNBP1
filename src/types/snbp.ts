export type Semester = 1 | 2 | 3 | 4 | 5;

export const SEMESTERS: Semester[] = [1, 2, 3, 4, 5];

export type Accreditation = 'A' | 'B' | 'C' | 'MANUAL';

export type ManualQuotaMode = 'PERCENT' | 'COUNT';

export type EligibleStatus =
  | 'ELIGIBLE'
  | 'ELIGIBLE_PENGGANTI'
  | 'CADANGAN'
  | 'MENGUNDURKAN_DIRI';

export interface Subject {
  id: number;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export interface GradeRecord {
  subjectId: number;
  semester: Semester;
  score: number;
}

export interface StudentRecord {
  id: number;
  nisn: string;
  nis: string;
  name: string;
  className: string;
  withdrawn: boolean;
  withdrawnAt: string | null;
  grades: GradeRecord[];
}

export interface SchoolSettings {
  id: number;
  schoolName: string;
  npsn: string;
  academicYear: string;
  principalName: string;
  principalNip: string;
  accreditation: Accreditation;
  manualMode: ManualQuotaMode;
  manualPercentage: number;
  manualCount: number;
  updatedAt: string;
}

export type TieCriterion =
  | 'RATA_RATA_AKHIR'
  | 'TOTAL_NILAI'
  | 'SEM_5'
  | 'SEM_4'
  | 'SEM_3'
  | 'SEM_2'
  | 'SEM_1'
  | 'IDENTIK';

export interface TieBreakerInfo {
  hasTie: boolean;
  resolvedBy: TieCriterion | null;
  summary: string;
  tiedWithNames: string[];
}

export interface RankedStudent {
  id: number;
  nisn: string;
  nis: string;
  name: string;
  className: string;
  withdrawn: boolean;
  withdrawnAt: string | null;
  semesterAverages: Record<Semester, number>;
  semesterCounts: Record<Semester, number>;
  totalScore: number;
  finalAverage: number;
  subjectCount: number;
  academicRank: number;
  activeRank: number | null;
  status: EligibleStatus;
  tieBreaker: TieBreakerInfo;
  grades: GradeRecord[];
}

export interface CohortSummary {
  totalStudents: number;
  quotaPercentage: number;
  quotaCount: number;
  activeEligibleCount: number;
  promotedCount: number;
  withdrawnCount: number;
  reserveCount: number;
  highestAverage: number;
  lowestAverage: number;
  cohortAverage: number;
  semesterTrend: Array<{
    semester: string;
    semesterNumber: Semester;
    average: number;
  }>;
  gradeDistribution: Array<{
    range: string;
    count: number;
    eligibleCount: number;
  }>;
  statusBreakdown: Array<{
    name: string;
    value: number;
    key: EligibleStatus;
  }>;
}

export interface CohortResponse {
  settings: SchoolSettings;
  subjects: Subject[];
  rankedStudents: RankedStudent[];
  summary: CohortSummary;
}
