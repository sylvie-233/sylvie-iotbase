import { describe, expect, it } from 'vitest';
import type { RuleGraph } from '@iotbase/types';
import {
  buildRuleDag,
  defaultRuleDagEdges,
  validateRuleDag,
} from '../../src/services/rule-engine.js';

function graph(edges: Array<{ source: string; target: string; sourceHandle?: string }>, dag = true): RuleGraph {
  const ids = new Set<string>(['trigger']);
  for (const edge of edges) {
    ids.add(edge.source);
    ids.add(edge.target);
  }
  return {
    dag,
    nodes: [...ids].map((id) => ({
      id,
      type: id === 'trigger' ? 'trigger' : id.startsWith('condition-') ? 'condition' : 'action',
      position: { x: 0, y: 0 },
    })),
    edges: edges.map((edge, index) => ({
      id: `e-${index}`,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle ?? null,
    })),
  };
}

describe('rule dag', () => {
  it('AND 默认连线串行条件并串联动作', () => {
    const edges = defaultRuleDagEdges(2, 2, 'AND');
    expect(edges.map((edge) => `${edge.source}>${edge.target}:${edge.sourceHandle ?? '-'}`)).toEqual([
      'trigger>condition-0:-',
      'condition-0>condition-1:true',
      'condition-1>action-0:true',
      'action-0>action-1:-',
    ]);
  });

  it('OR 默认连线从触发节点并行分发条件，动作只串联一次', () => {
    const edges = defaultRuleDagEdges(2, 2, 'OR');
    expect(edges.map((edge) => `${edge.source}>${edge.target}:${edge.sourceHandle ?? '-'}`)).toEqual([
      'trigger>condition-0:-',
      'condition-0>action-0:true',
      'trigger>condition-1:-',
      'condition-1>action-0:true',
      'action-0>action-1:-',
    ]);
  });

  it('解析条件/动作节点并保留 true/false 出口', () => {
    const result = buildRuleDag(
      graph([
        { source: 'trigger', target: 'condition-0' },
        { source: 'condition-0', target: 'action-0', sourceHandle: 'true' },
        { source: 'condition-0', target: 'action-1', sourceHandle: 'false' },
      ]),
    );
    expect(result.error).toBeNull();
    expect(result.dag?.triggerId).toBe('trigger');
    expect(result.dag?.outgoing.get('condition-0')).toEqual([
      { target: 'action-0', handle: 'true' },
      { target: 'action-1', handle: 'false' },
    ]);
  });

  it('拒绝环、未知节点、重复节点与多触发节点', () => {
    expect(
      buildRuleDag(
        graph([
          { source: 'trigger', target: 'condition-0' },
          { source: 'condition-0', target: 'action-0', sourceHandle: 'true' },
          { source: 'action-0', target: 'condition-0' },
        ]),
      ).error,
    ).toContain('环');
    const unknownEdge: RuleGraph = {
      dag: true,
      nodes: [{ id: 'trigger', type: 'trigger', position: { x: 0, y: 0 } }],
      edges: [{ id: 'e-unknown', source: 'trigger', target: 'action-0' }],
    };
    expect(buildRuleDag(unknownEdge).error).toContain('不存在');
    const duplicated: RuleGraph = {
      dag: true,
      nodes: [
        { id: 'trigger', type: 'trigger', position: { x: 0, y: 0 } },
        { id: 'trigger', type: 'trigger', position: { x: 0, y: 0 } },
      ],
      edges: [],
    };
    expect(buildRuleDag(duplicated).error).toContain('重复');
    const twoTriggers: RuleGraph = {
      dag: true,
      nodes: [
        { id: 'trigger', type: 'trigger', position: { x: 0, y: 0 } },
        { id: 'trigger-2', type: 'trigger', position: { x: 0, y: 0 } },
      ],
      edges: [],
    };
    expect(buildRuleDag(twoTriggers).error).toContain('一个触发节点');
  });

  it('旧 graph（dag 未标记）不参与 DAG 执行', () => {
    const legacy = graph([{ source: 'trigger', target: 'action-0' }], false);
    expect(buildRuleDag(legacy).dag).toBeNull();
    expect(validateRuleDag(legacy, 0, 1)).toBeNull();
  });

  it('保存时校验节点索引不超过条件/动作数量', () => {
    const dag = graph([
      { source: 'trigger', target: 'condition-1' },
      { source: 'condition-1', target: 'action-2', sourceHandle: 'true' },
    ]);
    expect(validateRuleDag(dag, 1, 3)).toContain('超出条件数量');
    expect(validateRuleDag(dag, 2, 2)).toContain('超出动作数量');
    expect(validateRuleDag(dag, 2, 3)).toBeNull();
  });
});
