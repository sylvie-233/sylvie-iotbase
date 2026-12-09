import { useEffect, useRef, useState } from 'react';
import { Download, FileUp, Upload } from 'lucide-react';
import type { TelemetryImportResult } from '@iotbase/types';
import { apiUpload, ApiError } from '@/lib/api';
import { downloadTextFile, parseCsv, toCsvText } from '@/lib/csv';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';
import { clsx } from 'clsx';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 20_000;

function fileSizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function TelemetryImportModal({
  open,
  defaultDeviceId,
  defaultIdentifier,
  onClose,
  onImported,
}: {
  open: boolean;
  defaultDeviceId?: string;
  defaultIdentifier?: string;
  onClose: () => void;
  onImported: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string[][]>([]);
  const [hasHeader, setHasHeader] = useState(true);
  const [parseError, setParseError] = useState<string | null>(null);
  const [result, setResult] = useState<TelemetryImportResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setPreview([]);
    setHasHeader(true);
    setParseError(null);
    setResult(null);
    setSubmitting(false);
    setDragging(false);
    if (fileRef.current) fileRef.current.value = '';
  }, [open]);

  async function handleFile(next: File | undefined): Promise<void> {
    if (!next) return;
    setParseError(null);
    setResult(null);
    setPreview([]);
    setHasHeader(true);
    if (!/\.csv$/i.test(next.name) && next.type !== 'text/csv') {
      setParseError('请选择 .csv 文件');
      setFile(null);
      return;
    }
    if (next.size > MAX_FILE_BYTES) {
      setParseError('CSV 文件不能超过 10MB');
      setFile(null);
      return;
    }
    try {
      const rows = parseCsv(await next.text());
      if (rows.length === 0) throw new Error('CSV 文件为空');
      const header =
        rows[0]?.some((cell) => /deviceid|设备id|设备编号/i.test(cell.trim())) ?? false;
      const dataRows = header ? rows.length - 1 : rows.length;
      if (dataRows > MAX_ROWS) {
        throw new Error(`单次最多导入 ${MAX_ROWS} 行，请拆分文件后重试`);
      }
      setHasHeader(header);
      setFile(next);
      setPreview(rows.slice(0, 6));
    } catch (error) {
      setFile(null);
      setParseError(error instanceof Error ? error.message : 'CSV 解析失败');
    }
  }

  function downloadTemplate(): void {
    const deviceId = defaultDeviceId ?? 'DEVICE_ID';
    const identifier = defaultIdentifier ?? 'temperature';
    downloadTextFile(
      toCsvText([
        ['deviceId', 'identifier', 'ts', 'value'],
        [deviceId, identifier, '2026-12-01 10:00:00', '26.5'],
        [deviceId, identifier, '2026-12-01 10:05:00', '26.8'],
        [deviceId, identifier, '2026-12-01 10:10:00', '27.1'],
      ]),
      'telemetry-import-template.csv',
    );
  }

  async function submit(): Promise<void> {
    if (!file) {
      setParseError('请先选择 CSV 文件');
      return;
    }
    setSubmitting(true);
    setParseError(null);
    try {
      const form = new FormData();
      form.set('file', file);
      const data = await apiUpload<TelemetryImportResult>('/telemetry/import', form);
      setResult(data);
      if (data.imported > 0) {
        toast(`已导入 ${data.imported} 条历史遥测`);
        onImported();
      } else {
        toast('没有导入成功的数据，请检查错误明细', 'error');
      }
    } catch (error) {
      setParseError(error instanceof ApiError ? error.message : '导入失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  const previewHeader = hasHeader ? (preview[0] ?? []) : [];
  const previewRows = hasHeader ? preview.slice(1) : preview;
  const previewColumns = Math.max(previewHeader.length, ...previewRows.map((row) => row.length), 4);

  return (
    <Modal
      open={open}
      title="导入历史遥测数据"
      description="把设备历史 CSV 回填到 TDengine，用于迁移、补录或离线数据恢复。"
      width="max-w-[760px]"
      onClose={onClose}
      footer={
        result ? (
          <>
            <button
              className="btn btn-ghost"
              onClick={() => {
                setResult(null);
                setFile(null);
                setPreview([]);
                if (fileRef.current) fileRef.current.value = '';
              }}
            >
              继续导入
            </button>
            <button className="btn btn-primary" onClick={onClose}>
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
              onClick={() => void submit()}
              disabled={!file || submitting}
            >
              <Upload size={14} />
              {submitting ? '导入中…' : '开始导入'}
            </button>
          </>
        )
      }
    >
      <div className="space-y-3.5">
        <div className="rounded-xs border border-mist-200 bg-mist-50/60 px-3 py-2.5 text-[11.5px] leading-relaxed text-slate-600">
          <p>
            表头固定为{' '}
            <span className="font-mono text-ink-900">deviceId, identifier, ts, value</span>
            ，时间支持 <span className="font-mono">2026-12-01 10:00:00</span>、ISO8601
            或毫秒时间戳。
          </p>
          <p className="mt-1">
            只导入产品物模型中的「属性」；服务 /
            事件不会导入。历史回填不触发告警，也不修改设备在线状态和影子。
          </p>
          <p className="mt-1">
            相同设备 + 属性 + 时间的重复行，后出现的会覆盖先出现的；早于 TDengine
            保留期的数据会被标记失败；单次最多 {MAX_ROWS} 行、10MB。
          </p>
        </div>

        {result ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 rounded-xs border border-mist-200 bg-white px-3 py-2.5">
              <Badge tone="teal">成功 {result.imported} 条</Badge>
              <Badge tone={result.failed > 0 ? 'coral' : 'slate'}>失败 {result.failed} 条</Badge>
              {result.duplicates > 0 && <Badge tone="amber">重复覆盖 {result.duplicates} 条</Badge>}
              <span className="text-[11.5px] text-slate-500">
                共 {result.total} 行 · 涉及 {result.devices} 台设备 · {result.startedAt} ~{' '}
                {result.finishedAt}
              </span>
            </div>
            {result.failed === 0 ? (
              <p className="text-[12px] text-teal-700">全部数据导入成功。</p>
            ) : result.errors.length > 0 ? (
              <div className="max-h-[260px] overflow-auto rounded-xs border border-coral-100">
                <table className="w-full text-[12px]">
                  <thead className="bg-coral-100/30 text-left text-coral-600">
                    <tr>
                      <th className="w-20 px-3 py-2 font-medium">数据行</th>
                      <th className="px-3 py-2 font-medium">失败原因</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-coral-100/50">
                    {result.errors.map((item) => (
                      <tr key={`${item.row}-${item.message}`}>
                        <td className="px-3 py-2 font-mono text-slate-500">{item.row}</td>
                        <td className="px-3 py-2 text-coral-600">{item.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-[12px] text-coral-600">
                有 {result.failed} 条数据写入失败，请检查服务端日志后重试。
              </p>
            )}
            {result.failed > result.errors.length && (
              <p className="text-[11px] text-slate-400">
                仅展示前 {result.errors.length} 条错误，请修正文件后重试剩余数据。
              </p>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <label
                className={clsx(
                  'btn btn-ghost h-8 cursor-pointer',
                  submitting && 'pointer-events-none opacity-60',
                )}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  void handleFile(event.dataTransfer.files[0]);
                }}
              >
                <FileUp size={14} />
                {file ? '重新选择 CSV' : '选择 CSV 文件'}
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(event) => void handleFile(event.target.files?.[0])}
                />
              </label>
              <button className="btn btn-ghost h-8" onClick={downloadTemplate} type="button">
                <Download size={13} />
                下载模板
              </button>
              {file && (
                <span className="text-[11.5px] text-slate-500">
                  {file.name} · {fileSizeLabel(file.size)}
                </span>
              )}
            </div>

            <div
              className={clsx(
                'rounded-xs border border-dashed px-4 py-6 text-center text-[12px] transition-colors',
                dragging
                  ? 'border-teal-400 bg-teal-50/60 text-teal-700'
                  : 'border-mist-200 text-slate-400',
              )}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                void handleFile(event.dataTransfer.files[0]);
              }}
            >
              {file
                ? '文件已选择，可点击「开始导入」；也可以把新的 CSV 拖到这里替换'
                : '把 CSV 文件拖到这里，或点击上方选择文件'}
            </div>

            {parseError && (
              <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
                {parseError}
              </div>
            )}

            {preview.length > 0 && (
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span>前 {previewRows.length} 行预览</span>
                  <span>导入前请确认列顺序与时间格式</span>
                </div>
                <div className="max-h-[200px] overflow-auto rounded-xs border border-mist-200">
                  <table className="hairline-table">
                    <thead>
                      <tr>
                        {(hasHeader
                          ? previewHeader
                          : Array.from({ length: previewColumns }, (_, index) => `列 ${index + 1}`)
                        ).map((cell, index) => (
                          <th key={`${cell}-${index}`}>{cell || `列 ${index + 1}`}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((row, rowIndex) => (
                        <tr key={rowIndex}>
                          {row.map((cell, cellIndex) => (
                            <td key={cellIndex} className="font-mono text-[11px] text-slate-600">
                              {cell || '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
