import type { NextConfig } from 'next';

/**
 * 控制台 API 通过 Next rewrites 同源代理，避免浏览器跨域：
 * - 本地开发：默认代理到 http://127.0.0.1:3000
 * - 可用 API_BASE_URL 指向其他 API 地址
 */
const apiBaseUrl = process.env.API_BASE_URL ?? 'http://127.0.0.1:3000';

// Docker 构建时启用 standalone 输出（运行阶段只拷贝最小依赖）。
const standaloneOutput = process.env.NEXT_STANDALONE === '1' ? 'standalone' : undefined;

const nextConfig: NextConfig = {
  output: standaloneOutput,
  reactStrictMode: true,
  transpilePackages: ['@iotbase/types'],
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiBaseUrl}/api/:path*` }];
  },
};

export default nextConfig;
