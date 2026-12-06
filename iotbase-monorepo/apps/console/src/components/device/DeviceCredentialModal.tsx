import { useEffect, useState } from 'react';
import { Copy, KeyRound } from 'lucide-react';
import type { DeviceCredential } from '@iotbase/types';
import { useBranding } from '@/hooks/useBranding';
import { toCsvText } from '@/lib/csv';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制到剪贴板', 'info');
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
    toast('已复制到剪贴板', 'info');
  }
}

function CredentialRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-mist-100 py-2 last:border-b-0">
      <span className="w-24 shrink-0 text-[12px] text-slate-400">{label}</span>
      <span className="flex-1 break-all font-mono text-[12px] text-ink-900">{value}</span>
      <button
        className="shrink-0 rounded-xs p-1 text-slate-400 hover:bg-mist-50 hover:text-teal-700"
        onClick={() => void copyText(value)}
        aria-label={`复制${label}`}
      >
        <Copy size={13} />
      </button>
    </div>
  );
}

export function DeviceCredentialModal({
  open,
  credentials,
  onClose,
}: {
  open: boolean;
  credentials: DeviceCredential[];
  onClose: () => void;
}) {
  const branding = useBranding();
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (open) setSaved(false);
  }, [open]);

  const single = credentials.length === 1 ? credentials[0] : null;
  // 设备名可能包含逗号 / 引号，统一走 CSV 转义
  const csv = toCsvText([
    ['设备名称', 'DeviceId', 'DeviceSecret'],
    ...credentials.map((item) => [item.device.deviceName, item.device.deviceId, item.secret]),
  ]);

  function requestClose(): void {
    if (!saved && credentials.length > 0) {
      const confirmed = window.confirm('密钥关闭后无法再次查看，确认已经保存或复制？');
      if (!confirmed) return;
    }
    onClose();
  }

  return (
    <Modal
      open={open}
      title={
        single
          ? `设备凭证 · ${single.device.deviceName}`
          : `批量凭证（${credentials.length} 台设备）`
      }
      description="密钥仅在本次展示明文，关闭后无法再次查看，请立即保存到安全位置。"
      width="max-w-[560px]"
      onClose={requestClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={() => void copyText(csv)}>
            <Copy size={13} />
            复制全部（CSV）
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              setSaved(true);
              onClose();
            }}
          >
            我已保存
          </button>
        </>
      }
    >
      <div className="mb-3 flex items-start gap-2 rounded-xs border border-amber-100 bg-amber-100/40 px-3 py-2 text-[12px] text-amber-600">
        <KeyRound size={14} className="mt-0.5 shrink-0" />
        <span>
          设备连接使用 <span className="font-mono">clientId = deviceId</span>、
          <span className="font-mono">username = productKey</span>、
          <span className="font-mono">password = secret</span>，请妥善保管密钥。
        </span>
      </div>

      <div className="max-h-[360px] space-y-3 overflow-y-auto">
        {credentials.map((item) => (
          <div key={item.device.id} className="rounded-xs border border-mist-200 px-3 py-2">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[12px] font-medium text-ink-900">{item.device.deviceName}</span>
              <span className="font-mono text-[11px] text-slate-400">{item.device.productKey}</span>
            </div>
            <CredentialRow label="DeviceId" value={item.device.deviceId} />
            <CredentialRow label="DeviceSecret" value={item.secret} />
          </div>
        ))}
      </div>

      {single && (
        <div className="mt-3">
          <div className="mb-1 text-[11px] text-slate-400">MQTT 连接参数</div>
          <pre className="overflow-x-auto rounded-xs bg-ink-950 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-white/80">
            {`broker:   ${branding.broker}
clientId: ${single.device.deviceId}
username: ${single.device.productKey}
password: ${single.secret}`}
          </pre>
        </div>
      )}
    </Modal>
  );
}
