import type { AccessMode, DataType, EventLevel, ProductStatus } from './enums.js';

export interface ProductItem {
  id: number;
  productKey: string;
  name: string;
  category: string | null;
  description: string | null;
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ThingCounts {
  property: number;
  service: number;
  event: number;
}

export interface ProductDetail extends ProductItem {
  thingCounts: ThingCounts;
  /** 已关联设备数量（M3 设备模块启用后生效） */
  deviceCount: number;
}

export interface PropertySpecs {
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  length?: number;
}

export interface ThingProperty {
  id?: number;
  identifier: string;
  name: string;
  dataType: DataType;
  accessMode: AccessMode;
  specs?: PropertySpecs | null;
  description?: string | null;
}

export interface ThingParam {
  identifier: string;
  name: string;
  dataType: DataType;
  required?: boolean;
  specs?: PropertySpecs | null;
}

export interface ThingService {
  id?: number;
  identifier: string;
  name: string;
  callType: 'sync' | 'async';
  inputParams: ThingParam[];
  outputParams: ThingParam[];
  description?: string | null;
}

export interface ThingEvent {
  id?: number;
  identifier: string;
  name: string;
  eventLevel: EventLevel;
  outputParams: ThingParam[];
  description?: string | null;
}

export interface ThingModel {
  properties: ThingProperty[];
  services: ThingService[];
  events: ThingEvent[];
}
