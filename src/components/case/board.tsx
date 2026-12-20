"use client";

import { memo, useEffect, useMemo, useState } from "react";
import { ReactFlow, Handle, Position, Controls, type Node, type Edge, type NodeProps, type EdgeProps } from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import rough from "roughjs";
import { RoughBox, Mark, hashSeed } from "@/components/sketch/rough";
import type { FactorStat, Investigation } from "@/lib/fab/engine";
import type { CmmsEvent, Stage } from "@/lib/fab/types";
import { pct, prettyDay, demo } from "@/lib/fab/demo";
import { cn } from "@/lib/utils";

export type Status = "cause" | "thread" | "explained" | "suspect" | "clean";
const STAGES: Stage[] = ["Lithography", "Etch", "CMP", "Handling & people"];
const ORDER: Record<Status, number> = { thread: 0, cause: 1, explained: 2, suspect: 3, clean: 4 };

type FactorData = { stat: FactorStat; status: Status; note?: string; focus: boolean; selected: boolean };
type CaseData = { title: string; rate: string; extra: string };
type StageData = { label: string };

const dayOfISO = (iso: string) => Math.round((Date.parse(iso) - Date.parse(demo.start)) / 86400000);

export function statusMap(inv: Investigation) {
  const m = new Map<string, Status>();
  for (const f of inv.initial) if (f.p < inv.alpha && f.lift > 1.5) m.set(f.candidate.id, "suspect");
  for (const f of inv.findings) {
    for (const x of f.explainedAway) m.set(x.candidate.id, "explained");
  }
  for (const f of inv.findings) {
    for (const t of f.thread) m.set(t.candidate.id, "thread");
    m.set(f.factor.candidate.id, "cause");
  }
  return m;
}

function eventFor(stat: FactorStat, events: CmmsEvent[]) {
  const v = stat.candidate.value;
  return events.find((e) => e.asset === v || (v.length > 3 && e.text.includes(v)));
}

const FactorNode = memo(function FactorNode({ data }: NodeProps<Node<FactorData>>) {
  const { stat, status, note, focus, selected } = data;
  const strong = status === "cause" || status === "thread";
  return (
    <div className={cn("w-[230px] cursor-pointer select-none", status === "clean" && "opacity-70")}>
      <Handle type="target" position={Position.Left} id="l" className="!opacity-0" />
      <Handle type="target" position={Position.Top} id="t" className="!opacity-0" />
      <RoughBox
        seed={stat.candidate.id}
        className="press px-3.5 py-2.5"
        fill={status === "cause" ? "wash" : "sheet"}
        stroke={strong || focus || selected ? "mag" : status === "clean" ? "rule" : status === "explained" ? "soft" : "ink"}
        strokeWidth={status === "cause" || selected ? 2.2 : 1.5}
        shadow={status === "cause" ? "mag" : undefined}
      >
        <div className="font-hand text-[15px] font-semibold leading-tight">
          {status === "explained" ? (
            <Mark type="strike-through" color="soft" strokeWidth={1.6}>
              {stat.candidate.label}
            </Mark>
          ) : (
            stat.candidate.label
          )}
        </div>
        <div className="mt-1 flex items-center gap-2 font-mono text-[11.5px] text-soft tabular-nums">
          {status === "cause" ? (
            <Mark type="circle" padding={4} strokeWidth={2} delay={400}>
              <span className="font-semibold text-ink">{stat.lift.toFixed(1)}×</span>
            </Mark>
          ) : (
            <span className={cn(stat.lift > 1.5 && "text-ink font-semibold")}>{stat.lift.toFixed(1)}×</span>
          )}
          <span>· {stat.batches} lots · {pct(stat.rate)}</span>
        </div>
        {note && <div className="mt-1 font-note text-[14px] leading-tight text-magt">{note}</div>}
      </RoughBox>
      <Handle type="source" position={Position.Right} id="r" className="!opacity-0" />
      <Handle type="source" position={Position.Bottom} id="b" className="!opacity-0" />
    </div>
  );
});

const CaseNode = memo(function CaseNode({ data }: NodeProps<Node<CaseData>>) {
  return (
    <div className="w-[220px]">
      <Handle type="target" position={Position.Left} id="l" className="!opacity-0" />
      <RoughBox seed="case-node" className="px-4 py-3.5" fill="ink" stroke="ink" shadow="mag">
        <div className="font-note text-[14px] text-paper/80">the case</div>
        <div className="font-hand text-[19px] font-bold leading-tight text-paper">{data.title}</div>
        <div className="mt-1.5 font-mono text-[12px] text-paper/80 tabular-nums">{data.rate} · {data.extra}</div>
      </RoughBox>
    </div>
  );
});

const StageNode = memo(function StageNode({ data }: NodeProps<Node<StageData>>) {
  return <div className="w-[230px] font-note text-[18px] text-soft">{data.label} ↓</div>;
});

type ThreadData = { status: Status; len: number };
const ThreadEdge = memo(function ThreadEdge({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<Edge<ThreadData>>) {
  const paths = useMemo(() => {
    const g = rough.generator();
    const mx = (sourceX + targetX) / 2;
    const my = (sourceY + targetY) / 2 + (Math.abs(targetX - sourceX) > 40 ? 18 : 0);
    const status = data?.status ?? "suspect";
    const d = g.curve(
      [
        [sourceX, sourceY],
        [mx, my],
        [targetX, targetY],
      ],
      { seed: hashSeed(id), roughness: 0.9, bowing: 2, strokeWidth: status === "cause" ? 2.6 : status === "thread" ? 2 : 1.3 },
    );
    return g.toPaths(d);
  }, [id, sourceX, sourceY, targetX, targetY, data?.status]);
  const status = data?.status ?? "suspect";
  const color = status === "cause" || status === "thread" ? "var(--mag)" : status === "explained" ? "var(--soft)" : "var(--ink)";
  return (
    <g className={cn((status === "cause" || status === "thread") && "thread-draw")} style={{ ["--len" as string]: data?.len ?? 900 }}>
      {paths.map((p, i) => (
        <path key={i} d={p.d} fill="none" style={{ stroke: color }} strokeWidth={p.strokeWidth} strokeDasharray={status === "explained" ? "6 6" : undefined} strokeLinecap="round" opacity={status === "suspect" ? 0.55 : 1} />
      ))}
    </g>
  );
});

const nodeTypes = { factor: FactorNode, case: CaseNode, stage: StageNode };
const edgeTypes = { thread: ThreadEdge };

export function EvidenceBoard({ inv, focus, selected, onSelect }: { inv: Investigation; focus: string[]; selected: string | null; onSelect: (id: string | null) => void }) {
  // on touch screens a drag should scroll the page, not pan the board
  const [coarse, setCoarse] = useState(false);
  useEffect(() => setCoarse(matchMedia("(pointer: coarse)").matches), []);
  const { nodes, edges } = useMemo(() => {
    const status = statusMap(inv);
    const events = demo.scenario.exports.cmms;
    const byStage = new Map<Stage, FactorStat[]>();
    for (const f of inv.initial) {
      const st = status.get(f.candidate.id) ?? "clean";
      const a = f.candidate.attr;
      const hasEvent = !!eventFor(f, events);
      const always = a === "scanner" || a === "cmp" || a === "etch_tool" || a === "shift";
      // Consumable lots, chambers and operators only earn a note when they are part of a cause or were explicitly cleared.
      if ((a === "pad" || a === "slurry" || a === "operator" || a === "etch") && st !== "cause" && st !== "thread" && st !== "explained" && !(a === "etch" && hasEvent)) continue;
      if (st === "clean" && !always && !hasEvent) continue;
      const list = byStage.get(f.candidate.stage) ?? [];
      list.push(f);
      byStage.set(f.candidate.stage, list);
    }
    const nodes: Node[] = [];
    const edges: Edge[] = [];
    const COLW = 280;
    const ROWH = 100;
    let maxRows = 0;
    STAGES.forEach((stage, col) => {
      const list = (byStage.get(stage) ?? [])
        .sort((a, b) => ORDER[status.get(a.candidate.id) ?? "clean"] - ORDER[status.get(b.candidate.id) ?? "clean"] || b.lift - a.lift)
        .slice(0, 5);
      maxRows = Math.max(maxRows, list.length);
      nodes.push({ id: `stage-${col}`, type: "stage", position: { x: col * COLW, y: -46 }, data: { label: stage }, selectable: false, draggable: false });
      list.forEach((f, row) => {
        const st = status.get(f.candidate.id) ?? "clean";
        const ev = eventFor(f, events);
        let note: string | undefined;
        if (st === "explained") note = "explained away by the real cause";
        else if (ev) note = `${prettyDay(dayOfISO(ev.date))}: ${ev.text.length > 52 ? ev.text.slice(0, 50) + "…" : ev.text}`;
        nodes.push({
          id: f.candidate.id,
          type: "factor",
          position: { x: col * COLW, y: row * ROWH + (col % 2) * 14 },
          data: { stat: f, status: st, note, focus: focus.includes(f.candidate.id), selected: selected === f.candidate.id } satisfies FactorData,
        });
      });
    });
    const caseY = Math.max(0, ((maxRows - 1) * ROWH) / 2 - 10);
    nodes.push({
      id: "case",
      type: "case",
      position: { x: STAGES.length * COLW + 40, y: caseY },
      data: { title: inv.defect, rate: `${pct(inv.rate)} of wafers`, extra: `${inv.defects.toLocaleString("en-IN")} wafers` } satisfies CaseData,
      draggable: false,
    });
    const ids = new Set(nodes.map((n) => n.id));
    for (const n of nodes) {
      if (n.type !== "factor") continue;
      const st = (n.data as FactorData).status;
      if (st === "clean" || st === "thread") continue;
      edges.push({ id: `e-${n.id}`, source: n.id, sourceHandle: "r", target: "case", targetHandle: "l", type: "thread", data: { status: st, len: 1400 } });
    }
    for (const f of inv.findings) {
      for (const t of f.thread) {
        if (!ids.has(t.candidate.id) || !ids.has(f.factor.candidate.id)) continue;
        const sameCol = t.candidate.stage === f.factor.candidate.stage;
        edges.push({ id: `t-${t.candidate.id}-${f.factor.candidate.id}`, source: t.candidate.id, sourceHandle: sameCol ? "b" : "r", target: f.factor.candidate.id, targetHandle: sameCol ? "t" : "l", type: "thread", data: { status: "thread", len: 300 } });
      }
    }
    return { nodes, edges };
  }, [inv, focus, selected]);

  return (
    <div className="h-full w-full">
      <ReactFlow
        key={inv.defect}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        fitViewOptions={{ padding: 0.12 }}
        minZoom={0.3}
        maxZoom={1.6}
        // the wheel and touch-swipes scroll the page; zoom with the + / − buttons or a pinch
        zoomOnScroll={false}
        panOnScroll={false}
        preventScrolling={false}
        zoomOnDoubleClick={false}
        panOnDrag={!coarse}
        nodesDraggable={!coarse}
        nodesConnectable={false}
        proOptions={{ hideAttribution: true }}
        onNodeClick={(_, n) => n.type === "factor" && onSelect(n.id === selected ? null : n.id)}
        onPaneClick={() => onSelect(null)}
      >
        <Controls showInteractive={false} position="bottom-right" orientation="horizontal" className="[&_button]:!bg-sheet [&_button]:!border-rule [&_button]:!text-ink [&_svg]:!fill-current" />
      </ReactFlow>
    </div>
  );
}
