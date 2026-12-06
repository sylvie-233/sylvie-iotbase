/**
 * 模拟器默认与控制台同宿主部署（3002 端口）。
 * 按浏览器当前主机推导，远程/局域网访问时不会错误地打开用户自己的 localhost。
 */
export function emulatorUrl(): string {
  if (typeof window === 'undefined') return 'http://localhost:3002';
  const host = window.location.hostname || 'localhost';
  return `http://${host}:3002`;
}

/** 从品牌配置的 broker 地址中提取端口，解析失败时回退到 1883 */
export function mqttPort(broker: string): string {
  try {
    const url = new URL(broker.includes('://') ? broker : `mqtt://${broker}`);
    return url.port || (url.protocol === 'mqtts:' || url.protocol === 'wss:' ? '8883' : '1883');
  } catch {
    return '1883';
  }
}
