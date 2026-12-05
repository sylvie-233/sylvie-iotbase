import { useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

export function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
    setVisible(false);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致');
      return;
    }
    if (newPassword.length < 8) {
      setError('新密码至少 8 位');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/auth/password', {
        method: 'PUT',
        body: { oldPassword, newPassword },
      });
      toast('密码已更新');
      reset();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '修改失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="修改登录密码"
      description="更新后当前会话仍然有效，下次登录使用新密码。"
      onClose={() => {
        reset();
        onClose();
      }}
      footer={
        <>
          <button
            className="btn btn-ghost"
            onClick={() => {
              reset();
              onClose();
            }}
            disabled={submitting}
          >
            取消
          </button>
          <button
            className="btn btn-primary"
            type="submit"
            form="change-password-form"
            disabled={submitting}
          >
            {submitting ? '提交中…' : '保存新密码'}
          </button>
        </>
      }
    >
      <form id="change-password-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div>
          <label className="label" htmlFor="old-password">
            原密码
          </label>
          <input
            id="old-password"
            className="input"
            type={visible ? 'text' : 'password'}
            value={oldPassword}
            onChange={(event) => setOldPassword(event.target.value)}
            required
          />
        </div>
        <div>
          <label className="label" htmlFor="new-password">
            新密码
          </label>
          <div className="relative">
            <input
              id="new-password"
              className="input pr-9"
              type={visible ? 'text' : 'password'}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="至少 8 位"
              required
            />
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xs p-1 text-slate-400 hover:text-slate-600"
              onClick={() => setVisible((value) => !value)}
              aria-label={visible ? '隐藏密码' : '显示密码'}
            >
              {visible ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="confirm-password">
            确认新密码
          </label>
          <input
            id="confirm-password"
            className="input"
            type={visible ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
        </div>
        {error && (
          <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}
