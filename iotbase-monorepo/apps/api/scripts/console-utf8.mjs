// 把 Windows 控制台代码页切到 UTF-8，避免 pino 中文日志被 PowerShell 5.1 按 GBK 解码成乱码。
// 仅在 win32 生效；非 Windows 平台直接退出（进程级设置，子进程共享同一控制台）。
import { spawnSync } from 'node:child_process';

if (process.platform === 'win32') {
  try {
    spawnSync('chcp', ['65001'], { stdio: 'ignore', shell: true });
  } catch {
    // 无法切换时忽略，不影响服务启动
  }
}
