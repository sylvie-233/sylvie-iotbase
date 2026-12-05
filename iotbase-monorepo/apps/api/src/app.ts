import { OpenAPIHono } from '@hono/zod-openapi';
import { Scalar } from '@scalar/hono-api-reference';
import type { AppEnv } from './types/context.js';

/** 全应用共享的 OpenAPIHono 实例类型 */
export type App = OpenAPIHono<AppEnv>;

export function createApp(): App {
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        const issues = result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        }));
        return c.json(
          { code: 4000, message: '请求参数校验失败', data: issues },
          400,
        );
      }
      return undefined;
    },
  });

  app.openAPIRegistry.registerComponent('securitySchemes', 'Bearer', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
  });

  app.doc('/api/openapi.json', {
    openapi: '3.0.3',
    info: {
      title: 'Sylvie IoTBase API',
      version: '0.1.0',
      description:
        '物联网基础开发平台 API：设备接入、物模型、设备管理、时序数据、指令下发、告警与开放集成。',
    },
    servers: [{ url: 'http://localhost:3000', description: '本地开发' }],
  });

  app.get(
    '/api/docs',
    Scalar({
      pageTitle: 'Sylvie IoTBase · API 文档',
      theme: 'kepler',
      url: '/api/openapi.json',
      hideDownloadButton: true,
    }),
  );

  return app;
}
