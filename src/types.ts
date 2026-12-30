export type ColumnType = 'number' | 'boolean' | 'date' | 'text';

export type CellValue = string | number | boolean | null;

export type AggregationMode = 'sum' | 'avg' | 'count';

export type OutputFormat = 'auto' | 'bullets' | 'table' | 'paragraph' | 'numbered';

export type WorkspaceTab = 'overview' | 'data' | 'charts' | 'ai';

export interface TopValue {
  label: string;
  count: number;
}

export interface ColumnProfile {
  index: number;
  name: string;
  type: ColumnType;
  nonEmptyCount: number;
  missingCount: number;
  uniqueCount: number;
  min?: number;
  max?: number;
  sum?: number;
  avg?: number;
  topValues: TopValue[];
}

export interface DatasetSummary {
  totalRows: number;
  totalColumns: number;
  missingCells: number;
  duplicateRows: number;
  completenessRate: number;
}

export interface SheetDataset {
  name: string;
  headers: string[];
  rows: CellValue[][];
  rawRows: (string | number | boolean | null | undefined)[][];
  columns: ColumnProfile[];
  summary: DatasetSummary;
}

export interface WorkbookState {
  fileName: string;
  fileSizeBytes: number;
  isSample: boolean;
  sheets: SheetDataset[];
  activeSheetIndex: number;
}

export interface SortConfig {
  columnIndex: number;
  direction: 'asc' | 'desc';
}

export interface ChartDataPoint {
  label: string;
  value: number;
  count: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  format?: OutputFormat;
  createdAt: number;
  error?: boolean;
  streaming?: boolean;
  retryQuery?: string;
}

export interface GroupSummary {
  groupBy: string;
  groups: Array<{
    label: string;
    count: number;
    metrics: Record<string, { sum: number; avg: number; max: number }>;
  }>;
}

export interface AnalyzePayload {
  query: string;
  format: OutputFormat;
  fileName: string;
  sheetName: string;
  summary: DatasetSummary;
  columns: Array<{
    name: string;
    type: ColumnType;
    missingCount: number;
    uniqueCount: number;
    min?: number;
    max?: number;
    sum?: number;
    avg?: number;
    topValues: TopValue[];
  }>;
  groupSummaries?: GroupSummary[];
  headers: string[];
  sampleRows: CellValue[][];
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}
