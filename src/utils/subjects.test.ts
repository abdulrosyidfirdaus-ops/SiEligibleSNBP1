import assert from 'node:assert/strict';
import test from 'node:test';
import type { Subject } from '../types/snbp';
import {
  detectDuplicateSubjectGroups,
  findMatchingSubject,
  generateSubjectCode,
} from './subjects';

const sampleSubjects: Subject[] = [
  {
    id: 1,
    code: 'PABP',
    name: 'Pendidikan Agama & Budi Pekerti',
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 2,
    code: 'P',
    name: 'PAIBP',
    sortOrder: 2,
    isActive: true,
  },
  {
    id: 3,
    code: 'PAIBP',
    name: 'Pendidikan Agama Islam dan Budi Pekerti',
    sortOrder: 3,
    isActive: true,
  },
  {
    id: 4,
    code: 'MTK',
    name: 'Matematika',
    sortOrder: 4,
    isActive: true,
  },
  {
    id: 5,
    code: 'MTL',
    name: 'Matematika Tingkat Lanjut',
    sortOrder: 5,
    isActive: true,
  },
  {
    id: 6,
    code: 'BIG',
    name: 'Bahasa Inggris',
    sortOrder: 6,
    isActive: true,
  },
  {
    id: 7,
    code: 'BITL',
    name: 'Bahasa Inggris Tingkat Lanjut',
    sortOrder: 7,
    isActive: true,
  },
];

test('findMatchingSubject unifies PABP, PAIBP, and Pendidikan Agama Islam dan Budi Pekerti', () => {
  const onlyDefault: Subject[] = [sampleSubjects[0]];
  assert.equal(findMatchingSubject('PAIBP', onlyDefault)?.id, 1);
  assert.equal(
    findMatchingSubject('Pendidikan Agama Islam dan Budi Pekerti', onlyDefault)?.id,
    1,
  );
  assert.equal(findMatchingSubject('PAIDBP', onlyDefault)?.id, 1);
  assert.equal(findMatchingSubject('Pendidikan Agama & Budi Pekerti', onlyDefault)?.id, 1);
});

test('findMatchingSubject keeps distinct Kurikulum Merdeka subjects separate', () => {
  assert.equal(findMatchingSubject('Matematika (Umum)', sampleSubjects)?.id, 4);
  assert.equal(findMatchingSubject('Matematika Tingkat Lanjut', sampleSubjects)?.id, 5);
  assert.equal(findMatchingSubject('Bahasa Inggris', sampleSubjects)?.id, 6);
  assert.equal(findMatchingSubject('Bahasa Inggris Tingkat Lanjut', sampleSubjects)?.id, 7);
});

test('detectDuplicateSubjectGroups finds the three religious education duplicates and picks the best target', () => {
  const groups = detectDuplicateSubjectGroups(sampleSubjects, {
    1: 10,
    2: 30,
    3: 45,
  });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].subjects.length, 3);
  assert.deepEqual(
    groups[0].subjects.map((s) => s.id),
    [1, 2, 3],
  );
  assert.equal(groups[0].suggestedTargetId, 3);
});

test('generateSubjectCode preserves short single-word abbreviations like PAIBP instead of P', () => {
  const used = new Set<string>();
  assert.equal(generateSubjectCode('PAIBP', used, 1), 'PAIBP');
  assert.equal(generateSubjectCode('PJOK', used, 2), 'PJOK');
  assert.equal(generateSubjectCode('Pendidikan Agama Islam dan Budi Pekerti', used, 3), 'PAIBP');
});
