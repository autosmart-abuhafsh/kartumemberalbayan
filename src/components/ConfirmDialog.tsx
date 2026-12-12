import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Konfirmasi',
  danger = false,
  loading = false,
  onCancel,
  onConfirm,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#12452F]/40 backdrop-blur-[2px] p-4"
    >
      <div className="bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-2xl max-w-md w-full p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                danger
                  ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                  : 'bg-[#E5F2E9] dark:bg-emerald-950/60 text-[#176B45] dark:text-emerald-300'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 id="confirm-dialog-title" className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0]">
                {title}
              </h3>
              <p className="text-sm text-[#718078] dark:text-[#93B0A1] mt-1 leading-relaxed">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup dialog"
            className="text-[#718078] dark:text-[#93B0A1] hover:text-[#26352D] dark:hover:text-white p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-[#26352D] dark:text-[#ECF5F0] bg-[#FAF9F2] dark:bg-[#13291F] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg hover:bg-[#E5F2E9]/50 dark:hover:bg-emerald-900/40 whitespace-nowrap"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`px-4 py-2 text-sm font-semibold text-white rounded-lg whitespace-nowrap ${
              danger ? 'bg-red-600 hover:bg-red-700' : 'bg-[#12452F] dark:bg-emerald-600 hover:bg-[#176B45] dark:hover:bg-emerald-500'
            } disabled:opacity-50`}
          >
            {loading ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
