import useSWR from 'swr';
import { fetcher } from '@/lib/api';

export interface Branding {
  platformName: string;
  shortName: string;
  tagline: string;
  loginNotice: string;
  broker: string;
  telemetryDefaultRange: string;
  features: {
    emulator: boolean;
  };
}

export const DEFAULT_BRANDING: Branding = {
  platformName: 'Sylvie IoTBase',
  shortName: 'iotbase',
  tagline: '物联网基础平台',
  loginNotice: '',
  broker: 'mqtt://localhost:1883',
  telemetryDefaultRange: '1h',
  features: { emulator: true },
};

/** 品牌与功能开关：来自公开接口 /api/system/branding，未登录页面也可使用 */
export function useBranding(): Branding {
  const { data } = useSWR<Branding>('/system/branding', fetcher, {
    revalidateOnFocus: false,
    refreshInterval: 60_000,
  });
  return data ?? DEFAULT_BRANDING;
}
