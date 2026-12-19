// Raw exports, one shape per plant system. IDs deliberately differ between systems.

export type DefectType = "crack" | "low_hardness" | "dimensional" | "surface";
export const DEFECT_TYPES: DefectType[] = ["crack", "low_hardness", "dimensional", "surface"];
export const DEFECT_LABEL: Record<DefectType, string> = {
  crack: "Cracks",
  low_hardness: "Low hardness",
  dimensional: "Out of tolerance",
  surface: "Surface marks",
};

/** ERP / stores: steel bar lots. */
export interface ErpLot {
  lot: string; // "RM/24/0417"
  supplier: string;
  grade: string;
  heat: string; // mill heat number "HT-58213"
  received: string; // "2026-11-02"
  C: number;
  Mn: number;
  Cr: number;
  S: number;
}

/** Furnace SCADA: heat-treatment runs. */
export interface ScadaRun {
  run: string; // "F2-1123"
  furnace: string; // "F2"
  start: number; // epoch seconds
  duration_min: number;
  carb_setpoint: number;
  carb_avg: number;
  quench_oil_c: number;
  temper_c: number;
  shift: string;
  operator: string;
  loads: string[]; // ["b117", "b118"]
}

/** MES: machining and assembly batches. */
export interface MesBatch {
  batch: string; // "B-0117"
  part: string;
  material: string; // "RM-24-417"
  furnace_run: string; // "F2/1123" (empty for rework)
  line: string;
  machine: string;
  torque_tool: string;
  shift: string;
  operator: string;
  start: string; // "16-11-2026 22:41" (IST, dd-mm-yyyy)
  units: number;
}

/** LIMS: final quality inspection. */
export interface LimsResult {
  sample_ref: string; // "QC-117"
  batch_no: number; // 117
  inspected: number;
  crack: number;
  low_hardness: number;
  dimensional: number;
  surface: number;
  hrc_avg: number;
}

/** Maintenance / event log (CMMS). */
export interface CmmsEvent {
  id: string;
  date: string; // "2026-11-20"
  asset: string;
  text: string;
}

export interface PlantExports {
  erp: ErpLot[];
  scada: ScadaRun[];
  mes: MesBatch[];
  lims: LimsResult[];
  cmms: CmmsEvent[];
}

export type SystemName = "ERP" | "SCADA" | "MES" | "LIMS" | "CMMS";

export interface SourceRef {
  system: SystemName;
  id: string; // the id exactly as it appears in that system
}

/** One batch after the cross-system join. */
export interface BatchRecord {
  key: number; // normalised batch number
  batch: string; // MES id
  day: number; // days since period start
  ts: number; // epoch ms
  units: number;
  defects: Record<DefectType, number>;
  hrc: number;
  furnace: string | null;
  run: string | null;
  carb_avg: number | null;
  quench_oil_c: number | null;
  supplier: string | null;
  lot: string | null;
  S: number | null;
  line: string;
  machine: string;
  torque_tool: string;
  shift: string;
  operator: string;
  refs: SourceRef[];
}

export interface JoinStats {
  systems: { name: SystemName; rows: number; idFormat: string }[];
  linked: number;
  orphans: { system: SystemName; id: string; reason: string }[];
}

export interface Candidate {
  id: string; // "furnace=F2"
  attr: string;
  value: string;
  label: string;
  stage: Stage;
  system: SystemName;
}

export type Stage = "Raw material" | "Heat treatment" | "Machining" | "People & time";
