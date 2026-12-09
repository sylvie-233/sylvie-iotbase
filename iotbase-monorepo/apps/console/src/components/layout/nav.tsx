import type { ReactNode } from 'react';
import {
  BarChart3,
  BellRing,
  BookOpen,
  Boxes,
  Cpu,
  FolderTree,
  Gauge,
  KeyRound,
  Library,
  LineChart,
  Map,
  ScrollText,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UploadCloud,
  Users,
  Webhook,
  Workflow,
} from 'lucide-react';

export interface NavItem {
  label: string;
  to?: string;
  href?: string;
  icon: ReactNode;
  disabled?: boolean;
  /** 访问该入口所需的权限点；缺省表示所有登录用户可见 */
  permission?: string;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  {
    title: '总览',
    items: [
      {
        label: '平台概览',
        to: '/',
        icon: <Gauge size={16} strokeWidth={1.8} />,
        permission: 'dashboard:view',
      },
    ],
  },
  {
    title: '设备接入',
    items: [
      {
        label: '产品与物模型',
        to: '/products',
        icon: <Boxes size={16} strokeWidth={1.8} />,
        permission: 'product:view',
      },
      {
        label: '设备管理',
        to: '/devices',
        icon: <Cpu size={16} strokeWidth={1.8} />,
        permission: 'device:view',
      },
      {
        label: '设备分组',
        to: '/device-groups',
        icon: <FolderTree size={16} strokeWidth={1.8} />,
        permission: 'device:view',
      },
      {
        label: '资源库',
        to: '/resources',
        icon: <Library size={16} strokeWidth={1.8} />,
        permission: 'resource:view',
      },
      {
        label: '固件升级',
        to: '/ota',
        icon: <UploadCloud size={16} strokeWidth={1.8} />,
        permission: 'ota:view',
      },
      {
        label: '数字孪生',
        to: '/scenes',
        icon: <Map size={16} strokeWidth={1.8} />,
        permission: 'scene:view',
      },
    ],
  },
  {
    title: '数据与运维',
    items: [
      {
        label: '时序数据',
        to: '/telemetry',
        icon: <LineChart size={16} strokeWidth={1.8} />,
        permission: 'telemetry:view',
      },
      {
        label: '运营报表',
        to: '/reports',
        icon: <BarChart3 size={16} strokeWidth={1.8} />,
        permission: 'report:view',
      },
      {
        label: '告警中心',
        to: '/alarms',
        icon: <BellRing size={16} strokeWidth={1.8} />,
        permission: 'alarm:view',
      },
      {
        label: '告警规则',
        to: '/alarms/rules',
        icon: <SlidersHorizontal size={16} strokeWidth={1.8} />,
        permission: 'alarm:view',
      },
      {
        label: '通知渠道',
        to: '/alarms/channels',
        icon: <Webhook size={16} strokeWidth={1.8} />,
        permission: 'alarm:manage',
      },
      {
        label: '规则编排',
        to: '/alarms/designer',
        icon: <Workflow size={16} strokeWidth={1.8} />,
        permission: 'alarm:manage',
      },
    ],
  },
  {
    title: 'AI 能力',
    items: [
      {
        label: 'AI 助手',
        to: '/ai',
        icon: <Sparkles size={16} strokeWidth={1.8} />,
        permission: 'ai:view',
      },
    ],
  },
  {
    title: '系统管理',
    items: [
      {
        label: '用户管理',
        to: '/system/users',
        icon: <Users size={16} strokeWidth={1.8} />,
        permission: 'user:view',
      },
      {
        label: '角色权限',
        to: '/system/roles',
        icon: <ShieldCheck size={16} strokeWidth={1.8} />,
        permission: 'role:manage',
      },
      {
        label: '审计日志',
        to: '/system/audit',
        icon: <ScrollText size={16} strokeWidth={1.8} />,
        permission: 'audit:view',
      },
      {
        label: '系统配置',
        to: '/system/settings',
        icon: <Settings2 size={16} strokeWidth={1.8} />,
        permission: 'system:manage',
      },
    ],
  },
  {
    title: '开放集成',
    items: [
      {
        label: '开放 API Key',
        to: '/api-keys',
        icon: <KeyRound size={16} strokeWidth={1.8} />,
        permission: 'apikey:view',
      },
      {
        label: 'Webhook 管理',
        to: '/webhooks',
        icon: <Webhook size={16} strokeWidth={1.8} />,
        permission: 'webhook:view',
      },
      { label: 'API 文档', href: '/api/docs', icon: <BookOpen size={16} strokeWidth={1.8} /> },
    ],
  },
];

/** 按路由前缀返回页面所需权限点，供直接访问 URL 时的统一 403 兜底 */
export function routePermission(pathname: string): string | undefined {
  if (pathname === '/') return 'dashboard:view';
  if (pathname.startsWith('/products')) return 'product:view';
  if (pathname.startsWith('/device-groups')) return 'device:view';
  if (pathname.startsWith('/resources')) return 'resource:view';
  if (pathname.startsWith('/ota')) return 'ota:view';
  if (pathname.startsWith('/scenes')) return 'scene:view';
  if (pathname.startsWith('/telemetry')) return 'telemetry:view';
  if (pathname.startsWith('/reports')) return 'report:view';
  if (pathname.startsWith('/api-keys')) return 'apikey:view';
  if (pathname.startsWith('/webhooks')) return 'webhook:view';
  if (pathname.startsWith('/devices')) return 'device:view';
  if (pathname.startsWith('/alarms/channels')) return 'alarm:manage';
  if (pathname.startsWith('/alarms/designer')) return 'alarm:manage';
  if (pathname.startsWith('/alarms')) return 'alarm:view';
  if (pathname.startsWith('/ai')) return 'ai:view';
  if (pathname.startsWith('/system/users')) return 'user:view';
  if (pathname.startsWith('/system/roles')) return 'role:manage';
  if (pathname.startsWith('/system/audit')) return 'audit:view';
  if (pathname.startsWith('/system/settings')) return 'system:manage';
  return undefined;
}

export const pageTitles: Record<string, string> = {
  '/': '平台概览',
  '/products': '产品与物模型',
  '/devices': '设备管理',
  '/device-groups': '设备分组',
  '/resources': '资源库',
  '/ota': '固件升级',
  '/scenes': '数字孪生',
  '/telemetry': '时序数据',
  '/reports': '运营报表',
  '/webhooks': 'Webhook 管理',
  '/api-keys': '开放 API Key',
  '/alarms': '告警中心',
  '/alarms/rules': '告警规则',
  '/alarms/channels': '通知渠道',
  '/alarms/designer': '规则编排',
  '/ai': 'AI 助手',
  '/share/scene': '数字孪生大屏',
  '/system/users': '用户管理',
  '/system/roles': '角色权限',
  '/system/audit': '审计日志',
  '/system/settings': '系统配置',
};
