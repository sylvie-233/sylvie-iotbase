import { createRoute } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import { auditListQuerySchema } from '../schemas/auth.schema.js';
import { auditLogSchema, paginatedSchema } from '../schemas/models.js';
import { auditService } from '../services/audit.service.js';
import { ErrorResponses, okBody } from '../utils/response.js';

const listRoute = createRoute({
  method: 'get',
  path: '/api/audit-logs',
  tags: ['用户与权限'],
  summary: '操作审计日志',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AUDIT_VIEW)] as const,
  request: { query: auditListQuerySchema },
  responses: {
    200: {
      description: '审计日志分页列表',
      content: { 'application/json': { schema: paginatedSchema(auditLogSchema) } },
    },
    ...ErrorResponses,
  },
});

export function registerAuditRoutes(app: App): void {
  app.openapi(listRoute, async (c) => {
    const query = c.req.valid('query');
    const result = await auditService.list(query);
    return c.json(okBody(result), 200);
  });
}
