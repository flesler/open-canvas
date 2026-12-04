/** Ejected cursor/canvas LineChart (@flesler/cursor-canvas-web 1.8.0). Web-only: a canvas importing it cannot use --formats cursor. */
import { type LineChartCurveType, AreaChart, LineChart as MantineLineChart } from '@mantine/charts'
import '@mantine/charts/styles.css'
import { type ChartTone, type LineChartProps, categoryAxisProps, CHART_LEGEND_PROPS, CHART_LEGEND_STYLES, CHART_TOOLTIP_PROPS, reshapeLineChartData, toMantineSeries, toneHex, useChartColorProps, useMeasuredWidth, VERTICAL_RIGHT_MARGIN, useSeriesColor, valueAxisChartProps, valueFormatter } from '@flesler/cursor-canvas-web/extend'

/* Recipe additions: `markers` (event lines on the category axis), `rightSeries` (second Y axis), and room for the last x label. */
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
  const { ref, width } = useMeasuredWidth<HTMLDivElement>()
  const chartColors = useChartColorProps()
  const data = reshapeLineChartData(categories, series)
  const mantineSeries = toMantineSeries(series, seriesColor)
    .map((s, i) => rightSeries.includes(series[i].name) ? { ...s, yAxisId: 'right' } : s)
  const format = valueFormatter(valueSuffix, valuePrefix)
  const pointProps = showValues === true && categories.length <= 20
    ? { label: <PointLabel format={format} color={chartColors.textColor} /> }
    : undefined
  // The last x label is centered on the plot's right edge; leave room for its half in the widest system font
  // (about 5px per character at 12px), so the label fits on Linux as well as macOS.
  const lastLabelRoom = 5 * Math.min(categories.at(-1)?.length ?? 0, 12)
  const labelRoom = { margin: pointProps ? { top: 22, right: Math.max(16, lastLabelRoom) } : { right: Math.max(VERTICAL_RIGHT_MARGIN, lastLabelRoom) } }
  // Mantine's AreaChart spreads areaProps onto two <Area>s per series on every render (an
  // invisible one for the dots, then the filled one), so label every second call only.
  const areaCalls = new Map<string, number>()
  const areaProps = pointProps && ((item: { name: string }) => {
    const n = (areaCalls.get(item.name) ?? 0) + 1
    areaCalls.set(item.name, n)
    return n % 2 === 0 ? pointProps : {}
  })
  const axis = valueAxisChartProps({
    beginAtZero,
    yMin,
    yMax,
    referenceLines,
    horizontal: false,
    labelSurface: chartColors.surfaceColor,
  })
  const common = {
    h: height,
    data,
    dataKey: 'category',
    series: mantineSeries,
    curveType: 'linear' as LineChartCurveType,
    // The IDE draws dots only up to 20 categories; past that they merge into a smear.
    withDots: categories.length <= 20,
    withLegend: series.length > 1,
    legendProps: CHART_LEGEND_PROPS,
    valueFormatter: format,
    tooltipProps: {
      ...CHART_TOOLTIP_PROPS,
      ...(!showHoverGuide && { cursor: false }),
    },
    styles: {
      ...CHART_LEGEND_STYLES,
      legendItemName: { color: chartColors.textColor },
    },
    ...axis,
    ...categoryAxisProps(categories, width),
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
    <div {...rest} ref={ref} style={{ width: '100%' }}>
      {fill ? (
        <AreaChart {...common} areaProps={areaProps} areaChartProps={labelRoom} style={style} />
      ) : (
        <MantineLineChart {...common} lineProps={pointProps} lineChartProps={labelRoom} style={style} />
      )}
    </div>
  )
}

/** The IDE's point label: 12px, centered 7px above the point (Mantine's is 8px and offset). */
function PointLabel({ x, y, value, format, color }: {
  x?: number | string;
  y?: number | string;
  value?: unknown;
  format: (value: number) => string;
  color: string;
}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null
  }
  return (
    <text x={Number(x)} y={Number(y) - 7} textAnchor="middle" fill={color} fontSize={12} fontWeight={500}>
      {format(value)}
    </text>
  )
}
