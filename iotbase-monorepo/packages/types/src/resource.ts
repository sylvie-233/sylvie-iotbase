import type { ThingEvent, ThingModel, ThingProperty, ThingService } from './product.js';

export type ThingPartKind = 'property' | 'service' | 'event';

/** 部件定义：从产品物模型提取的可复用属性 / 服务 / 事件 */
export type ThingPartDefinition = ThingProperty | ThingService | ThingEvent;

export interface DeviceTemplateSummary {
  id: number;
  name: string;
  category: string | null;
  /** 模板图标（emoji 或短文本） */
  icon: string | null;
  description: string | null;
  defaultTags: string[];
  counts: {
    property: number;
    service: number;
    event: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface DeviceTemplateDetail extends DeviceTemplateSummary {
  thingModel: ThingModel;
}

export interface CreateDeviceTemplateInput {
  name: string;
  productId: number;
  category?: string | null;
  icon?: string | null;
  description?: string | null;
  defaultTags?: string[];
}

export interface UpdateDeviceTemplateInput {
  name?: string;
  category?: string | null;
  icon?: string | null;
  description?: string | null;
  defaultTags?: string[];
  /** 从指定产品重新抓取物模型（模板内容更新） */
  syncFromProductId?: number;
}

export interface ApplyDeviceTemplateInput {
  name: string;
  category?: string | null;
  description?: string | null;
}

export interface ThingPart {
  id: number;
  name: string;
  category: string | null;
  kind: ThingPartKind;
  identifier: string;
  definition: ThingPartDefinition;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateThingPartInput {
  name: string;
  kind: ThingPartKind;
  category?: string | null;
  description?: string | null;
  definition: ThingPartDefinition;
}

export interface ThingPartImportFailure {
  identifier: string;
  kind: ThingPartKind;
  reason: string;
}

export interface ThingPartBulkResult {
  created: ThingPart[];
  skipped: ThingPartImportFailure[];
}

/** 素材库条目（图片以 data URL 存 MySQL，可复制到场景 / 产品说明等复用） */
export interface AssetItem {
  id: number;
  name: string;
  kind: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  description: string | null;
  createdAt: string;
}
