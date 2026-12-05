import { describe, expect, it } from 'vitest';
import type { DeviceItem, RuleCondition } from '@iotbase/types';
import {
  compareValues,
  describeConditions,
  evaluateConditions,
  renderTemplate,
  renderTransform,
  ruleScopeMatches,
} from '../../src/services/rule-engine.js';

const conditions: RuleCondition[] = [
  { identifier: 'temperature', operator: '>', value: 30 },
  { identifier: 'humidity', operator: '>=', value: 60 },
];

describe('compareValues', () => {
  it('数值比较兼容字符串数字', () => {
    expect(compareValues('35', '>', 30)).toBe(true);
    expect(compareValues(30, '>=', 30)).toBe(true);
    expect(compareValues(29, '<', 30)).toBe(true);
    expect(compareValues('abc', '>', 30)).toBe(false);
  });

  it('= / != 支持字符串、数字与布尔', () => {
    expect(compareValues('35.0', '=', 35)).toBe(true);
    expect(compareValues(true, '=', true)).toBe(true);
    expect(compareValues('online', '=', 'online')).toBe(true);
    expect(compareValues('online', '!=', 'offline')).toBe(true);
  });
});

describe('evaluateConditions', () => {
  it('AND 需要全部条件命中', () => {
    expect(evaluateConditions(conditions, 'AND', { temperature: 35, humidity: 70 }).matched).toBe(
      true,
    );
    expect(evaluateConditions(conditions, 'AND', { temperature: 35, humidity: 50 }).matched).toBe(
      false,
    );
  });

  it('OR 任一条件命中即可', () => {
    expect(evaluateConditions(conditions, 'OR', { temperature: 20, humidity: 70 }).matched).toBe(
      true,
    );
    expect(evaluateConditions(conditions, 'OR', { temperature: 20, humidity: 50 }).matched).toBe(
      false,
    );
  });

  it('无条件视为命中，并返回条件明细', () => {
    expect(evaluateConditions([], 'AND', {}).matched).toBe(true);
    const result = evaluateConditions(conditions, 'AND', { temperature: 35, humidity: 70 });
    expect(result.results).toHaveLength(2);
    expect(result.results[0]?.passed).toBe(true);
  });
});

describe('ruleScopeMatches', () => {
  const device = {
    id: 1,
    productId: 2,
    groupId: 3,
    tags: ['车间A', '重点'],
  } as DeviceItem;

  it('按产品/设备/分组/标签匹配', () => {
    expect(
      ruleScopeMatches(
        { product_id: 2, device_pk: null, scope_group_id: null, scope_tags: [] },
        device,
      ),
    ).toBe(true);
    expect(
      ruleScopeMatches(
        { product_id: 2, device_pk: 1, scope_group_id: 3, scope_tags: ['重点'] },
        device,
      ),
    ).toBe(true);
    expect(
      ruleScopeMatches(
        { product_id: 2, device_pk: null, scope_group_id: 9, scope_tags: [] },
        device,
      ),
    ).toBe(false);
    expect(
      ruleScopeMatches(
        { product_id: 2, device_pk: null, scope_group_id: null, scope_tags: ['不存在'] },
        device,
      ),
    ).toBe(false);
  });
});

describe('renderTemplate / describeConditions', () => {
  it('支持嵌套占位符与对象', () => {
    const rendered = renderTemplate('设备 {{device.name}} 温度 {{params.temperature}}', {
      device: { name: '一号灯' },
      params: { temperature: 35 },
    });
    expect(rendered).toBe('设备 一号灯 温度 35');
  });

  it('多条件描述使用 AND/OR 连接', () => {
    const evaluated = evaluateConditions(conditions, 'OR', { temperature: 35, humidity: 40 });
    expect(describeConditions('OR', evaluated.results)).toContain('temperature > 30');
    expect(describeConditions('OR', evaluated.results)).toContain(' 或 ');
  });
});

describe('renderTransform', () => {
  it('将模板结果写入转换变量，并支持嵌套上下文', () => {
    const result = renderTransform(
      {
        deviceLabel: '{{device.name}}（{{device.deviceId}}）',
        temperature: '{{params.temperature}}',
        previous: '{{vars.source}}',
      },
      {
        device: { name: '一号灯', deviceId: 'abc123' },
        params: { temperature: 35 },
        vars: { source: 'auto' },
      },
    );
    expect(result).toEqual({
      deviceLabel: '一号灯（abc123）',
      temperature: '35',
      previous: 'auto',
    });
  });

  it('缺少占位符时渲染为空字符串', () => {
    expect(renderTransform({ missing: '{{params.none}}' }, { params: {}, vars: {} })).toEqual({
      missing: '',
    });
  });
});
