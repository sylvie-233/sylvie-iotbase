import type { ReactNode } from 'react';
import {
  Activity,
  BellRing,
  BookOpen,
  Boxes,
  Cpu,
  Gauge,
  LineChart,
  ShieldCheck,
} from 'lucide-react';

export interface NavItem {
  label: string;
  to?: string;
  href?: string;
  icon: ReactNode;
  disabled?: boolean;
  hint?: string;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  {
    title: '总览',
    items: [
      { label: '平台概览', to: '/', icon: <Gauge size={16} strokeWidth={1.8} /> },
      { label: '监控大盘', icon: <Activity size={16} strokeWidth={1.8} />, disabled: true },
    ],
  },
  {
    title: '设备接入',
    items: [
      { label: '产品与物模型', icon: <Boxes size={16} strokeWidth={1.8} />, disabled: true },
      { label: '设备管理', icon: <Cpu size={16} strokeWidth={1.8} />, disabled: true },
    ],
  },
  {
    title: '数据与运维',
    items: [
      { label: '时序数据', icon: <LineChart size={16} strokeWidth={1.8} />, disabled: true },
      { label: '告警中心', icon: <BellRing size={16} strokeWidth={1.8} />, disabled: true },
      { label: '用户与权限', icon: <ShieldCheck size={16} strokeWidth={1.8} />, disabled: true },
    ],
  },
  {
    title: '开放集成',
    items: [
      { label: 'API 文档', href: '/api/docs', icon: <BookOpen size={16} strokeWidth={1.8} /> },
    ],
  },
];

export const pageTitles: Record<string, string> = {
  '/': '平台概览',
};
