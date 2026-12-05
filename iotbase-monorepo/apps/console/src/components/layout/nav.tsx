import type { ReactNode } from 'react';
import {
  BellRing,
  BookOpen,
  Boxes,
  Cpu,
  Gauge,
  LineChart,
  ScrollText,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';

export interface NavItem {
  label: string;
  to?: string;
  href?: string;
  icon: ReactNode;
  disabled?: boolean;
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
    ],
  },
  {
    title: '设备接入',
    items: [
      { label: '产品与物模型', to: '/products', icon: <Boxes size={16} strokeWidth={1.8} /> },
      { label: '设备管理', to: '/devices', icon: <Cpu size={16} strokeWidth={1.8} /> },
    ],
  },
  {
    title: '数据与运维',
    items: [
      { label: '时序数据', icon: <LineChart size={16} strokeWidth={1.8} />, disabled: true },
      { label: '告警中心', to: '/alarms', icon: <BellRing size={16} strokeWidth={1.8} /> },
      { label: '告警规则', to: '/alarms/rules', icon: <SlidersHorizontal size={16} strokeWidth={1.8} /> },
    ],
  },
  {
    title: '系统管理',
    items: [
      { label: '用户管理', to: '/system/users', icon: <Users size={16} strokeWidth={1.8} /> },
      { label: '角色权限', to: '/system/roles', icon: <ShieldCheck size={16} strokeWidth={1.8} /> },
      { label: '审计日志', to: '/system/audit', icon: <ScrollText size={16} strokeWidth={1.8} /> },
      { label: '系统配置', to: '/system/settings', icon: <Settings2 size={16} strokeWidth={1.8} /> },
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
  '/products': '产品与物模型',
  '/devices': '设备管理',
  '/alarms': '告警中心',
  '/alarms/rules': '告警规则',
  '/system/users': '用户管理',
  '/system/roles': '角色权限',
  '/system/audit': '审计日志',
  '/system/settings': '系统配置',
};
