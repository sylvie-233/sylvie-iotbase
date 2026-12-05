import { describe, expect, it } from 'vitest';
import {
  buildEventCountSql,
  buildEventInsertStatement,
  buildEventQuerySql,
  buildSchemaStatements,
  buildSeriesSql,
  buildTelemetryInsertStatements,
  coerceTelemetryValue,
  telemetryTableName,
} from '../../src/tsdb/telemetry.js';

describe('coerceTelemetryValue', () => {
  it('数值类型归一化', () => {
    expect(coerceTelemetryValue('int', '42')?.value).toBe(42);
    expect(coerceTelemetryValue('double', 3.14)?.value).toBe(3.14);
    expect(coerceTelemetryValue('float', '2.5')?.value).toBe(2.5);
    expect(coerceTelemetryValue('int', 'abc')).toBeNull();
  });

  it('布尔值映射为 1 / 0', () => {
    expect(coerceTelemetryValue('bool', true)?.value).toBe(1);
    expect(coerceTelemetryValue('bool', 'false')?.value).toBe(0);
    expect(coerceTelemetryValue('bool', 'yes')).toBeNull();
  });

  it('文本 / 结构体写入字符串列', () => {
    expect(coerceTelemetryValue('text', 'online')).toEqual({
      value: null,
      strValue: 'online',
      dataType: 'text',
    });
    const struct = coerceTelemetryValue('struct', { a: 1 });
    expect(struct?.strValue).toBe('{"a":1}');
    // str_value 列为 NCHAR(256)，超长必须截断，否则整条批量 INSERT 会失败
    expect(coerceTelemetryValue('struct', { text: 'x'.repeat(400) })?.strValue?.length).toBe(256);
  });
});

describe('telemetryTableName', () => {
  it('生成安全的设备属性子表名', () => {
    expect(telemetryTableName('2c948dc8188ac33a', 'temperature')).toBe(
      't_2c948dc8188ac33a_temperature',
    );
    expect(telemetryTableName('dev-1', 'temp.value')).toBe('t_dev_1_temp_value');
    expect(telemetryTableName('dev-1', '温度').startsWith('t_dev_1_')).toBe(true);
  });
});

describe('TDengine SQL 构建', () => {
  it('建表语句使用非保留字列名 val', () => {
    const statements = buildSchemaStatements();
    const telemetry = statements.find((sql) => sql.includes('.telemetry '))!;
    expect(telemetry).toContain('val DOUBLE');
    expect(telemetry).not.toContain('value DOUBLE');
  });

  it('写入语句指向子表并带 TAGS', () => {
    const { statements, written } = buildTelemetryInsertStatements([
      {
        deviceId: 'aabbccdd00112233',
        productKey: 'PKTEST123456',
        identifier: 'temperature',
        dataType: 'double',
        ts: 1765000000000,
        rawValue: 25.5,
      },
    ]);
    expect(written).toBe(1);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('INSERT INTO iotbase.t_aabbccdd00112233_temperature USING');
    expect(statements[0]).toContain('TAGS');
  });

  it('事件写入使用 device_event 超级表', () => {
    const sql = buildEventInsertStatement({
      deviceId: 'aabbccdd00112233',
      productKey: 'PKTEST123456',
      eventId: 'high_temperature',
      level: 'warn',
      ts: 1765000000000,
      payload: { temperature: 91 },
    });
    expect(sql).toContain('USING iotbase.device_event');
    expect(sql).toContain('high_temperature');
  });

  it('事件历史查询按设备/事件标签过滤并按时间倒序分页', () => {
    const query = {
      deviceId: 'aabbccdd00112233',
      eventId: 'overheat',
      startTime: 1764988800000,
      endTime: 1765075199000,
      offset: 20,
      limit: 10,
    };
    const sql = buildEventQuerySql(query);
    expect(sql).toContain("device_id = 'aabbccdd00112233'");
    expect(sql).toContain("event_id = 'overheat'");
    expect(sql).toContain('ORDER BY ts DESC');
    expect(sql).toContain('LIMIT 20, 10');

    const count = buildEventCountSql(query);
    expect(count).toContain('COUNT(*) AS total');
    expect(count).toContain("event_id = 'overheat'");
  });

  it('聚合查询使用 AVG(val) 与 _wstart，非法区间回退到原始查询', () => {
    const query = {
      deviceId: 'aabbccdd00112233',
      productKey: 'PKTEST123456',
      identifier: 'temperature',
      name: '温度',
      dataType: 'double',
      unit: '℃',
      startTime: 1764988800000,
      endTime: 1765075199000,
    };
    const aggregated = buildSeriesSql({ ...query, interval: '1m', aggregate: 'avg' });
    expect(aggregated).toContain('_wstart AS ts');
    expect(aggregated).toContain('AVG(val) AS val');
    expect(aggregated).toContain('INTERVAL(1m)');

    const invalid = buildSeriesSql({ ...query, interval: '1x; DROP', aggregate: 'avg' });
    expect(invalid).not.toContain('INTERVAL');
    expect(invalid).toContain('SELECT ts, val, str_value');
  });
});
