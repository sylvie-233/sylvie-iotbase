import { createRoute } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import { dashboardOverviewSchema } from '../schemas/models.js';
import { dashboardService } from '../services/dashboard.service.js';
import { ErrorResponses, okBody } from '../utils/response.js';

const overviewRoute = createRoute({
  method: 'get',
  path: '/api/dashboard/overview',
  tags: ['监控大盘'],
  summary: '平台概览指标（设备、消息、告警）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DASHBOARD_VIEW)] as const,
  responses: {
    200: {
      description: '概览指标',
      content: { 'application/json': { schema: dashboardOverviewSchema } },
    },
    ...ErrorResponses,
  },
});

export function registerDashboardRoutes(app: App): void {
  app.openapi(overviewRoute, async (c) => {
    const overview = await dashboardService.overview();
    return c.json(okBody(overview), 200);
  });
}
