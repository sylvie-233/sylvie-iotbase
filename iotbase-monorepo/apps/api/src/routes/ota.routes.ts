import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  createOtaTaskSchema,
  downloadQuerySchema,
  firmwareListQuerySchema,
  otaIdParamSchema,
  rollbackOtaTaskSchema,
  taskListQuerySchema,
} from '../schemas/ota.schema.js';
import {
  firmwareSchema,
  otaTaskDetailSchema,
  otaTaskSchema,
  paginatedSchema,
} from '../schemas/models.js';
import { otaService, verifyDownloadSignature } from '../services/ota.service.js';
import { badRequest } from '../utils/errors.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listFirmwaresRoute = createRoute({
  method: 'get',
  path: '/api/ota/firmwares',
  tags: ['OTA'],
  summary: '固件包列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.OTA_VIEW)] as const,
  request: { query: firmwareListQuerySchema },
  responses: {
    200: {
      description: '固件分页列表',
      content: { 'application/json': { schema: paginatedSchema(firmwareSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteFirmwareRoute = createRoute({
  method: 'delete',
  path: '/api/ota/firmwares/{id}',
  tags: ['OTA'],
  summary: '删除固件包（无任务引用时）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.OTA_MANAGE)] as const,
  request: { params: otaIdParamSchema },
  responses: {
    200: {
      description: '删除成功',
      content: {
        'application/json': { schema: apiResponseSchema(z.object({ id: z.number() })) },
      },
    },
    ...ErrorResponses,
  },
});

const downloadRoute = createRoute({
  method: 'get',
  path: '/api/ota/firmwares/{id}/download',
  tags: ['OTA'],
  summary: '下载固件包（签名 URL，供设备使用）',
  request: { params: otaIdParamSchema, query: downloadQuerySchema },
  responses: {
    200: {
      description: '固件二进制',
      content: { 'application/octet-stream': { schema: z.any() } },
    },
    ...ErrorResponses,
  },
});

const listTasksRoute = createRoute({
  method: 'get',
  path: '/api/ota/tasks',
  tags: ['OTA'],
  summary: '升级任务列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.OTA_VIEW)] as const,
  request: { query: taskListQuerySchema },
  responses: {
    200: {
      description: '任务分页列表',
      content: { 'application/json': { schema: paginatedSchema(otaTaskSchema) } },
    },
    ...ErrorResponses,
  },
});

const createTaskRoute = createRoute({
  method: 'post',
  path: '/api/ota/tasks',
  tags: ['OTA'],
  summary: '创建升级任务并下发（在线设备立即推送，离线设备上线后补发）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.OTA_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: createOtaTaskSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建的升级任务',
      content: { 'application/json': { schema: apiResponseSchema(otaTaskDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

const getTaskRoute = createRoute({
  method: 'get',
  path: '/api/ota/tasks/{id}',
  tags: ['OTA'],
  summary: '升级任务详情（含每台设备进度）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.OTA_VIEW)] as const,
  request: { params: otaIdParamSchema },
  responses: {
    200: {
      description: '任务详情',
      content: { 'application/json': { schema: apiResponseSchema(otaTaskDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

const cancelTaskRoute = createRoute({
  method: 'post',
  path: '/api/ota/tasks/{id}/cancel',
  tags: ['OTA'],
  summary: '取消升级任务',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.OTA_MANAGE)] as const,
  request: { params: otaIdParamSchema },
  responses: {
    200: {
      description: '取消后的任务',
      content: { 'application/json': { schema: apiResponseSchema(otaTaskDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

const retryTaskRoute = createRoute({
  method: 'post',
  path: '/api/ota/tasks/{id}/retry',
  tags: ['OTA'],
  summary: '重试失败 / 超时的设备',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.OTA_MANAGE)] as const,
  request: { params: otaIdParamSchema },
  responses: {
    200: {
      description: '重试后的任务',
      content: { 'application/json': { schema: apiResponseSchema(otaTaskDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

const rollbackTaskRoute = createRoute({
  method: 'post',
  path: '/api/ota/tasks/{id}/rollback',
  tags: ['OTA'],
  summary: '回滚升级成功的设备（默认回到升级前版本）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.OTA_MANAGE)] as const,
  request: {
    params: otaIdParamSchema,
    body: { content: { 'application/json': { schema: rollbackOtaTaskSchema } }, required: true },
  },
  responses: {
    200: {
      description: '回滚任务',
      content: { 'application/json': { schema: apiResponseSchema(otaTaskDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

function formField(body: Record<string, unknown>, key: string): string | undefined {
  const value = body[key];
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return undefined;
}

export function registerOtaRoutes(app: App): void {
  app.openapi(listFirmwaresRoute, async (c) => {
    const result = await otaService.listFirmwares(c.req.valid('query'));
    return c.json(okBody(result), 200);
  });

  // 文件上传使用 multipart/form-data，独立于 OpenAPI JSON 声明，便于流式处理大文件
  app.post('/api/ota/firmwares', requirePermission(Permissions.OTA_MANAGE), async (c) => {
    const body = (await c.req.parseBody()) as Record<string, unknown>;
    const file = body.file as
      { arrayBuffer: () => Promise<ArrayBuffer>; name?: string; type?: string } | undefined;
    // 兼容不同 Node / Hono 版本的 File 实现，只检查可读取的二进制接口
    if (!file || typeof file.arrayBuffer !== 'function') throw badRequest('请上传固件文件');
    // 实际大小校验在 service 中按 OTA_MAX_FILE_MB 执行
    const productId = Number(formField(body, 'productId'));
    if (!Number.isInteger(productId) || productId <= 0) throw badRequest('请选择固件所属产品');
    const version = formField(body, 'version')?.trim() ?? '';
    if (!version) throw badRequest('请输入固件版本号');
    const title = formField(body, 'title')?.trim() || `固件 ${version}`;
    const description = formField(body, 'description')?.trim() || null;

    const operator = c.get('user');
    const buffer = Buffer.from(await file.arrayBuffer());
    const firmware = await otaService.createFirmware(
      {
        productId,
        version,
        title,
        description,
        fileName: file.name || `${version}.bin`,
        mimeType: file.type || 'application/octet-stream',
        buffer,
      },
      operator.id,
    );
    return c.json(okBody(firmware, '固件已上传'), 200);
  });

  app.openapi(downloadRoute, async (c) => {
    const { id } = c.req.valid('param');
    const { expires, signature } = c.req.valid('query');
    if (!verifyDownloadSignature(Number(id), expires, signature)) {
      throw badRequest('下载链接无效或已过期');
    }
    const { row, buffer } = await otaService.readFirmwareFile(Number(id));
    // 复制为标准 ArrayBuffer 支撑的 Uint8Array，满足 hono 的 Data 类型
    const bytes = new Uint8Array(buffer.byteLength);
    bytes.set(buffer);
    return c.body(bytes, 200, {
      'Content-Type': row.mime_type || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${row.file_name.replace(/["\r\n]/g, '')}"`,
      'Content-Length': String(buffer.length),
      'X-Checksum-Sha256': row.checksum,
    });
  });

  app.openapi(deleteFirmwareRoute, async (c) => {
    const id = Number(c.req.valid('param').id);
    await otaService.removeFirmware(id);
    return c.json(okBody({ id }, '固件已删除'), 200);
  });

  app.openapi(listTasksRoute, async (c) => {
    const result = await otaService.listTasks(c.req.valid('query'));
    return c.json(okBody(result), 200);
  });

  app.openapi(createTaskRoute, async (c) => {
    const operator = c.get('user');
    const task = await otaService.createTask(c.req.valid('json'), operator.id);
    return c.json(okBody(task, '升级任务已创建'), 200);
  });

  app.openapi(getTaskRoute, async (c) => {
    const task = await otaService.getTask(Number(c.req.valid('param').id));
    return c.json(okBody(task), 200);
  });

  app.openapi(cancelTaskRoute, async (c) => {
    const task = await otaService.cancelTask(Number(c.req.valid('param').id));
    return c.json(okBody(task, '任务已取消'), 200);
  });

  app.openapi(retryTaskRoute, async (c) => {
    const task = await otaService.retryTask(Number(c.req.valid('param').id));
    return c.json(okBody(task, '失败设备已重新下发'), 200);
  });

  app.openapi(rollbackTaskRoute, async (c) => {
    const operator = c.get('user');
    const task = await otaService.rollbackTask(
      Number(c.req.valid('param').id),
      c.req.valid('json'),
      operator.id,
    );
    return c.json(okBody(task, '回滚任务已创建'), 200);
  });
}
