import type {
  DeviceItem,
  RuleAction,
  RuleCondition,
  RuleConditionLogic,
  RuleConditionResult,
} from '@iotbase/types';

/** 比较条件值；= / != 支持数字、字符串与布尔 */
export function compareValues(actual: unknown, operator: string, expected: unknown): boolean {
  if (operator === '=' || operator === '!=') {
    const actualNumeric =
      typeof actual === 'number' ||
      (typeof actual === 'string' && actual.trim() !== '' && Number.isFinite(Number(actual)));
    const expectedNumeric =
      typeof expected === 'number' ||
      (typeof expected === 'string' && expected.trim() !== '' && Number.isFinite(Number(expected)));
    const equal =
      actualNumeric && expectedNumeric
        ? Number(actual) === Number(expected)
        : String(actual) === String(expected);
    return operator === '=' ? equal : !equal;
  }

  const left = Number(actual);
  const right = Number(expected);
  if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
  switch (operator) {
    case '>':
      return left > right;
    case '>=':
      return left >= right;
    case '<':
      return left < right;
    case '<=':
      return left <= right;
    default:
      return false;
  }
}

export function evaluateConditions(
  conditions: RuleCondition[],
  logic: RuleConditionLogic,
  source: Record<string, unknown>,
): { matched: boolean; results: RuleConditionResult[] } {
  if (conditions.length === 0) return { matched: true, results: [] };
  const results = conditions.map((condition) => {
    const actual = source[condition.identifier] ?? null;
    return {
      identifier: condition.identifier,
      operator: condition.operator,
      expected: condition.value,
      actual,
      passed: compareValues(actual, condition.operator, condition.value),
    } satisfies RuleConditionResult;
  });
  const matched =
    logic === 'OR' ? results.some((item) => item.passed) : results.every((item) => item.passed);
  return { matched, results };
}

/** 作用域：产品 / 设备 / 分组 / 标签（任一标签命中） */
export function ruleScopeMatches(
  rule: {
    product_id: number | null;
    device_pk: number | null;
    scope_group_id: number | null;
    scope_tags: string[];
  },
  device: DeviceItem,
): boolean {
  if (rule.product_id !== null && rule.product_id !== device.productId) return false;
  if (rule.device_pk !== null && rule.device_pk !== device.id) return false;
  if (rule.scope_group_id !== null && rule.scope_group_id !== device.groupId) return false;
  if (
    rule.scope_tags.length > 0 &&
    !rule.scope_tags.some((tag) => device.tags.includes(tag))
  ) {
    return false;
  }
  return true;
}

export function hasAlarmAction(actions: RuleAction[]): boolean {
  return actions.length === 0 || actions.some((action) => action.type === 'alarm');
}

function getPath(source: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    if (current && typeof current === 'object' && key in (current as Record<string, unknown>)) {
      return (current as Record<string, unknown>)[key];
    }
    return undefined;
  }, source);
}

/** 模板渲染：{{device.name}} / {{params.temperature}} / {{value}} */
export function renderTemplate(template: string, context: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, path: string) => {
    const value = getPath(context, path);
    if (value === undefined || value === null) return '';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  });
}

/** 多条件告警内容 */
export function describeConditions(
  logic: RuleConditionLogic,
  results: RuleConditionResult[],
): string {
  if (results.length === 0) return '';
  const joiner = logic === 'OR' ? ' 或 ' : ' 且 ';
  return results
    .map((item) => `${item.identifier} ${item.operator} ${String(item.expected)}`)
    .join(joiner);
}

/** 安全变量转换：把模板映射渲染为字符串变量（不使用任何代码执行） */
export function renderTransform(
  mapping: Record<string, string>,
  context: Record<string, unknown>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, template] of Object.entries(mapping ?? {})) {
    result[key] = renderTemplate(String(template ?? ''), context);
  }
  return result;
}
