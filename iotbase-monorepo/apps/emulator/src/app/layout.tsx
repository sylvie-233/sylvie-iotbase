import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'IoTBase Device Studio · 虚拟设备模拟器',
  description:
    '在浏览器里模拟电灯、风扇、空调与传感器，通过 MQTT 接入 IoTBase 物联网平台，完成真实的指令交互演示。',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="font-sans">{children}</body>
    </html>
  );
}
