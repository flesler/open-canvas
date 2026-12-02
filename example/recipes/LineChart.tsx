/** Ejected cursor/canvas LineChart (@flesler/cursor-canvas-web 1.8.0). Web-only: a canvas importing it cannot use --formats cursor. */
import { type LineChartCurveType, AreaChart, LineChart as MantineLineChart } from '@mantine/charts'
import '@mantine/charts/styles.css'
import { type ChartTone, type LineChartProps, CHART_LEGEND_PROPS, CHART_LEGEND_STYLES, CHART_TOOLTIP_PROPS, reshapeLineChartData, toMantineSeries, toneHex, useChartColorProps, useSeriesColor, valueAxisChartProps, valueFormatter } from '@flesler/cursor-canvas-web/extend'

/* Recipe additions: `markers` (event lines on the category axis) and `rightSeries` (second Y axis). */
export type EventMarker = { at: string; label: string; tone?: ChartTone }

export function LineChart({
  categories = [],
  series = [],
  height = 240,
  fill,
  valueSuffix,
  valuePrefix,
  showValues,
  showHoverGuide = true,
  beginAtZero,
  yMin,
  yMax,
  referenceLines,
  markers = [],
  rightSeries = [],
  rightSuffix,
  style,
  ...rest
}: LineChartProps & { markers?: EventMarker[]; rightSeries?: string[]; rightSuffix?: string }) {
  const seriesColor = useSeriesColor()
  const chartColors = useChartColorProps()
  const data = reshapeLineChartData(categories, series)
  const mantineSeries = toMantineSeries(series, seriesColor)
    .map(s => rightSeries.includes(s.name) ? { ...s, yAxisId: 'right' } : s)
  const axis = valueAxisChartProps({
    beginAtZero,
    yMin,
    yMax,
    referenceLines,
    horizontal: false,
  })
  const common = {
    h: height,
    data,
    dataKey: 'category',
    series: mantineSeries,
    curveType: 'linear' as LineChartCurveType,
    withLegend: series.length > 1,
    legendProps: CHART_LEGEND_PROPS,
    valueFormatter: valueFormatter(valueSuffix, valuePrefix),
    withPointLabels: showValues ?? categories.length <= 20,
    tooltipProps: {
      ...CHART_TOOLTIP_PROPS,
      ...(!showHoverGuide && { cursor: false }),
    },
    styles: {
      ...CHART_LEGEND_STYLES,
      legendItemName: { color: chartColors.textColor },
    },
    ...axis,
    referenceLines: [
      ...axis.referenceLines ?? [],
      ...markers.map(m => ({ x: m.at, label: m.label, color: toneHex[m.tone ?? 'neutral'], labelPosition: 'insideTopRight' as const })),
    ],
    ...(rightSeries.length > 0 && {
      withRightYAxis: true,
      rightYAxisProps: { tickFormatter: valueFormatter(rightSuffix) },
    }),
  }
  return (
    <div {...rest} style={{ width: '100%' }}>
      {fill ? (
        <AreaChart {...common} style={style} />
      ) : (
        <MantineLineChart {...common} style={style} />
      )}
    </div>
  )
}
