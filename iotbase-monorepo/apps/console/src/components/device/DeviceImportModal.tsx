import { useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import type {
  DeviceCredential,
  DeviceGroupItem,
  DeviceImportResult,
  DeviceImportRow,
  ProductDetail,
} from '@iotbase/types';
import { apiRequest, ApiError } from '@/lib/api';
import { downloadTextFile, parseCsv, toCsvText } from '@/lib/csv';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';

const TEMPLATE_HEADER = ['productKey', 'deviceName', 'tags', 'groupName'];

export function DeviceImportModal({
  open,
  products,
  groups,
  onClose,
  onCreated,
  onImported,
}: {
  open: boolean;
  products: ProductDetail[];
  groups: DeviceGroupItem[];
  onClose: () => void;
  onCreated: (credentials: DeviceCredential[]) => void;
  onImported: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<DeviceImportRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [rowIssues, setRowIssues] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DeviceImportResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setFileName('');
    setRows([]);
    setParseError(null);
    setRowIssues([]);
    setError(null);
    setResult(null);
    if (fileRef.current) fileRef.current.value = '';
  }, [open]);

  async function handleFile(file: File | undefined): Promise<void> {
    if (!file) return;
    setParseError(null);
    setRowIssues([]);
    setError(null);
    setResult(null);
    setFileName(file.name);
    try {
      const parsed = parseCsv(await file.text());
      if (parsed.length === 0) throw new Error('CSV 文件为空');
      const first = parsed[0] ?? [];
      const hasHeader = first.some((cell) => /productkey/i.test(cell.trim()));
      const dataRows = hasHeader ? parsed.slice(1) : parsed;
      if (dataRows.length === 0) throw new Error('CSV 中没有数据行');
      if (dataRows.length > 200) throw new Error('单次最多导入 200 台设备');

      const mapped: DeviceImportRow[] = [];
      const issues: string[] = [];
      for (const [rowIndex, columns] of dataRows.entries()) {
        const lineNo = rowIndex + (hasHeader ? 2 : 1);
        const productKey = (columns[0] ?? '').trim().toUpperCase();
        const deviceName = (columns[1] ?? '').trim();
        const tags = (columns[2] ?? '')
          .split(/[|;]/)
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 20);
        const groupName = (columns[3] ?? '').trim();
        if (!productKey && !deviceName) continue;
        // 与服务端 zod 保持一致，避免一行非法导致整包 400
        if (!productKey) issues.push(`第 ${lineNo} 行：ProductKey 不能为空`);
        else if (productKey.length > 32) issues.push(`第 ${lineNo} 行：ProductKey 超过 32 字符`);
        if (!deviceName) issues.push(`第 ${lineNo} 行：设备名称不能为空`);
        else if (deviceName.length > 64) issues.push(`第 ${lineNo} 行：设备名称超过 64 字符`);
        if (tags.some((tag) => tag.length > 32)) {
          issues.push(`第 ${lineNo} 行：单个标签不能超过 32 字符`);
        }
        if (groupName.length > 64) issues.push(`第 ${lineNo} 行：分组名称超过 64 字符`);
        if (
          !productKey ||
          !deviceName ||
          productKey.length > 32 ||
          deviceName.length > 64 ||
          tags.some((tag) => tag.length > 32) ||
          groupName.length > 64
        ) {
          continue;
        }
        mapped.push({
          productKey,
          deviceName,
          tags,
          groupName: groupName || null,
        });
      }
      setRowIssues(issues);
      if (mapped.length === 0) throw new Error('没有可导入的有效行');
      setRows(mapped);
    } catch (err) {
      setRows([]);
      setParseError(err instanceof Error ? err.message : 'CSV 解析失败');
    }
  }

  function downloadTemplate(): void {
    const sampleProduct = products[0]?.productKey ?? 'PRODUCTKEY';
    const sampleGroup = groups[0]?.name ?? '';
    downloadTextFile(
      toCsvText([
        TEMPLATE_HEADER,
        [sampleProduct, '一号楼-温湿度-01', '车间A|重点设备', sampleGroup],
        [sampleProduct, '一号楼-温湿度-02', '车间A', sampleGroup],
      ]),
      'device-import-template.csv',
    );
  }

  function downloadCredentials(credentials: DeviceCredential[]): void {
    downloadTextFile(
      toCsvText([
        ['DeviceId', '设备名称', 'ProductKey', 'DeviceSecret'],
        ...credentials.map((item) => [
          item.device.deviceId,
          item.device.deviceName,
          item.device.productKey,
          item.secret,
        ]),
      ]),
      `device-credentials-${Date.now()}.csv`,
    );
  }

  async function handleSubmit(): Promise<void> {
    if (rows.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const imported = await apiRequest<DeviceImportResult>('/devices/import', {
        method: 'POST',
        body: { rows },
      });
      setResult(imported);
      onImported();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '导入失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="批量导入设备"
      description="CSV 列顺序：ProductKey、设备名称、标签（| 分隔）、分组名称；单次最多 200 台。成功导入后会一次性返回设备密钥。"
      onClose={onClose}
      width="max-w-[760px]"
      footer={
        result ? (
          <>
            {result.created > 0 && (
              <button className="btn btn-ghost" onClick={() => downloadCredentials(result.devices)}>
                <Download size={14} />
                下载凭证 CSV
              </button>
            )}
            <button
              className="btn btn-primary"
              onClick={() => {
                if (result.created > 0) onCreated(result.devices);
                onClose();
              }}
            >
              完成
            </button>
          </>
        ) : (
          <>
            <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
              取消
            </button>
            <button
              className="btn btn-primary"
              onClick={() => void handleSubmit()}
              disabled={submitting || rows.length === 0}
            >
              <Upload size={14} />
              {submitting ? '导入中…' : `导入 ${rows.length} 台设备`}
            </button>
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 rounded-xs border border-mist-200 bg-mist-50/60 px-3 py-2.5 text-[12px]">
            <Badge tone="teal">成功 {result.created} 台</Badge>
            {result.failures.length > 0 ? (
              <Badge tone="coral">失败 {result.failures.length} 行</Badge>
            ) : (
              <span className="text-teal-700">全部导入成功</span>
            )}
            {result.created > 0 && (
              <span className="text-slate-500">
                设备密钥仅在本次弹窗与下载的 CSV 中可见，请立即保存。
              </span>
            )}
          </div>
          {result.failures.length > 0 && (
            <div className="max-h-[220px] overflow-auto rounded-xs border border-coral-100">
              <table className="w-full text-[12px]">
                <thead className="bg-coral-100/30 text-left text-coral-600">
                  <tr>
                    <th className="px-3 py-2 font-medium">数据行</th>
                    <th className="px-3 py-2 font-medium">设备名称</th>
                    <th className="px-3 py-2 font-medium">失败原因</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-coral-100/50">
                  {result.failures.map((failure) => (
                    <tr key={`${failure.row}-${failure.deviceName}`}>
                      <td className="px-3 py-2 text-slate-500">{failure.row}</td>
                      <td className="px-3 py-2 text-ink-900">{failure.deviceName || '—'}</td>
                      <td className="px-3 py-2 text-coral-600">{failure.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="btn btn-ghost h-8 cursor-pointer">
              <FileSpreadsheet size={14} />
              选择 CSV 文件
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(event) => void handleFile(event.target.files?.[0])}
              />
            </label>
            <button className="btn btn-ghost h-8" onClick={downloadTemplate}>
              <Download size={13} />
              下载模板
            </button>
            {fileName && (
              <span className="text-[12px] text-slate-500">
                {fileName} · {rows.length} 行
              </span>
            )}
          </div>

          {parseError && (
            <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
              {parseError}
            </div>
          )}

          {rowIssues.length > 0 && (
            <div className="rounded-xs border border-amber-100 bg-amber-100/40 px-3 py-2 text-[12px] text-amber-700">
              <p className="font-medium">
                已跳过 {rowIssues.length} 个无效单元格/行，请修正后重新上传：
              </p>
              <ul className="mt-1 max-h-[96px] list-inside list-disc overflow-y-auto text-[11px]">
                {rowIssues.slice(0, 10).map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
              {rowIssues.length > 10 && <p className="mt-1">还有 {rowIssues.length - 10} 条…</p>}
            </div>
          )}

          {rows.length > 0 && (
            <div className="max-h-[260px] overflow-auto rounded-xs border border-mist-200">
              <table className="hairline-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>ProductKey</th>
                    <th>设备名称</th>
                    <th>标签</th>
                    <th>分组</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 20).map((row, index) => (
                    <tr key={`${row.productKey}-${row.deviceName}-${index}`}>
                      <td className="text-slate-400">{index + 1}</td>
                      <td className="font-mono">{row.productKey || '—'}</td>
                      <td>{row.deviceName || '—'}</td>
                      <td>{(row.tags ?? []).join(' | ') || '—'}</td>
                      <td>{row.groupName ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 20 && (
                <div className="px-3 py-2 text-[11px] text-slate-400">
                  仅展示前 20 行，共 {rows.length} 行
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
              {error}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
