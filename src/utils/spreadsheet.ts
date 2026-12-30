import type {
  AggregationMode,
  CellValue,
  ChartDataPoint,
  ColumnProfile,
  ColumnType,
  GroupSummary,
  SheetDataset,
  SortConfig,
} from '../types';

const BOOLEAN_MAP: Record<string, boolean> = {
  true: true,
  false: false,
  yes: true,
  no: false,
  y: true,
  n: false,
};

export function isEmptyCell(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string' && val.trim() === '') return true;
  return false;
}

export function parseBooleanValue(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(BOOLEAN_MAP, normalized)) {
      return BOOLEAN_MAP[normalized];
    }
  }
  return null;
}

export function parseNumericValue(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val !== 'string') return null;

  const trimmed = val.trim();
  if (!trimmed) return null;

  // Reject plain date-like strings such as 2026-01-15 or 12/05/2026
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(trimmed) || /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(trimmed)) {
    return null;
  }

  let negative = false;
  let cleaned = trimmed;

  // Accounting negatives e.g. (1,200.50)
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    negative = true;
    cleaned = cleaned.slice(1, -1).trim();
  }

  // Strip common currency symbols, commas, spaces, and trailing percent
  const hasPercent = cleaned.endsWith('%');
  cleaned = cleaned.replace(/[$€£₹,\s]/g, '');
  if (hasPercent) {
    cleaned = cleaned.slice(0, -1);
  }

  if (!cleaned || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) {
    return null;
  }

  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return negative ? -num : num;
}

export function parseDateTimestamp(val: unknown): number | null {
  if (val instanceof Date) {
    const t = val.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof val !== 'string') return null;

  const trimmed = val.trim();
  if (trimmed.length < 6) return null;

  // Require an explicit date separator so plain numbers or words aren't misread as dates
  const looksLikeDate =
    /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(trimmed) ||
    /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(trimmed) ||
    /^[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}$/.test(trimmed) ||
    /^\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}$/.test(trimmed);

  if (!looksLikeDate) return null;

  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeHeaders(rawHeaderRow: unknown[], columnCount: number): string[] {
  const seen = new Map<string, number>();
  const headers: string[] = [];

  for (let i = 0; i < columnCount; i++) {
    const raw = rawHeaderRow[i];
    const base = isEmptyCell(raw) ? `Column ${i + 1}` : String(raw).trim();
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    headers.push(count === 0 ? base : `${base} (${count + 1})`);
  }

  return headers;
}

function inferColumnType(values: unknown[]): ColumnType {
  const nonEmpty = values.filter((v) => !isEmptyCell(v));
  if (nonEmpty.length === 0) return 'text';

  let boolMatches = 0;
  let numMatches = 0;
  let dateMatches = 0;

  for (const val of nonEmpty) {
    if (parseBooleanValue(val) !== null) boolMatches++;
    if (parseNumericValue(val) !== null) numMatches++;
    if (parseDateTimestamp(val) !== null) dateMatches++;
  }

  const threshold = Math.max(1, Math.ceil(nonEmpty.length * 0.8));

  if (boolMatches >= threshold) return 'boolean';
  if (numMatches >= threshold) return 'number';
  if (dateMatches >= threshold) return 'date';
  return 'text';
}

function formatIsoDate(timestamp: number): string {
  const d = new Date(timestamp);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildSheetDataset(name: string, inputRows: unknown[][]): SheetDataset {
  const nonEmptyRows = inputRows.filter(
    (row) => Array.isArray(row) && row.some((cell) => !isEmptyCell(cell))
  );

  if (nonEmptyRows.length === 0) {
    return {
      name,
      headers: [],
      rows: [],
      rawRows: [],
      columns: [],
      summary: {
        totalRows: 0,
        totalColumns: 0,
        missingCells: 0,
        duplicateRows: 0,
        completenessRate: 100,
      },
    };
  }

  const rawHeaderRow = nonEmptyRows[0] ?? [];
  const dataRows = nonEmptyRows.slice(1);

  const columnCount = Math.max(
    rawHeaderRow.length,
    ...dataRows.map((row) => row.length)
  );

  const headers = normalizeHeaders(rawHeaderRow, columnCount);

  // Infer type per column using the raw values across the full sheet
  const columnTypes: ColumnType[] = [];
  for (let col = 0; col < columnCount; col++) {
    const colValues = dataRows.map((row) => row[col]);
    columnTypes.push(inferColumnType(colValues));
  }

  // Clean and normalize all cell values
  const cleanedRows: CellValue[][] = [];
  const normalizedRawRows: (string | number | boolean | null)[][] = [];
  const seenRowSignatures = new Set<string>();
  let duplicateRows = 0;
  let missingCells = 0;

  for (const rawRow of dataRows) {
    const cleanedRow: CellValue[] = [];
    const safeRawRow: (string | number | boolean | null)[] = [];

    for (let col = 0; col < columnCount; col++) {
      const val = rawRow[col];
      if (isEmptyCell(val)) {
        cleanedRow.push(null);
        safeRawRow.push(null);
        missingCells++;
        continue;
      }

      if (val instanceof Date) {
        const ts = val.getTime();
        const iso = Number.isFinite(ts) ? formatIsoDate(ts) : String(val);
        cleanedRow.push(iso);
        safeRawRow.push(iso);
        continue;
      }

      const rawCell: string | number | boolean =
        typeof val === 'number' || typeof val === 'boolean'
          ? val
          : String(val).trim();
      safeRawRow.push(rawCell);

      const type = columnTypes[col];
      if (type === 'boolean') {
        const b = parseBooleanValue(val);
        cleanedRow.push(b !== null ? b : String(val).trim());
      } else if (type === 'number') {
        const n = parseNumericValue(val);
        cleanedRow.push(n !== null ? n : String(val).trim());
      } else if (type === 'date') {
        const ts = parseDateTimestamp(val);
        cleanedRow.push(ts !== null ? formatIsoDate(ts) : String(val).trim());
      } else {
        cleanedRow.push(typeof val === 'string' ? val.trim() : String(val));
      }
    }

    const sig = JSON.stringify(cleanedRow);
    if (seenRowSignatures.has(sig)) {
      duplicateRows++;
    } else {
      seenRowSignatures.add(sig);
    }

    cleanedRows.push(cleanedRow);
    normalizedRawRows.push(safeRawRow);
  }

  // Profile each column
  const columns: ColumnProfile[] = headers.map((colName, colIdx) => {
    const type = columnTypes[colIdx];
    const freqMap = new Map<string, number>();
    let nonEmptyCount = 0;
    let colMissing = 0;

    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    let sum = 0;
    let numericCount = 0;

    for (const row of cleanedRows) {
      const val = row[colIdx];
      if (val === null || val === undefined || val === '') {
        colMissing++;
        continue;
      }

      nonEmptyCount++;
      const key = String(val);
      freqMap.set(key, (freqMap.get(key) ?? 0) + 1);

      if (type === 'number' && typeof val === 'number' && Number.isFinite(val)) {
        if (val < min) min = val;
        if (val > max) max = val;
        sum += val;
        numericCount++;
      }
    }

    const topValues = Array.from(freqMap.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 5)
      .map(([label, count]) => ({ label, count }));

    const profile: ColumnProfile = {
      index: colIdx,
      name: colName,
      type,
      nonEmptyCount,
      missingCount: colMissing,
      uniqueCount: freqMap.size,
      topValues,
    };

    if (type === 'number' && numericCount > 0) {
      profile.min = roundTo(min, 4);
      profile.max = roundTo(max, 4);
      profile.sum = roundTo(sum, 4);
      profile.avg = roundTo(sum / numericCount, 2);
    }

    return profile;
  });

  const totalCells = cleanedRows.length * columnCount;
  const completenessRate =
    totalCells === 0 ? 100 : roundTo(((totalCells - missingCells) / totalCells) * 100, 1);

  return {
    name,
    headers,
    rows: cleanedRows,
    rawRows: normalizedRawRows,
    columns,
    summary: {
      totalRows: cleanedRows.length,
      totalColumns: columnCount,
      missingCells,
      duplicateRows,
      completenessRate,
    },
  };
}

export function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function filterAndSortRows(
  dataset: SheetDataset,
  searchQuery: string,
  sortConfig: SortConfig | null
): CellValue[][] {
  const query = searchQuery.trim().toLowerCase();

  let result = query
    ? dataset.rows.filter((row) =>
        row.some((cell) => cell !== null && String(cell).toLowerCase().includes(query))
      )
    : dataset.rows.slice();

  if (sortConfig && sortConfig.columnIndex >= 0 && sortConfig.columnIndex < dataset.headers.length) {
    const { columnIndex, direction } = sortConfig;
    const colType = dataset.columns[columnIndex]?.type ?? 'text';
    const multiplier = direction === 'asc' ? 1 : -1;

    result.sort((rowA, rowB) => {
      const a = rowA[columnIndex];
      const b = rowB[columnIndex];

      // Push missing values to the bottom regardless of sort direction
      if (a === null && b === null) return 0;
      if (a === null) return 1;
      if (b === null) return -1;

      if (colType === 'number') {
        const na = typeof a === 'number' ? a : parseNumericValue(a);
        const nb = typeof b === 'number' ? b : parseNumericValue(b);
        if (na !== null && nb !== null) return (na - nb) * multiplier;
        if (na !== null) return -1 * multiplier;
        if (nb !== null) return 1 * multiplier;
      }

      if (colType === 'boolean') {
        const ba = typeof a === 'boolean' ? (a ? 1 : 0) : 0;
        const bb = typeof b === 'boolean' ? (b ? 1 : 0) : 0;
        return (ba - bb) * multiplier;
      }

      if (colType === 'date') {
        const da = parseDateTimestamp(String(a));
        const db = parseDateTimestamp(String(b));
        if (da !== null && db !== null) return (da - db) * multiplier;
      }

      return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }) * multiplier;
    });
  }

  return result;
}

export function paginateRows<T>(
  rows: T[],
  page: number,
  pageSize: number
): {
  items: T[];
  currentPage: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
} {
  const safePageSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(rows.length / safePageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (currentPage - 1) * safePageSize;
  const endIndex = Math.min(startIndex + safePageSize, rows.length);

  return {
    items: rows.slice(startIndex, endIndex),
    currentPage,
    totalPages,
    startIndex,
    endIndex,
  };
}

export function aggregateChartData(
  dataset: SheetDataset,
  xColIndex: number,
  yColIndex: number | null,
  mode: AggregationMode,
  maxGroups = 12
): ChartDataPoint[] {
  if (xColIndex < 0 || xColIndex >= dataset.headers.length) return [];

  const groups = new Map<string, { sum: number; count: number; numericCount: number }>();

  for (const row of dataset.rows) {
    const rawLabel = row[xColIndex];
    const label = rawLabel === null || rawLabel === '' ? '(Empty)' : String(rawLabel);

    let bucket = groups.get(label);
    if (!bucket) {
      bucket = { sum: 0, count: 0, numericCount: 0 };
      groups.set(label, bucket);
    }

    bucket.count++;

    if (mode !== 'count' && yColIndex !== null && yColIndex >= 0 && yColIndex < dataset.headers.length) {
      const yVal = row[yColIndex];
      const num = typeof yVal === 'number' ? yVal : parseNumericValue(yVal);
      if (num !== null) {
        bucket.sum += num;
        bucket.numericCount++;
      }
    }
  }

  const points: ChartDataPoint[] = Array.from(groups.entries()).map(([label, bucket]) => {
    let value = bucket.count;
    if (mode === 'sum') {
      value = roundTo(bucket.sum, 2);
    } else if (mode === 'avg') {
      value = bucket.numericCount > 0 ? roundTo(bucket.sum / bucket.numericCount, 2) : 0;
    }
    return { label, value, count: bucket.count };
  });

  const xType = dataset.columns[xColIndex]?.type ?? 'text';
  if (xType === 'date') {
    points.sort((a, b) => a.label.localeCompare(b.label));
  } else {
    points.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  }

  return points.slice(0, maxGroups);
}

function sanitizeCsvFormula(str: string): string {
  // Neutralize spreadsheet formula injection when exported CSV is reopened in Excel
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeCsvCell(value: CellValue): string {
  if (value === null || value === undefined) return '';
  const raw = typeof value === 'string' ? sanitizeCsvFormula(value) : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function serializeToSafeCsv(headers: string[], rows: CellValue[][]): string {
  const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];
  for (const row of rows) {
    lines.push(headers.map((_, idx) => escapeCsvCell(row[idx] ?? null)).join(','));
  }
  return lines.join('\r\n');
}

export function pickBestCategoryColumn(dataset: SheetDataset): ColumnProfile | null {
  if (dataset.columns.length === 0) return null;

  const repeating = dataset.columns.filter(
    (c) =>
      (c.type === 'text' || c.type === 'boolean' || c.type === 'date') &&
      c.uniqueCount >= 2 &&
      c.uniqueCount <= 25 &&
      c.uniqueCount < dataset.summary.totalRows
  );

  if (repeating.length > 0) {
    // Prefer text categories with a balanced group count (e.g., 3–12 groups like Department/Region)
    const scored = [...repeating].sort((a, b) => {
      const typeScoreA = a.type === 'text' ? 0 : 1;
      const typeScoreB = b.type === 'text' ? 0 : 1;
      if (typeScoreA !== typeScoreB) return typeScoreA - typeScoreB;
      const distA = Math.abs(a.uniqueCount - 7);
      const distB = Math.abs(b.uniqueCount - 7);
      return distA - distB;
    });
    return scored[0];
  }

  return (
    dataset.columns.find((c) => c.type !== 'number' && c.uniqueCount >= 2) ??
    dataset.columns.find((c) => c.type !== 'number') ??
    dataset.columns[0]
  );
}

export function computeGroupSummaries(
  dataset: SheetDataset,
  maxCategories = 2,
  maxGroups = 12
): GroupSummary[] {
  const numericCols = dataset.columns.filter((c) => c.type === 'number').slice(0, 6);
  if (numericCols.length === 0) return [];

  const categoryCols = dataset.columns
    .filter(
      (c) =>
        (c.type === 'text' || c.type === 'boolean') &&
        c.uniqueCount >= 2 &&
        c.uniqueCount <= 15 &&
        c.uniqueCount < dataset.summary.totalRows
    )
    .sort((a, b) => Math.abs(a.uniqueCount - 6) - Math.abs(b.uniqueCount - 6))
    .slice(0, maxCategories);

  return categoryCols.map((catCol) => {
    const groupMap = new Map<
      string,
      {
        count: number;
        sums: Record<string, number>;
        counts: Record<string, number>;
        maxes: Record<string, number>;
      }
    >();

    for (const row of dataset.rows) {
      const rawLabel = row[catCol.index];
      const label = rawLabel === null || rawLabel === '' ? '(Empty)' : String(rawLabel);

      let entry = groupMap.get(label);
      if (!entry) {
        entry = { count: 0, sums: {}, counts: {}, maxes: {} };
        groupMap.set(label, entry);
      }
      entry.count++;

      for (const numCol of numericCols) {
        const val = row[numCol.index];
        const num = typeof val === 'number' ? val : parseNumericValue(val);
        if (num === null) continue;
        entry.sums[numCol.name] = (entry.sums[numCol.name] ?? 0) + num;
        entry.counts[numCol.name] = (entry.counts[numCol.name] ?? 0) + 1;
        entry.maxes[numCol.name] =
          entry.maxes[numCol.name] === undefined ? num : Math.max(entry.maxes[numCol.name], num);
      }
    }

    const groups = Array.from(groupMap.entries())
      .map(([label, entry]) => {
        const metrics: Record<string, { sum: number; avg: number; max: number }> = {};
        for (const numCol of numericCols) {
          const c = entry.counts[numCol.name] ?? 0;
          if (c > 0) {
            metrics[numCol.name] = {
              sum: roundTo(entry.sums[numCol.name], 2),
              avg: roundTo(entry.sums[numCol.name] / c, 2),
              max: roundTo(entry.maxes[numCol.name], 2),
            };
          }
        }
        return { label, count: entry.count, metrics };
      })
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .slice(0, maxGroups);

    return { groupBy: catCol.name, groups };
  });
}

export function formatNumber(value: number, maxDecimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: maxDecimals,
  }).format(value);
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1_000_000) {
    return `${roundTo(value / 1_000_000, 2)}M`;
  }
  if (Math.abs(value) >= 10_000) {
    return `${roundTo(value / 1_000, 1)}K`;
  }
  return formatNumber(value, 2);
}

export function formatFileSize(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${roundTo(bytes / 1024, 1)} KB`;
  return `${roundTo(bytes / (1024 * 1024), 2)} MB`;
}

export function formatCellDisplay(value: CellValue, type: ColumnType): string {
  if (value === null || value === undefined || value === '') return '—';
  if (type === 'boolean' && typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (type === 'number' && typeof value === 'number') return formatNumber(value, 2);
  return String(value);
}
