import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CohortResponse, RankedStudent } from '../types/snbp';
import { formatScore } from './ranking';
import {
  computeEligiblePerClass,
  findIncompletePriorSemesterStudents,
  formatSemesterList,
} from './recap';

export type ReportScope = 'ALL' | 'ELIGIBLE_ONLY';

const STATUS_TEXT: Record<string, string> = {
  ELIGIBLE: 'Eligible',
  ELIGIBLE_PENGGANTI: 'Eligible (Pengganti)',
  CADANGAN: 'Cadangan',
  MENGUNDURKAN_DIRI: 'Mengundurkan Diri',
};

export function filterReportStudents(
  rankedStudents: RankedStudent[],
  scope: ReportScope,
): RankedStudent[] {
  if (scope === 'ELIGIBLE_ONLY') {
    return rankedStudents.filter(
      (s) => s.status === 'ELIGIBLE' || s.status === 'ELIGIBLE_PENGGANTI',
    );
  }
  return rankedStudents;
}

export function formatIndonesianDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function buildRankingPdfDoc(
  cohort: CohortResponse,
  scope: ReportScope = 'ALL',
): jsPDF {
  const { settings, summary, rankedStudents } = cohort;
  const rows = filterReportStudents(rankedStudents, scope);
  const todayFormatted = formatIndonesianDate();

  const accreditationText =
    settings.accreditation === 'MANUAL'
      ? settings.manualMode === 'COUNT'
        ? `Manual (${settings.manualCount} siswa)`
        : `Manual (${settings.manualPercentage}%)`
      : `Akreditasi ${settings.accreditation} (${summary.quotaPercentage}%)`;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;

  // Kop Laporan
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    scope === 'ELIGIBLE_ONLY'
      ? 'DAFTAR PENETAPAN SISWA ELIGIBLE SELEKSI NASIONAL BERDASARKAN PRESTASI (SNBP)'
      : 'DAFTAR PEMERINGKATAN SISWA ELIGIBLE SELEKSI NASIONAL BERDASARKAN PRESTASI (SNBP)',
    pageWidth / 2,
    14,
    { align: 'center' },
  );

  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.schoolName || 'Sekolah Menengah Atas', pageWidth / 2, 20.5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `NPSN: ${settings.npsn || '-'}  ·  Kurikulum Merdeka  ·  Tahun Ajaran ${settings.academicYear}`,
    pageWidth / 2,
    25.5,
    { align: 'center' },
  );

  // Double horizontal rule under kop
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.7);
  doc.line(marginX, 28.5, pageWidth - marginX, 28.5);
  doc.setLineWidth(0.2);
  doc.line(marginX, 29.4, pageWidth - marginX, 29.4);

  // Summary box (4 columns)
  const boxTop = 32;
  const boxHeight = 13;
  const boxWidth = pageWidth - marginX * 2;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, boxTop, boxWidth, boxHeight, 1.5, 1.5, 'FD');

  const summaryItems = [
    { label: 'Dasar Kuota Sekolah', value: accreditationText },
    { label: 'Total Siswa Angkatan', value: `${summary.totalStudents} siswa` },
    { label: 'Kuota Eligible (Pembulatan Atas)', value: `${summary.quotaCount} siswa` },
    {
      label: scope === 'ELIGIBLE_ONLY' ? 'Siswa Tercantum' : 'Eligible Aktif / Mengundurkan Diri',
      value:
        scope === 'ELIGIBLE_ONLY'
          ? `${rows.length} siswa eligible`
          : `${summary.activeEligibleCount} aktif / ${summary.withdrawnCount} mundur`,
    },
  ];

  const colW = boxWidth / 4;
  summaryItems.forEach((item, idx) => {
    const x = marginX + idx * colW + 3;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(item.label, x, boxTop + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(item.value, x, boxTop + 10);
  });

  // Ranked table via autoTable
  const tableBody = rows.map((s) => [
    s.activeRank !== null ? String(s.activeRank) : `(${s.academicRank})`,
    s.nisn,
    s.name,
    s.className,
    formatScore(s.semesterAverages[1], 2),
    formatScore(s.semesterAverages[2], 2),
    formatScore(s.semesterAverages[3], 2),
    formatScore(s.semesterAverages[4], 2),
    formatScore(s.semesterAverages[5], 2),
    formatScore(s.totalScore, 1),
    formatScore(s.finalAverage, 3),
    STATUS_TEXT[s.status] ?? s.status,
  ]);

  autoTable(doc, {
    startY: boxTop + boxHeight + 4,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head: [
      [
        'Rank',
        'NISN',
        'Nama Siswa',
        'Kelas',
        'Sem 1',
        'Sem 2',
        'Sem 3',
        'Sem 4',
        'Sem 5',
        'Total',
        'Rata-rata',
        'Status Penetapan',
      ],
    ],
    body: tableBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      cellPadding: { top: 2, right: 2.2, bottom: 2, left: 2.2 },
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [30, 58, 138], // blue-900
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
      halign: 'center',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 13, fontStyle: 'bold' },
      1: { halign: 'center', cellWidth: 24 },
      2: { halign: 'left', cellWidth: 'auto' },
      3: { halign: 'center', cellWidth: 16 },
      4: { halign: 'right', cellWidth: 15 },
      5: { halign: 'right', cellWidth: 15 },
      6: { halign: 'right', cellWidth: 15 },
      7: { halign: 'right', cellWidth: 15 },
      8: { halign: 'right', cellWidth: 15 },
      9: { halign: 'right', cellWidth: 18, fontStyle: 'bold' },
      10: { halign: 'right', cellWidth: 18, fontStyle: 'bold' },
      11: { halign: 'left', cellWidth: 32 },
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const student = rows[data.row.index];
        if (!student) return;
        if (student.status === 'MENGUNDURKAN_DIRI') {
          data.cell.styles.textColor = [148, 163, 184];
        } else if (data.column.index === 11) {
          if (student.status === 'ELIGIBLE') {
            data.cell.styles.textColor = [4, 120, 87];
            data.cell.styles.fontStyle = 'bold';
          } else if (student.status === 'ELIGIBLE_PENGGANTI') {
            data.cell.styles.textColor = [30, 64, 175];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      }
    },
  });

  const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY: number } };
  const classRecap = computeEligiblePerClass(rankedStudents);
  const incompletePrior = findIncompletePriorSemesterStudents(rankedStudents);

  // Section: Rekap Jumlah Siswa Eligible per Kelas
  let recapY = (docWithTable.lastAutoTable?.finalY ?? 60) + 8;
  if (recapY + 26 > pageHeight - 16) {
    doc.addPage();
    recapY = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Rekap Jumlah Siswa Eligible per Kelas', marginX, recapY);

  const classRecapBody = classRecap.map((r) => [
    r.className,
    String(r.totalStudents),
    String(r.eligiblePrimaryCount),
    String(r.eligiblePromotedCount),
    String(r.eligibleCount),
    `${formatScore(r.eligiblePercentage, 1)}%`,
    String(r.reserveCount),
    String(r.withdrawnCount),
  ]);
  classRecapBody.push([
    'Total Angkatan',
    String(summary.totalStudents),
    String(summary.activeEligibleCount - summary.promotedCount),
    String(summary.promotedCount),
    String(summary.activeEligibleCount),
    summary.totalStudents > 0
      ? `${formatScore((summary.activeEligibleCount / summary.totalStudents) * 100, 1)}%`
      : '0,0%',
    String(summary.reserveCount),
    String(summary.withdrawnCount),
  ]);

  autoTable(doc, {
    startY: recapY + 3,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head: [
      [
        'Kelas',
        'Total Siswa',
        'Eligible Utama',
        'Pengganti',
        'Total Eligible',
        'Persentase',
        'Cadangan',
        'Mengundurkan Diri',
      ],
    ],
    body: classRecapBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      cellPadding: { top: 1.8, right: 2.5, bottom: 1.8, left: 2.5 },
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [51, 65, 85],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'left', fontStyle: 'bold' },
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === classRecapBody.length - 1) {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // Section: Siswa Sem 5 Ada, Sem 1–4 Belum Lengkap
  let incompleteY = (docWithTable.lastAutoTable?.finalY ?? recapY + 20) + 8;
  if (incompleteY + 22 > pageHeight - 16) {
    doc.addPage();
    incompleteY = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Siswa dengan Rata-rata Semester 5 Ada, Semester 1–4 Belum Lengkap (${incompletePrior.length} Siswa)`,
    marginX,
    incompleteY,
  );

  if (incompletePrior.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(
      'Tidak ada — seluruh siswa yang memiliki nilai rata-rata Semester 5 sudah memiliki nilai rata-rata Semester 1 hingga Semester 4 lengkap.',
      marginX,
      incompleteY + 5.5,
    );
    incompleteY += 12;
  } else {
    autoTable(doc, {
      startY: incompleteY + 3,
      margin: { left: marginX, right: marginX, bottom: 16 },
      head: [
        [
          'Rank',
          'NISN',
          'Nama Siswa',
          'Kelas',
          'Rerata Sem 5',
          'Semester Belum Lengkap',
          'Status Penetapan',
        ],
      ],
      body: incompletePrior.map(({ student, missingSemesters }) => [
        student.activeRank !== null ? String(student.activeRank) : `(${student.academicRank})`,
        student.nisn,
        student.name,
        student.className,
        formatScore(student.semesterAverages[5], 2),
        formatSemesterList(missingSemesters),
        STATUS_TEXT[student.status] ?? student.status,
      ]),
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.8,
        cellPadding: { top: 1.8, right: 2.2, bottom: 1.8, left: 2.2 },
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [180, 83, 9], // amber-700
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 14 },
        1: { halign: 'center', cellWidth: 26 },
        2: { halign: 'left', cellWidth: 'auto' },
        3: { halign: 'center', cellWidth: 18 },
        4: { halign: 'right', cellWidth: 24, fontStyle: 'bold' },
        5: { halign: 'left', cellWidth: 44, fontStyle: 'bold' },
        6: { halign: 'left', cellWidth: 34 },
      },
    });
    incompleteY = (docWithTable.lastAutoTable?.finalY ?? incompleteY + 20) + 10;
  }

  // Signature block on final page (add new page if not enough vertical room)
  let cursorY = incompleteY;
  const signatureHeight = 36;
  if (cursorY + signatureHeight > pageHeight - 14) {
    doc.addPage();
    cursorY = 20;
  }

  const sigX = pageWidth - marginX - 78;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Ditetapkan pada tanggal ${todayFormatted}`, sigX, cursorY);
  doc.setFont('helvetica', 'bold');
  doc.text(`Kepala ${settings.schoolName || 'Sekolah'},`, sigX, cursorY + 4.8);

  const nameY = cursorY + 25;
  const principalName = settings.principalName || '_________________________';
  doc.text(principalName, sigX, nameY);
  const nameWidth = doc.getTextWidth(principalName);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.3);
  doc.line(sigX, nameY + 0.8, sigX + nameWidth, nameY + 0.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`NIP. ${settings.principalNip || '-'}`, sigX, nameY + 5);

  // Page numbers & footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `SiEligible SNBP · ${settings.schoolName} · TA ${settings.academicYear}`,
      marginX,
      pageHeight - 7,
    );
    doc.text(
      `Halaman ${p} dari ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 7,
      { align: 'right' },
    );
  }

  return doc;
}

export function downloadRankingPdf(
  cohort: CohortResponse,
  scope: ReportScope = 'ALL',
): string {
  const doc = buildRankingPdfDoc(cohort, scope);
  const safeYear = (cohort.settings.academicYear || '2025-2026').replace(
    /[^a-zA-Z0-9]/g,
    '-',
  );
  const suffix = scope === 'ELIGIBLE_ONLY' ? '_Eligible' : '_Semua';
  const filename = `Peringkat_SNBP${suffix}_${safeYear}.pdf`;
  doc.save(filename);
  return filename;
}
