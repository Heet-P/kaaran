// A wafer fab, seen through the systems that record it. IDs deliberately differ between systems.

export const CLASSES = ["Center", "Donut", "Edge-Loc", "Edge-Ring", "Local", "Random", "Scratch", "Near-full", "None"] as const;
export type WaferClass = (typeof CLASSES)[number];
export type Pattern = Exclude<WaferClass, "None">;
export const PATTERNS: Pattern[] = ["Edge-Ring", "Center", "Scratch", "Edge-Loc", "Local", "Donut", "Random", "Near-full"];

/** One real WM-811K wafer from public/data/wafers.json, decoded. */
export interface PoolWafer {
  index: number; // position in wafers.json / wafers.bin
  cls: WaferClass; // classifier's call
  conf: number; // 0..1
  yield: number; // 0..1, share of passing dies
  label: WaferClass | null; // WM-811K human label, if any
  source: string; // WM-811K lot name
  die: number;
}

/** MES: lot routing, one row per lot per step. */
export interface MesStep {
  lot: string; // "LT-24417"
  step: "LITHO" | "ETCH" | "CMP" | "WET";
  tool: string; // "SCN-2", "ETX-3", "CMP-1", "WET-2"
  chamber?: string; // etch chamber "ETX-3/C"
  consumable?: string; // pad lot / slurry lot
  operator: string;
  shift: string;
  track_in: string; // "17-11-2026 08:32" IST
}

/** FDC: equipment counters per run. */
export interface FdcRun {
  run: string; // "ETX3_20261117_0832"
  tool: string;
  rf_hours?: number; // since last chamber kit change
  pad_hours?: number; // since last pad change
  lots: string[]; // lot ids as FDC writes them: "lt24417"
}

/** Wafer sort (STDF-like): one row per wafer. */
export interface SortWafer {
  wafer_id: string; // "24417.W07"
  map: number; // index of the wafer map in wafers.bin
  source: string; // the real WM-811K lot this wafer comes from
  pattern: WaferClass; // classifier output
  confidence: number;
  yield: number;
  label: WaferClass | null; // WM-811K human label, if the dataset has one
}

export interface CmmsEvent {
  id: string;
  date: string; // ISO date
  asset: string;
  text: string;
}

export interface FabExports {
  mes: MesStep[];
  fdc: FdcRun[];
  sort: SortWafer[];
  cmms: CmmsEvent[];
}

export type SystemName = "MES" | "FDC" | "SORT" | "CMMS";
export interface SourceRef {
  system: SystemName;
  id: string;
}

export type Stage = "Lithography" | "Etch" | "CMP" | "Handling & people";

/** One lot after the cross-system join. */
export interface LotRecord {
  key: number;
  lot: string; // MES id
  name: string; // WM-811K lot name
  wafers: number[]; // PoolWafer.index of each wafer, in slot order
  day: number;
  ts: number;
  units: number; // wafers
  defects: Record<Pattern, number>; // wafers classified as each pattern
  yield: number; // mean die yield
  scanner: string;
  etch: string; // chamber, e.g. "ETX-3/C"
  cmp: string;
  pad: string; // pad lot
  slurry: string; // slurry lot
  wet: string;
  shift: string;
  operator: string;
  rf_hours: number | null;
  pad_hours: number | null;
  refs: SourceRef[];
}

export interface Candidate {
  id: string; // "etch=ETX-3/C"
  attr: string;
  value: string;
  label: string;
  stage: Stage;
  system: SystemName;
}

export interface JoinStats {
  systems: { name: SystemName; rows: number; idFormat: string }[];
  linked: number;
  orphans: { system: SystemName; id: string; reason: string }[];
}
