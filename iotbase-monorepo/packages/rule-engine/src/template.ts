import type { RuleConditionLogic, RuleConditionResult } from '@iotbase/types';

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
