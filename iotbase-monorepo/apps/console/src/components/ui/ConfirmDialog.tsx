import type { ReactNode } from 'react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmText?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmText = '确认',
  danger = false,
  loading = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      width="max-w-[400px]"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={loading} data-autofocus>
            取消
          </button>
          <button
            className={`btn ${danger ? 'bg-coral-600 text-white hover:bg-coral-500' : 'btn-primary'}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? '处理中…' : confirmText}
          </button>
        </>
      }
    >
      <div className="text-[13px] leading-relaxed text-slate-600">
        {description ?? '确认执行该操作吗？'}
      </div>
    </Modal>
  );
}
