import { ArrowUpRight, CheckCircle2, Clock, UserX } from 'lucide-react';
import type { EligibleStatus } from '../types/snbp';

interface StatusTagProps {
  status: EligibleStatus;
}

const CONFIG: Record<
  EligibleStatus,
  {
    label: string;
    className: string;
    Icon: typeof CheckCircle2;
  }
> = {
  ELIGIBLE: {
    label: 'Eligible',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: CheckCircle2,
  },
  ELIGIBLE_PENGGANTI: {
    label: 'Eligible (Pengganti)',
    className: 'bg-blue-50 text-blue-800 border-blue-200',
    Icon: ArrowUpRight,
  },
  CADANGAN: {
    label: 'Cadangan',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: Clock,
  },
  MENGUNDURKAN_DIRI: {
    label: 'Mengundurkan Diri',
    className: 'bg-rose-50 text-rose-800 border-rose-200',
    Icon: UserX,
  },
};

export function StatusTag({ status }: StatusTagProps) {
  const { label, className, Icon } = CONFIG[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 ${className}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
