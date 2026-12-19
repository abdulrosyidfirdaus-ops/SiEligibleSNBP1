import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import type { FirestoreErrorInfo } from '../services/firestoreError';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuota: boolean;
}

function parseFriendlyErrorMessage(raw: string): {
  message: string;
  isQuota: boolean;
} {
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      const inner = parsed.error;
      if (
        inner.includes('Quota exceeded') ||
        inner.includes('resource-exhausted') ||
        inner.includes('Free daily')
      ) {
        return {
          message:
            'Kuota harian gratis database Cloud Firestore telah tercapai. Kuota akan otomatis direset keesokan hari (tengah malam waktu Pasifik).',
          isQuota: true,
        };
      }
      if (inner.includes('Missing or insufficient permissions')) {
        return {
          message:
            'Akses ke database Cloud Firestore ditolak. Pastikan Anda masuk dengan akun Google yang terverifikasi.',
          isQuota: false,
        };
      }
      return { message: inner, isQuota: false };
    }
  } catch {
    // not JSON
  }

  return {
    message: raw || 'Terjadi kesalahan yang tidak terduga pada aplikasi.',
    isQuota: false,
  };
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '', isQuota: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const parsed = parseFriendlyErrorMessage(error.message);
    return {
      hasError: true,
      message: parsed.message,
      isQuota: parsed.isQuota,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="bg-white border border-rose-200 rounded-xl max-w-lg w-full p-8 text-center">
            <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="font-display text-lg font-bold text-slate-900">
              {this.state.isQuota
                ? 'Kuota Harian Database Tercapai'
                : 'Terjadi Gangguan Aplikasi'}
            </h1>
            <p className="text-sm text-slate-600 mt-2 mb-6 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Muat Ulang Aplikasi</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
