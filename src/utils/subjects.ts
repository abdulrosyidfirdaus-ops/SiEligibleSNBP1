import type { Subject } from '../types/snbp';

/**
 * Normalizes a subject name or code for case-insensitive, punctuation-insensitive matching.
 * Treats "&" identically to "dan".
 */
export function normalizeSubjectKey(val: string): string {
  return String(val ?? '')
    .toLowerCase()
    .replace(/&/g, ' dan ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function compactSubjectKey(val: string): string {
  return normalizeSubjectKey(val).replace(/\s+/g, '');
}

interface CanonicalSubjectGroup {
  canonicalId: string;
  label: string;
  preferredCode: string;
  aliases: string[];
}

/**
 * Conservative canonical alias table for Indonesian Kurikulum Merdeka subjects.
 * Distinct subjects (e.g. Matematika vs Matematika Tingkat Lanjut, Bahasa Inggris
 * vs Bahasa Inggris Tingkat Lanjut, Sejarah vs Sosiologi) MUST remain separate.
 */
const CANONICAL_GROUPS: CanonicalSubjectGroup[] = [
  {
    canonicalId: 'AGAMA_BP',
    label: 'Pendidikan Agama & Budi Pekerti',
    preferredCode: 'PAIBP',
    aliases: [
      'pabp',
      'paibp',
      'paidbp',
      'pai',
      'pa dan bp',
      'pend agama dan budi pekerti',
      'pend agama islam dan budi pekerti',
      'pendidikan agama budi pekerti',
      'pendidikan agama dan budi pekerti',
      'pendidikan agama islam budi pekerti',
      'pendidikan agama islam dan budi pekerti',
      'pendidikan agama islam',
      'agama',
      'agama islam',
    ],
  },
  {
    canonicalId: 'PP',
    label: 'Pendidikan Pancasila',
    preferredCode: 'PP',
    aliases: [
      'pp',
      'pkn',
      'ppkn',
      'pendidikan pancasila',
      'pendidikan pancasila dan kewarganegaraan',
      'pendidikan kewarganegaraan',
    ],
  },
  {
    canonicalId: 'BIN',
    label: 'Bahasa Indonesia',
    preferredCode: 'BIN',
    aliases: ['bin', 'bind', 'bindo', 'b indonesia', 'bahasa indonesia'],
  },
  {
    canonicalId: 'MTK',
    label: 'Matematika',
    preferredCode: 'MTK',
    aliases: [
      'mtk',
      'mu',
      'mat',
      'matematika',
      'matematika umum',
      'matematika wajib',
    ],
  },
  {
    canonicalId: 'MTL',
    label: 'Matematika Tingkat Lanjut',
    preferredCode: 'MTL',
    aliases: [
      'mtl',
      'matematika tingkat lanjut',
      'matematika lanjut',
      'matematika peminatan',
    ],
  },
  {
    canonicalId: 'BIG',
    label: 'Bahasa Inggris',
    preferredCode: 'BIG',
    aliases: [
      'big',
      'bing',
      'b inggris',
      'bahasa inggris',
      'bahasa inggris umum',
      'bahasa inggris wajib',
    ],
  },
  {
    canonicalId: 'BITL',
    label: 'Bahasa Inggris Tingkat Lanjut',
    preferredCode: 'BITL',
    aliases: [
      'bitl',
      'bahasa inggris tingkat lanjut',
      'bahasa inggris lanjut',
    ],
  },
  {
    canonicalId: 'SEJ',
    label: 'Sejarah',
    preferredCode: 'SEJ',
    aliases: ['sej', 'sejarah', 'sejarah indonesia'],
  },
  {
    canonicalId: 'FIS',
    label: 'Fisika',
    preferredCode: 'FIS',
    aliases: ['fis', 'fisika'],
  },
  {
    canonicalId: 'KIM',
    label: 'Kimia',
    preferredCode: 'KIM',
    aliases: ['kim', 'kimia'],
  },
  {
    canonicalId: 'BIO',
    label: 'Biologi',
    preferredCode: 'BIO',
    aliases: ['bio', 'biologi'],
  },
  {
    canonicalId: 'EKO',
    label: 'Ekonomi',
    preferredCode: 'EKO',
    aliases: ['eko', 'ekonomi'],
  },
  {
    canonicalId: 'GEO',
    label: 'Geografi',
    preferredCode: 'GEO',
    aliases: ['geo', 'geografi'],
  },
  {
    canonicalId: 'SOS',
    label: 'Sosiologi',
    preferredCode: 'SOS',
    aliases: ['sos', 'sosiologi'],
  },
  {
    canonicalId: 'PJOK',
    label: 'Pendidikan Jasmani, Olahraga, dan Kesehatan',
    preferredCode: 'PJOK',
    aliases: [
      'pjok',
      'pjodk',
      'penjas',
      'penjaskes',
      'penjasorkes',
      'pendidikan jasmani olahraga dan kesehatan',
      'pendidikan jasmani olah raga dan kesehatan',
    ],
  },
  {
    canonicalId: 'SB',
    label: 'Seni dan Budaya',
    preferredCode: 'SDB',
    aliases: ['sb', 'sdb', 'sbk', 'seni budaya', 'seni dan budaya'],
  },
  {
    canonicalId: 'INF',
    label: 'Informatika',
    preferredCode: 'INF',
    aliases: ['inf', 'informatika'],
  },
  {
    canonicalId: 'PKWU',
    label: 'Prakarya dan Kewirausahaan',
    preferredCode: 'PKWU',
    aliases: [
      'pkwu',
      'pdk',
      'prakarya',
      'prakarya dan kewirausahaan',
    ],
  },
  {
    canonicalId: 'MLBD',
    label: 'Muatan Lokal Bahasa Daerah',
    preferredCode: 'MLBD',
    aliases: ['mlbd', 'muatan lokal bahasa daerah'],
  },
];

const ALIAS_TO_CANONICAL = new Map<string, CanonicalSubjectGroup>();
for (const group of CANONICAL_GROUPS) {
  ALIAS_TO_CANONICAL.set(compactSubjectKey(group.label), group);
  ALIAS_TO_CANONICAL.set(compactSubjectKey(group.preferredCode), group);
  for (const alias of group.aliases) {
    ALIAS_TO_CANONICAL.set(compactSubjectKey(alias), group);
  }
}

export function getCanonicalGroup(rawNameOrCode: string): CanonicalSubjectGroup | null {
  const compact = compactSubjectKey(rawNameOrCode);
  if (!compact) return null;
  return ALIAS_TO_CANONICAL.get(compact) ?? null;
}

/**
 * Generates a sensible subject code from a subject name.
 * If the name itself is already a short abbreviation (e.g. "PAIBP", "PJOK"),
 * keep it verbatim rather than collapsing it to a single letter ("P").
 */
export function generateSubjectCode(rawName: string, usedCodes: Set<string>, fallbackOrder: number): string {
  const cleanName = String(rawName ?? '').trim();
  const compactUpper = cleanName.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const words = cleanName
    .split(/\s+/)
    .filter((w) => w.length > 0 && w.toLowerCase() !== 'dan' && w !== '&');

  let candidate: string;
  if (words.length === 1 && compactUpper.length >= 2 && compactUpper.length <= 8) {
    candidate = compactUpper;
  } else {
    const initials = words
      .map((w) => w[0].toUpperCase())
      .join('')
      .slice(0, 6);
    candidate = initials || compactUpper.slice(0, 6) || 'MP';
  }

  if (usedCodes.has(candidate)) {
    candidate = `${candidate.slice(0, 16)}${fallbackOrder}`;
  }
  return candidate.slice(0, 24);
}

/**
 * Finds an existing subject matching a raw imported subject name or code.
 * Resolution priority:
 * 1. Exact normalized name match
 * 2. Exact normalized code match
 * 3. Canonical alias group match (matching subject's name or code)
 */
export function findMatchingSubject(
  rawNameOrCode: string,
  subjects: Subject[],
): Subject | null {
  const compact = compactSubjectKey(rawNameOrCode);
  if (!compact) return null;

  // 1. Exact name match
  const byName = subjects.find((s) => compactSubjectKey(s.name) === compact);
  if (byName) return byName;

  // 2. Exact code match
  const byCode = subjects.find((s) => compactSubjectKey(s.code) === compact);
  if (byCode) return byCode;

  // 3. Canonical group match (preferring active subjects, then earliest sortOrder/id)
  const group = ALIAS_TO_CANONICAL.get(compact);
  if (!group) return null;

  const candidates = subjects.filter((s) => {
    const nameGroup = ALIAS_TO_CANONICAL.get(compactSubjectKey(s.name));
    const codeGroup = ALIAS_TO_CANONICAL.get(compactSubjectKey(s.code));
    return nameGroup?.canonicalId === group.canonicalId || codeGroup?.canonicalId === group.canonicalId;
  });

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
    return a.sortOrder - b.sortOrder || a.id - b.id;
  });
  return candidates[0];
}

export interface DuplicateSubjectGroup {
  groupKey: string;
  label: string;
  suggestedTargetId: number;
  subjects: Subject[];
}

/**
 * Detects groups of subjects in the user's database that refer to the same canonical
 * subject (or share identical normalized names).
 */
export function detectDuplicateSubjectGroups(
  subjects: Subject[],
  gradeCountsBySubject?: Record<number, number>,
): DuplicateSubjectGroup[] {
  const buckets = new Map<string, { label: string; items: Subject[] }>();

  for (const subj of subjects) {
    const byName = getCanonicalGroup(subj.name);
    const byCode = getCanonicalGroup(subj.code);
    const group = byName ?? byCode;
    const key = group ? `canon:${group.canonicalId}` : `norm:${compactSubjectKey(subj.name)}`;
    const label = group ? group.label : subj.name;

    const existing = buckets.get(key);
    if (existing) {
      existing.items.push(subj);
    } else {
      buckets.set(key, { label, items: [subj] });
    }
  }

  const duplicates: DuplicateSubjectGroup[] = [];
  for (const [groupKey, bucket] of buckets.entries()) {
    if (bucket.items.length < 2) continue;

    // Suggest keeping the subject with the fullest readable name, breaking ties by most grades then lowest sortOrder.
    const ranked = [...bucket.items].sort((a, b) => {
      const aWords = a.name.trim().split(/\s+/).length;
      const bWords = b.name.trim().split(/\s+/).length;
      const aCount = gradeCountsBySubject?.[a.id] ?? 0;
      const bCount = gradeCountsBySubject?.[b.id] ?? 0;

      // Prefer descriptive full name over bare abbreviation (e.g. "Pendidikan Agama Islam dan Budi Pekerti" > "PAIBP")
      if (aWords === 1 && bWords > 1) return 1;
      if (bWords === 1 && aWords > 1) return -1;

      if (bCount !== aCount) return bCount - aCount;
      if (b.name.length !== a.name.length) return b.name.length - a.name.length;
      return a.sortOrder - b.sortOrder || a.id - b.id;
    });

    duplicates.push({
      groupKey,
      label: bucket.label,
      suggestedTargetId: ranked[0].id,
      subjects: bucket.items.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
    });
  }

  return duplicates;
}
