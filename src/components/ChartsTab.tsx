import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AggregationMode, SheetDataset } from '../types';
import {
  aggregateChartData,
  formatCompactNumber,
  formatNumber,
  pickBestCategoryColumn,
} from '../utils/spreadsheet';

interface ChartsTabProps {
  dataset: SheetDataset;
  isDark: boolean;
}

type ChartType = 'bar' | 'line' | 'area';

function pickDefaultXColumn(dataset: SheetDataset): number {
  const best = pickBestCategoryColumn(dataset);
  return best ? best.index : 0;
}

function pickDefaultYColumn(dataset: SheetDataset): number | null {
  const numeric = dataset.columns.find((c) => c.type === 'number');
  return numeric ? numeric.index : null;
}

export function ChartsTab({ dataset, isDark }: ChartsTabProps) {
  const numericColumns = useMemo(
    () => dataset.columns.filter((c) => c.type === 'number'),
    [dataset]
  );

  const [xColIndex, setXColIndex] = useState<number>(() => pickDefaultXColumn(dataset));
  const [yColIndex, setYColIndex] = useState<number | null>(() => pickDefaultYColumn(dataset));
  const [aggMode, setAggMode] = useState<AggregationMode>(() =>
    numericColumns.length > 0 ? 'sum' : 'count'
  );
  const [chartType, setChartType] = useState<ChartType>('bar');

  // Re-initialize selectors cleanly when switching sheets or workbooks
  useEffect(() => {
    setXColIndex(pickDefaultXColumn(dataset));
    const defaultY = pickDefaultYColumn(dataset);
    setYColIndex(defaultY);
    setAggMode(defaultY !== null ? 'sum' : 'count');
  }, [dataset]);

  const effectiveMode: AggregationMode = yColIndex === null ? 'count' : aggMode;

  const chartData = useMemo(
    () => aggregateChartData(dataset, xColIndex, yColIndex, effectiveMode, 12),
    [dataset, xColIndex, yColIndex, effectiveMode]
  );

  const xColName = dataset.headers[xColIndex] ?? 'Category';
  const yColName = yColIndex !== null ? dataset.headers[yColIndex] : 'Row count';
  const metricLabel =
    effectiveMode === 'count'
      ? 'Row count'
      : effectiveMode === 'avg'
        ? `Average ${yColName}`
        : `Total ${yColName}`;

  const strokeColor = isDark ? '#3b82f6' : '#1d4ed8';
  const fillColor = isDark ? '#3b82f6' : '#1d4ed8';
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const axisTextColor = isDark ? '#94a3b8' : '#475569';
  const tooltipBg = isDark ? '#0f172a' : '#ffffff';
  const tooltipBorder = isDark ? '#334155' : '#cbd5e1';
  const tooltipText = isDark ? '#f1f5f9' : '#0f172a';

  return (
    <div className="space-y-6">
      {/* Controls bar */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div className="space-y-1.5">
            <label htmlFor="chartXSelect" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Group by (X-axis)
            </label>
            <select
              id="chartXSelect"
              value={xColIndex}
              onChange={(event) => setXColIndex(Number(event.target.value))}
              className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-8 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {dataset.columns.map((col) => (
                <option key={col.index} value={col.index}>
                  {col.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="chartYSelect" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Value (Y-axis)
            </label>
            <select
              id="chartYSelect"
              value={yColIndex === null ? 'count' : String(yColIndex)}
              onChange={(event) => {
                const raw = event.target.value;
                if (raw === 'count') {
                  setYColIndex(null);
                  setAggMode('count');
                } else {
                  setYColIndex(Number(raw));
                  if (aggMode === 'count') setAggMode('sum');
                }
              }}
              className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-8 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {numericColumns.map((col) => (
                <option key={col.index} value={col.index}>
                  {col.name}
                </option>
              ))}
              <option value="count">Row count</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Aggregation
            </span>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 h-10">
              {(['sum', 'avg', 'count'] as AggregationMode[]).map((mode) => {
                const disabled = mode !== 'count' && yColIndex === null;
                const active = effectiveMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    disabled={disabled}
                    onClick={() => setAggMode(mode)}
                    className={`flex-1 h-8 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {mode === 'sum' ? 'Sum' : mode === 'avg' ? 'Average' : 'Count'}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Chart type
            </span>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 h-10">
              {(['bar', 'line', 'area'] as ChartType[]).map((type) => {
                const active = chartType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setChartType(type)}
                    className={`flex-1 h-8 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {type === 'bar' ? 'Bar' : type === 'line' ? 'Line' : 'Area'}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Chart viewport */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {metricLabel} by {xColName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Showing top {chartData.length} groups across {formatNumber(dataset.summary.totalRows, 0)} rows
            </p>
          </div>
        </div>

        {chartData.length === 0 ? (
          <div className="h-[340px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            No chartable data available for this column combination.
          </div>
        ) : (
          <div className="h-[360px] w-full" data-testid="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'bar' ? (
                <BarChart data={chartData} margin={{ top: 10, right: 16, left: 4, bottom: 32 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: axisTextColor, fontSize: 12 }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                    interval={0}
                    angle={chartData.length > 6 ? -28 : 0}
                    textAnchor={chartData.length > 6 ? 'end' : 'middle'}
                    height={chartData.length > 6 ? 56 : 32}
                  />
                  <YAxis
                    tick={{ fill: axisTextColor, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCompactNumber(Number(v))}
                    width={64}
                  />
                  <Tooltip
                    formatter={(val) => [formatNumber(Number(val ?? 0), 2), metricLabel]}
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: '8px',
                      color: tooltipText,
                      fontSize: '13px',
                    }}
                  />
                  <Bar dataKey="value" fill={fillColor} radius={[4, 4, 0, 0]} maxBarSize={56} />
                </BarChart>
              ) : chartType === 'line' ? (
                <LineChart data={chartData} margin={{ top: 10, right: 16, left: 4, bottom: 32 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: axisTextColor, fontSize: 12 }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                    interval={0}
                    angle={chartData.length > 6 ? -28 : 0}
                    textAnchor={chartData.length > 6 ? 'end' : 'middle'}
                    height={chartData.length > 6 ? 56 : 32}
                  />
                  <YAxis
                    tick={{ fill: axisTextColor, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCompactNumber(Number(v))}
                    width={64}
                  />
                  <Tooltip
                    formatter={(val) => [formatNumber(Number(val ?? 0), 2), metricLabel]}
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: '8px',
                      color: tooltipText,
                      fontSize: '13px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke={strokeColor}
                    strokeWidth={2.25}
                    dot={{ r: 3.5, fill: strokeColor }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              ) : (
                <AreaChart data={chartData} margin={{ top: 10, right: 16, left: 4, bottom: 32 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: axisTextColor, fontSize: 12 }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                    interval={0}
                    angle={chartData.length > 6 ? -28 : 0}
                    textAnchor={chartData.length > 6 ? 'end' : 'middle'}
                    height={chartData.length > 6 ? 56 : 32}
                  />
                  <YAxis
                    tick={{ fill: axisTextColor, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCompactNumber(Number(v))}
                    width={64}
                  />
                  <Tooltip
                    formatter={(val) => [formatNumber(Number(val ?? 0), 2), metricLabel]}
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: '8px',
                      color: tooltipText,
                      fontSize: '13px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke={strokeColor}
                    fill={fillColor}
                    fillOpacity={isDark ? 0.22 : 0.14}
                    strokeWidth={2.25}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}
