import type {
  Accreditation,
  CohortResponse,
  GradeRecord,
  ManualQuotaMode,
} from '../types/snbp';
import {
  bulkImportStudentsInFirestore,
  clearAllStudentsInFirestore,
  createStudentInFirestore,
  createSubjectInFirestore,
  deleteStudentInFirestore,
  deleteSubjectInFirestore,
  fetchCohortFromFirestore,
  mergeSubjectsInFirestore,
  toggleStudentWithdrawInFirestore,
  updateSettingsInFirestore,
  updateStudentInFirestore,
  updateSubjectInFirestore,
} from './firestoreCohort';

export async function fetchCohort(): Promise<CohortResponse> {
  return fetchCohortFromFirestore();
}

export async function createStudent(payload: {
  nisn: string;
  nis?: string;
  name: string;
  className: string;
  grades: GradeRecord[];
}): Promise<{ id: number; cohort: CohortResponse }> {
  return createStudentInFirestore(payload);
}

export async function updateStudent(
  id: number,
  payload: {
    nisn: string;
    nis?: string;
    name: string;
    className: string;
    grades: GradeRecord[];
  },
): Promise<{ cohort: CohortResponse }> {
  return updateStudentInFirestore(id, payload);
}

export async function toggleStudentWithdraw(
  id: number,
  withdrawn: boolean,
): Promise<{ cohort: CohortResponse }> {
  return toggleStudentWithdrawInFirestore(id, withdrawn);
}

export async function deleteStudent(
  id: number,
): Promise<{ cohort: CohortResponse }> {
  return deleteStudentInFirestore(id);
}

export async function bulkImportStudents(payload: {
  replaceAll: boolean;
  rows: Array<{
    nisn: string;
    nis?: string;
    name: string;
    className: string;
    grades: Array<{ subjectName: string; semester: number; score: number }>;
  }>;
}): Promise<{ inserted: number; updated: number; cohort: CohortResponse }> {
  return bulkImportStudentsInFirestore(payload);
}

export async function clearAllStudents(): Promise<{ cohort: CohortResponse }> {
  return clearAllStudentsInFirestore();
}

export async function createSubject(payload: {
  code: string;
  name: string;
}): Promise<{ cohort: CohortResponse }> {
  return createSubjectInFirestore(payload);
}

export async function updateSubject(
  id: number,
  payload: { code: string; name: string },
): Promise<{ cohort: CohortResponse }> {
  return updateSubjectInFirestore(id, payload);
}

export async function deleteSubject(
  id: number,
): Promise<{ cohort: CohortResponse }> {
  return deleteSubjectInFirestore(id);
}

export async function mergeSubjects(
  sourceIds: number[],
  targetId: number,
): Promise<{ movedGrades: number; cohort: CohortResponse }> {
  return mergeSubjectsInFirestore(sourceIds, targetId);
}

export async function updateSettings(payload: {
  schoolName: string;
  npsn: string;
  academicYear: string;
  principalName: string;
  principalNip: string;
  accreditation: Accreditation;
  manualMode: ManualQuotaMode;
  manualPercentage: number;
  manualCount: number;
}): Promise<{ cohort: CohortResponse }> {
  return updateSettingsInFirestore(payload);
}
