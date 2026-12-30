import * as XLSX from 'xlsx';
import type { WorkbookState } from '../types';
import { buildSheetDataset } from './spreadsheet';

const SUPPORTED_EXTENSIONS = new Set(['xlsx', 'xls', 'csv']);
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

export async function parseWorkbookFile(file: File): Promise<WorkbookState> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new Error('Unsupported file format. Please upload an .xlsx, .xls, or .csv file.');
  }

  if (file.size === 0) {
    throw new Error('This file appears to be empty. Please upload a file with data.');
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('File exceeds the 15 MB size limit. Please upload a smaller spreadsheet.');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    raw: false,
  });

  if (!workbook.SheetNames.length) {
    throw new Error('No worksheets were found inside this file.');
  }

  const sheets = workbook.SheetNames.map((sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    return buildSheetDataset(sheetName, rows);
  }).filter((sheet) => sheet.headers.length > 0);

  if (sheets.length === 0) {
    throw new Error('No usable headers or rows were found in this spreadsheet.');
  }

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    isSample: false,
    sheets,
    activeSheetIndex: 0,
  };
}
