import {
  Accreditation,
  CohortSummary,
  EligibleStatus,
  RankedStudent,
  SchoolSettings,
  SEMESTERS,
  Semester,
  StudentRecord,
  TieBreakerInfo,
  TieCriterion,
} from '../types/snbp';

const EPSILON = 1e-6;

export function roundTo(value: number, decimals = 3): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function formatScore(value: number, decimals = 3): string {
  return value.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function getAccreditationPercentage(accreditation: Accreditation): number {
  switch (accreditation) {
    case 'A':
      return 40;
    case 'B':
      return 25;
    case 'C':
      return 5;
    default:
      return 0;
  }
}

export function calculateQuota(
  totalStudents: number,
  settings: Pick<
    SchoolSettings,
    'accreditation' | 'manualMode' | 'manualPercentage' | 'manualCount'
  >,
): { quotaCount: number; quotaPercentage: number } {
  if (totalStudents <= 0) {
    const pct =
      settings.accreditation === 'MANUAL'
        ? settings.manualMode === 'PERCENT'
          ? Math.max(0, Math.min(100, settings.manualPercentage))
          : 0
        : getAccreditationPercentage(settings.accreditation);
    return { quotaCount: 0, quotaPercentage: pct };
  }

  if (settings.accreditation === 'MANUAL') {
    if (settings.manualMode === 'COUNT') {
      const count = Math.min(
        totalStudents,
        Math.max(0, Math.round(settings.manualCount)),
      );
      const pct = roundTo((count / totalStudents) * 100, 1);
      return { quotaCount: count, quotaPercentage: pct };
    }
    const pct = Math.max(0, Math.min(100, settings.manualPercentage));
    const count = Math.min(totalStudents, Math.ceil((totalStudents * pct) / 100));
    return { quotaCount: count, quotaPercentage: pct };
  }

  const pct = getAccreditationPercentage(settings.accreditation);
  const count = Math.min(totalStudents, Math.ceil((totalStudents * pct) / 100));
  return { quotaCount: count, quotaPercentage: pct };
}

interface ComputedMetrics {
  student: StudentRecord;
  semesterAverages: Record<Semester, number>;
  semesterCounts: Record<Semester, number>;
  totalScore: number;
  finalAverage: number;
  subjectCount: number;
}

export function computeStudentMetrics(student: StudentRecord): ComputedMetrics {
  const semesterSums: Record<Semester, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const semesterCounts: Record<Semester, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

  let totalScore = 0;
  let subjectCount = 0;

  for (const grade of student.grades) {
    if (grade.semester >= 1 && grade.semester <= 5 && Number.isFinite(grade.score)) {
      const sem = grade.semester as Semester;
      semesterSums[sem] += grade.score;
      semesterCounts[sem] += 1;
      totalScore += grade.score;
      subjectCount += 1;
    }
  }

  const semesterAverages: Record<Semester, number> = {
    1: semesterCounts[1] > 0 ? semesterSums[1] / semesterCounts[1] : 0,
    2: semesterCounts[2] > 0 ? semesterSums[2] / semesterCounts[2] : 0,
    3: semesterCounts[3] > 0 ? semesterSums[3] / semesterCounts[3] : 0,
    4: semesterCounts[4] > 0 ? semesterSums[4] / semesterCounts[4] : 0,
    5: semesterCounts[5] > 0 ? semesterSums[5] / semesterCounts[5] : 0,
  };

  const finalAverage = subjectCount > 0 ? totalScore / subjectCount : 0;

  return {
    student,
    semesterAverages,
    semesterCounts,
    totalScore,
    finalAverage,
    subjectCount,
  };
}

function compareDesc(a: number, b: number): number {
  const diff = b - a;
  if (Math.abs(diff) <= EPSILON) return 0;
  return diff > 0 ? 1 : -1;
}

export function compareMetrics(a: ComputedMetrics, b: ComputedMetrics): number {
  const totalDiff = compareDesc(a.totalScore, b.totalScore);
  if (totalDiff !== 0) return totalDiff;

  const avgDiff = compareDesc(a.finalAverage, b.finalAverage);
  if (avgDiff !== 0) return avgDiff;

  for (const sem of [5, 4, 3, 2, 1] as Semester[]) {
    const semDiff = compareDesc(a.semesterAverages[sem], b.semesterAverages[sem]);
    if (semDiff !== 0) return semDiff;
  }

  return a.student.nisn.localeCompare(b.student.nisn);
}

const CRITERION_LABELS: Record<TieCriterion, string> = {
  RATA_RATA_AKHIR: 'Rata-rata Akhir lebih tinggi',
  TOTAL_NILAI: 'Total Nilai keseluruhan lebih tinggi',
  SEM_5: 'Rata-rata Semester 5 lebih tinggi',
  SEM_4: 'Rata-rata Semester 4 lebih tinggi',
  SEM_3: 'Rata-rata Semester 3 lebih tinggi',
  SEM_2: 'Rata-rata Semester 2 lebih tinggi',
  SEM_1: 'Rata-rata Semester 1 lebih tinggi',
  IDENTIK: 'Seluruh nilai identik (diurutkan berdasarkan NISN)',
};

function resolveTieCriterion(a: ComputedMetrics, b: ComputedMetrics): TieCriterion {
  if (compareDesc(a.finalAverage, b.finalAverage) !== 0) return 'RATA_RATA_AKHIR';
  if (compareDesc(a.semesterAverages[5], b.semesterAverages[5]) !== 0) return 'SEM_5';
  if (compareDesc(a.semesterAverages[4], b.semesterAverages[4]) !== 0) return 'SEM_4';
  if (compareDesc(a.semesterAverages[3], b.semesterAverages[3]) !== 0) return 'SEM_3';
  if (compareDesc(a.semesterAverages[2], b.semesterAverages[2]) !== 0) return 'SEM_2';
  if (compareDesc(a.semesterAverages[1], b.semesterAverages[1]) !== 0) return 'SEM_1';
  return 'IDENTIK';
}

export function rankCohort(
  students: StudentRecord[],
  settings: SchoolSettings,
): { rankedStudents: RankedStudent[]; summary: CohortSummary } {
  const computed = students.map(computeStudentMetrics);
  computed.sort(compareMetrics);

  const totalStudents = computed.length;
  const { quotaCount, quotaPercentage } = calculateQuota(totalStudents, settings);

  // Deteksi nilai seri berdasarkan Total Nilai keseluruhan
  const tieGroups = new Map<string, ComputedMetrics[]>();
  for (const item of computed) {
    const key = roundTo(item.totalScore, 2).toFixed(2);
    const list = tieGroups.get(key) ?? [];
    list.push(item);
    tieGroups.set(key, list);
  }

  // Assign activeRank to non-withdrawn students in sorted order
  let activeCounter = 0;
  const activeRankMap = new Map<number, number | null>();
  for (const item of computed) {
    if (item.student.withdrawn) {
      activeRankMap.set(item.student.id, null);
    } else {
      activeCounter += 1;
      activeRankMap.set(item.student.id, activeCounter);
    }
  }

  const rankedStudents: RankedStudent[] = computed.map((item, idx) => {
    const academicRank = idx + 1;
    const activeRank = activeRankMap.get(item.student.id) ?? null;

    let status: EligibleStatus;
    if (item.student.withdrawn) {
      status = 'MENGUNDURKAN_DIRI';
    } else if (activeRank !== null && activeRank <= quotaCount) {
      status = academicRank <= quotaCount ? 'ELIGIBLE' : 'ELIGIBLE_PENGGANTI';
    } else {
      status = 'CADANGAN';
    }

    const key = roundTo(item.totalScore, 2).toFixed(2);
    const group = tieGroups.get(key) ?? [];
    let tieBreaker: TieBreakerInfo = {
      hasTie: false,
      resolvedBy: null,
      summary: '',
      tiedWithNames: [],
    };

    if (group.length > 1) {
      const peers = group.filter((p) => p.student.id !== item.student.id);
      const primaryPeer = peers[0];
      const resolvedBy = resolveTieCriterion(item, primaryPeer);
      const peerNames = peers.map((p) => p.student.name);
      tieBreaker = {
        hasTie: true,
        resolvedBy,
        tiedWithNames: peerNames,
        summary: `Seri Total Nilai (${formatScore(item.totalScore, 1)}) dengan ${peerNames.join(', ')}. Penentuan peringkat: ${CRITERION_LABELS[resolvedBy]}.`,
      };
    }

    return {
      id: item.student.id,
      nisn: item.student.nisn,
      nis: item.student.nis ?? '',
      name: item.student.name,
      className: item.student.className,
      withdrawn: item.student.withdrawn,
      withdrawnAt: item.student.withdrawnAt,
      semesterAverages: item.semesterAverages,
      semesterCounts: item.semesterCounts,
      totalScore: roundTo(item.totalScore, 2),
      finalAverage: roundTo(item.finalAverage, 3),
      subjectCount: item.subjectCount,
      academicRank,
      activeRank,
      status,
      tieBreaker,
      grades: item.student.grades,
    };
  });

  const activeEligibleCount = rankedStudents.filter(
    (s) => s.status === 'ELIGIBLE' || s.status === 'ELIGIBLE_PENGGANTI',
  ).length;
  const promotedCount = rankedStudents.filter(
    (s) => s.status === 'ELIGIBLE_PENGGANTI',
  ).length;
  const withdrawnCount = rankedStudents.filter(
    (s) => s.status === 'MENGUNDURKAN_DIRI',
  ).length;
  const reserveCount = rankedStudents.filter((s) => s.status === 'CADANGAN').length;

  const averages = rankedStudents.map((s) => s.finalAverage);
  const highestAverage = averages.length > 0 ? Math.max(...averages) : 0;
  const lowestAverage = averages.length > 0 ? Math.min(...averages) : 0;
  const cohortAverage =
    averages.length > 0
      ? roundTo(averages.reduce((acc, v) => acc + v, 0) / averages.length, 2)
      : 0;

  const semesterTrend = SEMESTERS.map((sem) => {
    const valid = rankedStudents.filter((s) => s.semesterCounts[sem] > 0);
    const avg =
      valid.length > 0
        ? roundTo(
            valid.reduce((acc, s) => acc + s.semesterAverages[sem], 0) / valid.length,
            2,
          )
        : 0;
    return {
      semester: `Sem ${sem}`,
      semesterNumber: sem,
      average: avg,
    };
  });

  const buckets = [
    { label: '< 75', min: -Infinity, max: 75 },
    { label: '75–79,9', min: 75, max: 80 },
    { label: '80–84,9', min: 80, max: 85 },
    { label: '85–89,9', min: 85, max: 90 },
    { label: '90–94,9', min: 90, max: 95 },
    { label: '≥ 95', min: 95, max: Infinity },
  ];

  const gradeDistribution = buckets.map((bucket) => {
    const inBucket = rankedStudents.filter(
      (s) => s.finalAverage >= bucket.min && s.finalAverage < bucket.max,
    );
    const eligibleInBucket = inBucket.filter(
      (s) => s.status === 'ELIGIBLE' || s.status === 'ELIGIBLE_PENGGANTI',
    );
    return {
      range: bucket.label,
      count: inBucket.length,
      eligibleCount: eligibleInBucket.length,
    };
  });

  const statusBreakdown: CohortSummary['statusBreakdown'] = [
    {
      name: 'Eligible Utama',
      value: rankedStudents.filter((s) => s.status === 'ELIGIBLE').length,
      key: 'ELIGIBLE' as EligibleStatus,
    },
    {
      name: 'Eligible (Pengganti)',
      value: promotedCount,
      key: 'ELIGIBLE_PENGGANTI' as EligibleStatus,
    },
    {
      name: 'Cadangan',
      value: reserveCount,
      key: 'CADANGAN' as EligibleStatus,
    },
    {
      name: 'Mengundurkan Diri',
      value: withdrawnCount,
      key: 'MENGUNDURKAN_DIRI' as EligibleStatus,
    },
  ].filter((item) => item.value > 0);

  return {
    rankedStudents,
    summary: {
      totalStudents,
      quotaPercentage,
      quotaCount,
      activeEligibleCount,
      promotedCount,
      withdrawnCount,
      reserveCount,
      highestAverage,
      lowestAverage,
      cohortAverage,
      semesterTrend,
      gradeDistribution,
      statusBreakdown,
    },
  };
}
