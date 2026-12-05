// 把 Windows 控制台代码页切到 UTF-8，避免 pino 中文日志被 PowerShell 5.1 按 GBK 解码成乱码。
// 仅在 win32 生效；控制台代码页是进程级设置，子进程共享同一控制台。
import { execSync } from 'node:child_process';

if (process.platform === 'win32') {
  try {
    // 使用 execSync 命令字符串（而非带 args 的 shell:true spawn），避免 DEP0190 弃用告警
    execSync('chcp 65001', { stdio: 'ignore' });
  } catch {
    // 无法切换时忽略，不影响服务启动
  }
}
