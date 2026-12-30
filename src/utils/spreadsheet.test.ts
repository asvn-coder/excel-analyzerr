import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateChartData,
  buildSheetDataset,
  computeGroupSummaries,
  filterAndSortRows,
  paginateRows,
  parseBooleanValue,
  parseDateTimestamp,
  parseNumericValue,
  pickBestCategoryColumn,
  serializeToSafeCsv,
} from './spreadsheet';

test('parseNumericValue handles plain, currency, commas, percentages, and accounting negatives', () => {
  assert.equal(parseNumericValue(42), 42);
  assert.equal(parseNumericValue('1,250.50'), 1250.5);
  assert.equal(parseNumericValue('$95,000'), 95000);
  assert.equal(parseNumericValue('₹45,000'), 45000);
  assert.equal(parseNumericValue('(1,200)'), -1200);
  assert.equal(parseNumericValue('18.5%'), 18.5);
  assert.equal(parseNumericValue('2026-03-14'), null);
  assert.equal(parseNumericValue('Engineering'), null);
  assert.equal(parseNumericValue(''), null);
});

test('parseBooleanValue maps yes/no/true/false variants cleanly', () => {
  assert.equal(parseBooleanValue(true), true);
  assert.equal(parseBooleanValue('YES'), true);
  assert.equal(parseBooleanValue(' y '), true);
  assert.equal(parseBooleanValue('No'), false);
  assert.equal(parseBooleanValue('false'), false);
  assert.equal(parseBooleanValue('maybe'), null);
});

test('parseDateTimestamp accepts formatted dates and rejects non-dates', () => {
  assert.ok(parseDateTimestamp('2025-04-12') !== null);
  assert.ok(parseDateTimestamp('May 4, 2024') !== null);
  assert.equal(parseDateTimestamp('12345'), null);
  assert.equal(parseDateTimestamp('hello'), null);
});

test('buildSheetDataset infers types, cleans values, counts missing cells and duplicates', () => {
  const raw = [
    ['Name', 'Department', 'Salary', 'Active', 'Joined'],
    ['Aarav', 'Engineering', '$80,000', 'Yes', '2024-01-15'],
    ['Meera', 'Design', '$70,000', 'No', '2023-08-20'],
    ['Rohan', 'Engineering', '', 'y', '2024-06-01'],
    ['Meera', 'Design', '$70,000', 'No', '2023-08-20'], // duplicate
  ];

  const sheet = buildSheetDataset('Team', raw);
  assert.equal(sheet.summary.totalRows, 4);
  assert.equal(sheet.summary.totalColumns, 5);
  assert.equal(sheet.summary.missingCells, 1);
  assert.equal(sheet.summary.duplicateRows, 1);
  assert.equal(sheet.columns[2].type, 'number');
  assert.equal(sheet.columns[2].min, 70000);
  assert.equal(sheet.columns[2].max, 80000);
  assert.equal(sheet.columns[2].sum, 220000);
  assert.equal(sheet.columns[3].type, 'boolean');
  assert.equal(sheet.columns[4].type, 'date');
  assert.equal(sheet.rows[2][2], null);
  assert.equal(sheet.rows[0][3], true);
});

test('filterAndSortRows filters case-insensitively and sorts numerically with nulls last', () => {
  const sheet = buildSheetDataset('Staff', [
    ['Name', 'Salary'],
    ['Charlie', '90000'],
    ['Alice', '120000'],
    ['Bob', ''],
    ['Devon', '75000'],
  ]);

  const filtered = filterAndSortRows(sheet, 'ali', null);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0][0], 'Alice');

  const desc = filterAndSortRows(sheet, '', { columnIndex: 1, direction: 'desc' });
  assert.deepEqual(
    desc.map((r) => r[0]),
    ['Alice', 'Charlie', 'Devon', 'Bob']
  );

  const asc = filterAndSortRows(sheet, '', { columnIndex: 1, direction: 'asc' });
  assert.deepEqual(
    asc.map((r) => r[0]),
    ['Devon', 'Charlie', 'Alice', 'Bob']
  );
});

test('paginateRows clamps out-of-range page numbers safely', () => {
  const rows = Array.from({ length: 55 }, (_, i) => i + 1);
  const page1 = paginateRows(rows, 0, 25);
  assert.equal(page1.currentPage, 1);
  assert.equal(page1.totalPages, 3);
  assert.equal(page1.items.length, 25);

  const page3 = paginateRows(rows, 99, 25);
  assert.equal(page3.currentPage, 3);
  assert.equal(page3.items.length, 5);
  assert.equal(page3.startIndex, 50);
  assert.equal(page3.endIndex, 55);
});

test('aggregateChartData computes sum, avg, and count per category', () => {
  const sheet = buildSheetDataset('Sales', [
    ['Region', 'Revenue'],
    ['North', 100],
    ['South', 200],
    ['North', 300],
  ]);

  const sums = aggregateChartData(sheet, 0, 1, 'sum');
  assert.equal(sums[0].label, 'North');
  assert.equal(sums[0].value, 400);
  assert.equal(sums[1].label, 'South');
  assert.equal(sums[1].value, 200);

  const avgs = aggregateChartData(sheet, 0, 1, 'avg');
  assert.equal(avgs.find((p) => p.label === 'North')?.value, 200);

  const counts = aggregateChartData(sheet, 0, null, 'count');
  assert.equal(counts[0].label, 'North');
  assert.equal(counts[0].value, 2);
});

test('serializeToSafeCsv escapes quotes and neutralizes formula injection', () => {
  const csv = serializeToSafeCsv(
    ['Name', 'Formula', 'Note'],
    [['Aarav, K', '=SUM(A1:A2)', 'Said "hello"']]
  );
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'Name,Formula,Note');
  assert.equal(lines[1], '"Aarav, K",\'=SUM(A1:A2),"Said ""hello"""');
});

test('pickBestCategoryColumn prefers repeating text categories over unique IDs', () => {
  const sheet = buildSheetDataset('Team', [
    ['ID', 'Name', 'Department', 'Salary'],
    ['E-1', 'Alice', 'Engineering', 100],
    ['E-2', 'Bob', 'Engineering', 110],
    ['E-3', 'Carol', 'Sales', 90],
    ['E-4', 'Dave', 'Design', 95],
  ]);
  const picked = pickBestCategoryColumn(sheet);
  assert.equal(picked?.name, 'Department');
});

test('computeGroupSummaries computes exact sum, avg, and max per category across all rows', () => {
  const sheet = buildSheetDataset('Team', [
    ['Department', 'Salary', 'Bonus'],
    ['Engineering', 100000, 10000],
    ['Engineering', 140000, 18000],
    ['Sales', 80000, 15000],
    ['Sales', 90000, 20000],
  ]);

  const summaries = computeGroupSummaries(sheet, 1, 10);
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].groupBy, 'Department');
  const eng = summaries[0].groups.find((g) => g.label === 'Engineering');
  const sales = summaries[0].groups.find((g) => g.label === 'Sales');
  assert.equal(eng?.metrics.Salary.sum, 240000);
  assert.equal(eng?.metrics.Salary.max, 140000);
  assert.equal(eng?.metrics.Salary.avg, 120000);
  assert.equal(sales?.metrics.Bonus.sum, 35000);
  assert.equal(sales?.metrics.Bonus.max, 20000);
});
