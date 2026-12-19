import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Semester } from '../types/snbp';
import {
  buildStudentLedgerSummary,
  PortalMeta,
  PortalStudentEntry,
} from './portal';
import { formatIndonesianDate } from './pdfReport';
import { formatScore } from './ranking';

/**
 * Generates a personal A4 Portrait PDF ledger report for a single student.
 * Strictly omits academic rank, active rank, and eligibility status.
 */
export function buildStudentLedgerPdfDoc(
  meta: PortalMeta,
  entry: PortalStudentEntry,
): jsPDF {
  const summary = buildStudentLedgerSummary(entry.grades, meta.subjects);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;

  // Kop Sekolah
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text('LEMBAR VERIFIKASI NILAI LEGER RAPOR (SEMESTER 1–5)', pageWidth / 2, 16, {
    align: 'center',
  });

  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(meta.schoolName || 'Sekolah Menengah Atas', pageWidth / 2, 23, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `NPSN: ${meta.npsn || '-'}  ·  Kurikulum Merdeka  ·  Tahun Ajaran ${meta.academicYear}`,
    pageWidth / 2,
    28,
    { align: 'center' },
  );

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.7);
  doc.line(marginX, 31, pageWidth - marginX, 31);
  doc.setLineWidth(0.2);
  doc.line(marginX, 32, pageWidth - marginX, 32);

  // Student identity box
  const boxTop = 36;
  const boxHeight = 20;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, boxTop, pageWidth - marginX * 2, boxHeight, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Nama Lengkap', marginX + 4, boxTop + 6.5);
  doc.text('Kelas', marginX + 4, boxTop + 13.5);
  doc.text('NISN', pageWidth / 2 + 10, boxTop + 6.5);
  doc.text('NIS', pageWidth / 2 + 10, boxTop + 13.5);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`: ${entry.name}`, marginX + 30, boxTop + 6.5);
  doc.text(`: ${entry.className}`, marginX + 30, boxTop + 13.5);
  doc.text(`: ${entry.nisn}`, pageWidth / 2 + 24, boxTop + 6.5);
  doc.text(`: ${entry.nis}`, pageWidth / 2 + 24, boxTop + 13.5);

  // Per-subject table
  const body = summary.rows.map((row, idx) => [
    String(idx + 1),
    row.name,
    row.scores[1] !== null ? formatScore(row.scores[1], 1) : '-',
    row.scores[2] !== null ? formatScore(row.scores[2], 1) : '-',
    row.scores[3] !== null ? formatScore(row.scores[3], 1) : '-',
    row.scores[4] !== null ? formatScore(row.scores[4], 1) : '-',
    row.scores[5] !== null ? formatScore(row.scores[5], 1) : '-',
    row.average !== null ? formatScore(row.average, 2) : '-',
  ]);

  body.push([
    '',
    'Rata-rata Semester',
    summary.semesterAverages[1] !== null ? formatScore(summary.semesterAverages[1], 2) : '-',
    summary.semesterAverages[2] !== null ? formatScore(summary.semesterAverages[2], 2) : '-',
    summary.semesterAverages[3] !== null ? formatScore(summary.semesterAverages[3], 2) : '-',
    summary.semesterAverages[4] !== null ? formatScore(summary.semesterAverages[4], 2) : '-',
    summary.semesterAverages[5] !== null ? formatScore(summary.semesterAverages[5], 2) : '-',
    formatScore(summary.finalAverage, 3),
  ]);

  autoTable(doc, {
    startY: boxTop + boxHeight + 5,
    margin: { left: marginX, right: marginX, bottom: 18 },
    head: [['No', 'Mata Pelajaran', 'Sem 1', 'Sem 2', 'Sem 3', 'Sem 4', 'Sem 5', 'Rerata']],
    body,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: { top: 2.2, right: 2.4, bottom: 2.2, left: 2.4 },
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [30, 58, 138],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'left', cellWidth: 'auto' },
      2: { halign: 'right', cellWidth: 15 },
      3: { halign: 'right', cellWidth: 15 },
      4: { halign: 'right', cellWidth: 15 },
      5: { halign: 'right', cellWidth: 15 },
      6: { halign: 'right', cellWidth: 15 },
      7: { halign: 'right', cellWidth: 18, fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === body.length - 1) {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY: number } };
  let cursorY = (docWithTable.lastAutoTable?.finalY ?? 120) + 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(`Total Nilai Keseluruhan: ${formatScore(summary.totalScore, 1)}`, marginX, cursorY);
  doc.text(
    `Rata-rata Keseluruhan: ${formatScore(summary.finalAverage, 3)}`,
    pageWidth - marginX,
    cursorY,
    { align: 'right' },
  );

  if (summary.missingPriorSemesters.length > 0) {
    cursorY += 7;
    const missingText = summary.missingPriorSemesters
      .map((s: Semester) => `Sem ${s}`)
      .join(', ');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(180, 83, 9);
    doc.text(
      `Catatan: Nilai ${missingText} belum tercatat. Segera konfirmasi ke Wali Kelas/Operator jika terdapat kekurangan rapor.`,
      marginX,
      cursorY,
      { maxWidth: pageWidth - marginX * 2 },
    );
  }

  // Disclaimer note
  cursorY += 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Dokumen ini hanya berisi verifikasi nilai rapor pribadi siswa (peringkat dan status eligible SNBP tidak ditampilkan pada portal siswa).',
    marginX,
    cursorY,
    { maxWidth: pageWidth - marginX * 2 },
  );

  doc.text(
    `Diunduh melalui Portal Siswa SiEligible SNBP · ${formatIndonesianDate()}`,
    marginX,
    pageHeight - 9,
  );
  doc.text(meta.schoolName, pageWidth - marginX, pageHeight - 9, { align: 'right' });

  return doc;
}

export function downloadStudentLedgerPdf(
  meta: PortalMeta,
  entry: PortalStudentEntry,
): string {
  const doc = buildStudentLedgerPdfDoc(meta, entry);
  const safeNisn = entry.nisn.replace(/[^a-zA-Z0-9]/g, '');
  const filename = `Leger_Rapor_${safeNisn}.pdf`;
  doc.save(filename);
  return filename;
}
