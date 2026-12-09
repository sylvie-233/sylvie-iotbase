import { formatDateTime, nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import { env } from '../config/env.js';
import { events, PlatformEvents } from '../events/bus.js';
import { sqlExpireStaleCommands } from '../sql/command.sql.js';
import { sqlSelectStaleOnlineDevices, type DeviceRow } from '../sql/device.sql.js';
import { sqlDeleteExpiredSessions } from '../sql/session.sql.js';
import { configService } from '../services/config.service.js';
import { deviceService, toDeviceItem } from '../services/device.service.js';
import { otaService } from '../services/ota.service.js';
import { moduleLogger } from '../utils/logger.js';

const log = moduleLogger('jobs');

let timers: NodeJS.Timeout[] = [];
let sweepingDevices = false;
let sweepingCommands = false;
let sweepingOta = false;

/** 在线但心跳超过阈值（配置 device.offline_threshold_minutes）的设备标记离线 */
async function sweepDevices(): Promise<void> {
  if (sweepingDevices) return;
  sweepingDevices = true;
  try {
    const configured = Number(
      await configService.getValue<number>('device.offline_threshold_minutes', 5),
    );
    const minutes = Number.isFinite(configured) && configured > 0 ? Math.max(1, configured) : 5;
    const cutoff = formatDateTime(new Date(Date.now() - minutes * 60_000));
    const fragment = sqlSelectStaleOnlineDevices(cutoff);
    const rows = await db.rows<DeviceRow>(fragment.sql, fragment.params);
    for (const row of rows) {
      await deviceService.markOffline(row.device_id);
      const device = toDeviceItem(row);
      events.emit(PlatformEvents.DEVICE_OFFLINE, device);
      log.info(
        { deviceId: row.device_id, lastSeenAt: row.last_seen_at },
        '心跳超时，设备已标记离线',
      );
    }
    if (rows.length > 0) {
      log.info({ count: rows.length }, '离线巡检完成');
    }
  } catch (error) {
    log.warn({ err: error }, '设备离线巡检失败');
  } finally {
    sweepingDevices = false;
  }
}

/** 长时间未应答的指令补偿为超时（服务重启或定时任务丢失时兜底） */
async function expireCommands(): Promise<void> {
  if (sweepingCommands) return;
  sweepingCommands = true;
  try {
    const timeoutSec = Math.max(10, env.jobs.commandTimeoutSeconds);
    const cutoff = formatDateTime(new Date(Date.now() - timeoutSec * 1000));
    const fragment = sqlExpireStaleCommands(cutoff, nowDateTime());
    const result = await db.execute(fragment.sql, fragment.params);
    if (result.affectedRows > 0) {
      log.warn({ count: result.affectedRows }, '已将超时未应答的指令标记为 timeout');
    }
  } catch (error) {
    log.warn({ err: error }, '指令超时补偿失败');
  } finally {
    sweepingCommands = false;
  }
}

/** 清理 30 天前已过期或已撤销的登录会话 */
async function cleanupSessions(): Promise<void> {
  try {
    const cutoff = formatDateTime(new Date(Date.now() - 30 * 24 * 3600_000));
    const fragment = sqlDeleteExpiredSessions(cutoff);
    const result = await db.execute(fragment.sql, fragment.params);
    if (result.affectedRows > 0) {
      log.info({ count: result.affectedRows }, '已清理过期登录会话');
    }
  } catch (error) {
    log.warn({ err: error }, '清理登录会话失败');
  }
}

/** OTA 设备长时间无进度补偿为超时 */
async function sweepOta(): Promise<void> {
  if (sweepingOta) return;
  sweepingOta = true;
  try {
    await otaService.sweepTimeouts();
  } catch (error) {
    log.warn({ err: error }, 'OTA 超时巡检失败');
  } finally {
    sweepingOta = false;
  }
}

export function startBackgroundJobs(): void {
  if (!env.jobs.enabled || timers.length > 0) return;

  // 启动即补偿一次历史遗留指令；离线巡检等一个周期，避免设备重连尚未完成时误判
  void expireCommands();
  timers.push(
    setInterval(() => void expireCommands(), Math.max(5_000, env.jobs.commandSweepIntervalMs)),
  );
  timers.push(
    setInterval(() => void sweepDevices(), Math.max(2_000, env.jobs.deviceSweepIntervalMs)),
  );
  timers.push(setInterval(() => void sweepOta(), Math.max(10_000, env.ota.sweepIntervalMs)));
  timers.push(setInterval(() => void cleanupSessions(), 6 * 3600_000));
  log.info(
    {
      deviceSweepIntervalMs: env.jobs.deviceSweepIntervalMs,
      commandSweepIntervalMs: env.jobs.commandSweepIntervalMs,
      otaSweepIntervalMs: env.ota.sweepIntervalMs,
    },
    '后台巡检任务已启动',
  );
}

export function stopBackgroundJobs(): void {
  for (const timer of timers) clearInterval(timer);
  timers = [];
}
