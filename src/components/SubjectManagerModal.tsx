import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Merge, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { Subject } from '../types/snbp';
import { detectDuplicateSubjectGroups } from '../utils/subjects';

interface SubjectManagerModalProps {
  subjects: Subject[];
  gradeCountsBySubject?: Record<number, number>;
  onClose: () => void;
  onAdd: (payload: { code: string; name: string }) => Promise<void>;
  onUpdate: (id: number, payload: { code: string; name: string }) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onMerge: (sourceIds: number[], targetId: number) => Promise<{ movedGrades: number }>;
}

export function SubjectManagerModal({
  subjects,
  gradeCountsBySubject = {},
  onClose,
  onAdd,
  onUpdate,
  onDelete,
  onMerge,
}: SubjectManagerModalProps) {
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editName, setEditName] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [mergeTargetId, setMergeTargetId] = useState<number | null>(null);
  const [groupTargetOverrides, setGroupTargetOverrides] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const duplicateGroups = useMemo(
    () => detectDuplicateSubjectGroups(subjects, gradeCountsBySubject),
    [subjects, gradeCountsBySubject],
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!newName.trim()) {
      setError('Nama mata pelajaran wajib diisi.');
      return;
    }
    setBusy(true);
    try {
      await onAdd({ code: newCode.trim().toUpperCase(), name: newName.trim() });
      setNewCode('');
      setNewName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah mata pelajaran.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartEdit = (subj: Subject) => {
    setEditingId(subj.id);
    setEditCode(subj.code);
    setEditName(subj.name);
    setError(null);
    setSuccess(null);
  };

  const handleSaveEdit = async (id: number) => {
    setError(null);
    setSuccess(null);
    if (!editCode.trim() || !editName.trim()) {
      setError('Kode dan Nama mata pelajaran wajib diisi.');
      return;
    }
    setBusy(true);
    try {
      await onUpdate(id, { code: editCode.trim().toUpperCase(), name: editName.trim() });
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui mata pelajaran.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (subj: Subject) => {
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      await onDelete(subj.id);
      setSelectedIds((prev) => prev.filter((id) => id !== subj.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus mata pelajaran.');
    } finally {
      setBusy(false);
    }
  };

  const toggleSelectSubject = (id: number) => {
    setSelectedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      if (!next.includes(mergeTargetId ?? -1)) {
        setMergeTargetId(next[0] ?? null);
      }
      return next;
    });
  };

  const executeMerge = async (sourceIds: number[], targetId: number, targetLabel: string) => {
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await onMerge(sourceIds, targetId);
      setSelectedIds([]);
      setMergeTargetId(null);
      setSuccess(
        `Berhasil menggabungkan ${sourceIds.length} mapel ke "${targetLabel}" (${res.movedGrades} nilai dipindahkan tanpa kehilangan data).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menggabungkan mata pelajaran.');
    } finally {
      setBusy(false);
    }
  };

  const handleManualMerge = async () => {
    if (selectedIds.length < 2) {
      setError('Centang minimal 2 mata pelajaran untuk digabungkan.');
      return;
    }
    const targetId =
      mergeTargetId && selectedIds.includes(mergeTargetId) ? mergeTargetId : selectedIds[0];
    const targetSubj = subjects.find((s) => s.id === targetId);
    if (!targetSubj) return;
    const sourceIds = selectedIds.filter((id) => id !== targetId);
    await executeMerge(sourceIds, targetId, targetSubj.name);
  };

  const selectedSubjects = subjects.filter((s) => selectedIds.includes(s.id));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="subject-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 id="subject-modal-title" className="text-lg font-bold text-slate-900">
              Kelola Mata Pelajaran Kurikulum Merdeka
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tambah, ubah, atau gabungkan mata pelajaran ganda tanpa menghapus nilai siswa
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kelola mata pelajaran"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex-1 min-h-0 overflow-y-auto space-y-5">
          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 p-3 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div
              role="status"
              className="flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-900"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>{success}</span>
            </div>
          )}

          {duplicateGroups.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
              <div className="flex items-start gap-2 text-xs text-amber-900">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                <div>
                  <div className="font-bold">
                    {duplicateGroups.length} kelompok mata pelajaran duplikat terdeteksi
                  </div>
                  <p className="mt-0.5 text-amber-800">
                    Pilih nama utama yang ingin dipertahankan, lalu klik Gabungkan. Seluruh nilai
                    siswa dari mapel lain di kelompok ini akan otomatis dipindahkan.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {duplicateGroups.map((group) => {
                  const chosenTargetId =
                    groupTargetOverrides[group.groupKey] ?? group.suggestedTargetId;
                  const targetSubj =
                    group.subjects.find((s) => s.id === chosenTargetId) ?? group.subjects[0];
                  const sourceIds = group.subjects
                    .filter((s) => s.id !== targetSubj.id)
                    .map((s) => s.id);

                  return (
                    <div
                      key={group.groupKey}
                      className="bg-white border border-amber-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900">
                          {group.subjects.map((s) => `${s.code} (${s.name})`).join(' · ')}
                        </div>
                        <label className="flex items-center gap-2 text-xs text-slate-600">
                          <span className="shrink-0">Pertahankan:</span>
                          <select
                            aria-label={`Pilih nama utama untuk ${group.label}`}
                            value={targetSubj.id}
                            onChange={(e) =>
                              setGroupTargetOverrides((prev) => ({
                                ...prev,
                                [group.groupKey]: Number(e.target.value),
                              }))
                            }
                            className="min-w-0 flex-1 px-2 py-1 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-300 rounded"
                          >
                            {group.subjects.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.code} — {s.name} ({gradeCountsBySubject[s.id] ?? 0} nilai)
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => executeMerge(sourceIds, targetSubj.id, targetSubj.name)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-50 rounded-lg cursor-pointer shrink-0"
                      >
                        <Merge className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Gabungkan</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="Kode (mis. INF)"
              aria-label="Kode mata pelajaran baru"
              className="sm:w-32 px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nama mata pelajaran (mis. Informatika)"
              aria-label="Nama mata pelajaran baru"
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Tambah</span>
            </button>
          </form>

          {selectedSubjects.length >= 2 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="font-semibold">
                  Gabungkan {selectedSubjects.length} mapel terpilih ke:
                </span>
                <select
                  aria-label="Pilih mata pelajaran tujuan penggabungan"
                  value={mergeTargetId ?? selectedSubjects[0].id}
                  onChange={(e) => setMergeTargetId(Number(e.target.value))}
                  className="px-2 py-1 text-xs font-medium text-slate-900 bg-white border border-blue-300 rounded"
                >
                  {selectedSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds([]);
                    setMergeTargetId(null);
                  }}
                  className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleManualMerge}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  <Merge className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Gabungkan Sekarang</span>
                </button>
              </div>
            </div>
          )}

          <div className="text-[11px] text-slate-500">
            Tips: Centang 2 atau lebih mata pelajaran di bawah jika ingin menggabungkan secara manual.
          </div>

          <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
            {subjects.map((subj) => {
              const gradeCount = gradeCountsBySubject[subj.id] ?? 0;
              const isSelected = selectedIds.includes(subj.id);

              return (
                <div
                  key={subj.id}
                  className={`flex items-center justify-between gap-3 px-4 py-2.5 text-sm ${
                    isSelected ? 'bg-blue-50/50' : ''
                  }`}
                >
                  {editingId === subj.id ? (
                    <div className="flex flex-1 items-center gap-2">
                      <input
                        type="text"
                        value={editCode}
                        onChange={(e) => setEditCode(e.target.value)}
                        aria-label={`Edit kode ${subj.name}`}
                        className="w-24 px-2 py-1 text-xs font-mono uppercase border border-slate-300 rounded"
                      />
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        aria-label={`Edit nama ${subj.name}`}
                        className="flex-1 px-2 py-1 text-sm border border-slate-300 rounded"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(subj.id)}
                        disabled={busy}
                        className="px-3 py-1 text-xs font-semibold text-white bg-emerald-700 rounded hover:bg-emerald-600 cursor-pointer"
                      >
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectSubject(subj.id)}
                          aria-label={`Pilih ${subj.name} untuk digabungkan`}
                          className="rounded border-slate-300 shrink-0 cursor-pointer"
                        />
                        <span className="font-mono text-xs font-semibold text-slate-600 w-16 shrink-0 truncate" title={subj.code}>
                          {subj.code}
                        </span>
                        <span className="font-medium text-slate-900 truncate">{subj.name}</span>
                        {gradeCount > 0 && (
                          <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
                            {gradeCount} nilai
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(subj)}
                          aria-label={`Edit mata pelajaran ${subj.name}`}
                          className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(subj)}
                          disabled={busy || subjects.length <= 1}
                          aria-label={`Hapus mata pelajaran ${subj.name}`}
                          className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-30 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end px-6 py-4 border-t border-slate-200 bg-slate-50 rounded-b-xl shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
