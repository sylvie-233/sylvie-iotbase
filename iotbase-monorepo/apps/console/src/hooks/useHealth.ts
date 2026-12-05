import useSWR from 'swr';
import { fetcher } from '@/lib/api';

export interface ServiceHealth {
  ok: boolean;
  latencyMs: number;
  error?: string;
}

export interface HealthData {
  status: 'ok' | 'degraded';
  version: string;
  uptimeSeconds: number;
  services: {
    mysql: ServiceHealth;
    redis: ServiceHealth;
    tdengine: ServiceHealth;
    mqtt: ServiceHealth;
  };
}

export function useHealth() {
  return useSWR<HealthData>('/api/health', fetcher, {
    refreshInterval: 30_000,
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });
}
