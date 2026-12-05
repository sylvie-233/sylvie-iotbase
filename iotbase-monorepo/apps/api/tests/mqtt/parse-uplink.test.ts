import { describe, expect, it } from 'vitest';
import { parseUplinkMessage } from '../../src/mqtt/ingest.js';

const PK = 'ABCD1234EFGH';
const DEV = '2c948dc8188ac33a';

function buf(value: unknown): Buffer {
  return Buffer.from(JSON.stringify(value));
}

describe('parseUplinkMessage', () => {
  it('解析属性上报（params 包裹）', () => {
    const message = parseUplinkMessage(
      `iot/${PK}/${DEV}/thing/property/post`,
      buf({ id: 'm1', params: { temperature: 25.5 }, ts: 1700000000000 }),
    );
    expect(message?.kind).toBe('property');
    expect(message?.params).toEqual({ temperature: 25.5 });
    expect(message?.ts).toBe(1700000000000);
    expect(message?.requestId).toBe('m1');
  });

  it('解析属性上报（扁平报文，剔除元信息）', () => {
    const message = parseUplinkMessage(
      `iot/${PK}/${DEV}/thing/property/post`,
      buf({ temperature: 25.5, humidity: 60, method: 'report' }),
      1700000005000,
    );
    expect(message?.params).toEqual({ temperature: 25.5, humidity: 60 });
    expect(message?.ts).toBe(1700000005000);
  });

  it('秒级时间戳自动换算为毫秒', () => {
    const message = parseUplinkMessage(
      `iot/${PK}/${DEV}/thing/property/post`,
      buf({ params: { value: 1 }, ts: 1700000000 }),
    );
    expect(message?.ts).toBe(1700000000000);
  });

  it('解析事件上报', () => {
    const message = parseUplinkMessage(
      `iot/${PK}/${DEV}/thing/event/high_temperature/post`,
      buf({ params: { temperature: 92 } }),
    );
    expect(message?.kind).toBe('event');
    expect(message?.identifier).toBe('high_temperature');
    expect(message?.params).toEqual({ temperature: 92 });
  });

  it('解析服务应答', () => {
    const message = parseUplinkMessage(
      `iot/${PK}/${DEV}/thing/service/reboot/reply`,
      buf({ id: 'cmd-1', code: 200, data: { ok: true } }),
    );
    expect(message?.kind).toBe('service_reply');
    expect(message?.identifier).toBe('reboot');
    expect(message?.requestId).toBe('cmd-1');
    expect(message?.code).toBe(200);
    expect(message?.data).toEqual({ ok: true });
  });

  it('解析属性设置应答', () => {
    const message = parseUplinkMessage(
      `iot/${PK}/${DEV}/thing/property/set_reply`,
      buf({ id: 'set-1', code: 200 }),
    );
    expect(message?.kind).toBe('set_reply');
    expect(message?.requestId).toBe('set-1');
  });

  it('忽略平台自身的 post/reply 主题与非 JSON 报文', () => {
    expect(
      parseUplinkMessage(`iot/${PK}/${DEV}/thing/property/post/reply`, buf({ code: 0 }))?.kind,
    ).toBe('ignored');
    expect(parseUplinkMessage(`iot/${PK}/${DEV}/thing/property/post`, Buffer.from('not-json'))).toBeNull();
    expect(parseUplinkMessage('random/topic', buf({}))).toBeNull();
  });
});
