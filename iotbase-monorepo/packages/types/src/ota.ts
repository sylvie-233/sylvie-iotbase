export type FirmwareStatus = 'active' | 'archived';

export interface FirmwareItem {
  id: number;
  productId: number;
  productName: string;
  productKey: string;
  version: string;
  title: string;
  description: string | null;
  fileName: string;
  sizeBytes: number;
  checksum: string;
  status: FirmwareStatus;
  /** 带签名与有效期的设备侧下载地址 */
  downloadUrl: string;
  createdAt: string;
  updatedAt: string;
}

export type OtaTaskStatus = 'pending' | 'running' | 'success' | 'failed' | 'partial' | 'canceled';

export type OtaTargetType = 'product' | 'device';

export interface OtaTaskSummary {
  id: number;
  name: string;
  firmwareId: number;
  firmwareVersion: string;
  firmwareTitle: string;
  productId: number;
  productName: string;
  productKey: string;
  targetType: OtaTargetType;
  targetDesc: string | null;
  status: OtaTaskStatus;
  totalDevices: number;
  successCount: number;
  failedCount: number;
  pendingCount: number;
  rollbackTaskId: number | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export type OtaDeviceStatus =
  | 'pending'
  | 'dispatched'
  | 'downloading'
  | 'installing'
  | 'success'
  | 'failed'
  | 'timeout'
  | 'skipped';

export interface OtaTaskDeviceItem {
  id: number;
  taskId: number;
  devicePk: number;
  deviceId: string;
  deviceName: string;
  status: OtaDeviceStatus;
  progress: number;
  attempts: number;
  previousVersion: string | null;
  error: string | null;
  dispatchedAt: string | null;
  finishedAt: string | null;
  updatedAt: string;
}

export interface OtaTaskDetail extends OtaTaskSummary {
  devices: OtaTaskDeviceItem[];
}

export interface CreateOtaTaskInput {
  name?: string;
  firmwareId: number;
  targetType: OtaTargetType;
  /** targetType=device 时生效，最多 500 台 */
  deviceIds?: number[];
  /** 由回滚接口内部使用 */
  rollbackTaskId?: number | null;
}

export interface RollbackOtaTaskInput {
  /** 指定回滚目标固件；缺省时使用设备升级前的版本 */
  firmwareId?: number;
}

/** 设备通过 MQTT 上报的升级进度 */
export interface OtaProgressPayload {
  taskId: number;
  taskDeviceId?: number;
  status: 'downloading' | 'installing' | 'success' | 'failed';
  progress?: number;
  error?: string;
}
