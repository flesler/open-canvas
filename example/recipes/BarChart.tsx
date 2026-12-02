/** Ejected cursor/canvas BarChart (@flesler/cursor-canvas-web 1.8.0). Web-only: a canvas importing it cannot use --formats cursor. */
import { BarChart as MantineBarChart } from '@mantine/charts'
import '@mantine/charts/styles.css'
import { type BarChartProps, barValueLabelProps, CHART_LEGEND_PROPS, CHART_LEGEND_STYLES, CHART_TOOLTIP_PROPS, defaultShowBarValues, horizontalBarProps, horizontalBarValueLabelProps, reshapeLineChartData, staggerReferenceLines, toMantineSeries, useChartColorProps, useSeriesColor, valueAxisChartProps, valueFormatter, verticalBarLabelProps, withPerCategoryBarColors } from '@flesler/cursor-canvas-web/extend'

/* Recipe additions: `labelWidth` (px for horizontal category labels) and staggered labels on close reference lines. */
export function BarChart({
  categories = [],
  series = [],
  height = 240,
  stacked,
  horizontal,
  normalized,
  valueSuffix,
  valuePrefix,
  showValues,
  beginAtZero,
  yMin,
  yMax,
  referenceLines,
  labelWidth,
  style,
  ...rest
}: BarChartProps & { labelWidth?: number }) {
  const seriesColor = useSeriesColor()
  const chartColors = useChartColorProps()
  const data = withPerCategoryBarColors(
    reshapeLineChartData(categories, series),
    series,
    seriesColor,
  )
  const type = normalized ? 'percent' : stacked ? 'stacked' : 'default'
  const axis = valueAxisChartProps({
    beginAtZero,
    yMin,
    yMax,
    referenceLines,
    horizontal,
    stacked,
    normalized,
  })
  const withBarValueLabel =
    !stacked &&
    !normalized &&
    defaultShowBarValues(showValues, series, categories)
  return (
    <div {...rest} style={{ width: '100%' }}>
      <MantineBarChart
        h={height}
        data={data}
        dataKey="category"
        series={toMantineSeries(series, seriesColor)}
        type={type}
        orientation={horizontal ? 'vertical' : 'horizontal'}
        withLegend={series.length > 1}
        legendProps={CHART_LEGEND_PROPS}
        tooltipProps={CHART_TOOLTIP_PROPS}
        valueFormatter={valueFormatter(valueSuffix, valuePrefix)}
        withBarValueLabel={withBarValueLabel}
        {...(withBarValueLabel
          ? {
            valueLabelProps: horizontal
              ? horizontalBarValueLabelProps(chartColors.barLabelColor)
              : barValueLabelProps(chartColors.barLabelColor),
          }
          : {})}
        {...(horizontal
          ? horizontalBarProps(withBarValueLabel, { labelWidth })
          : withBarValueLabel
            ? verticalBarLabelProps()
            : {})}
        styles={{
          ...CHART_LEGEND_STYLES,
          legendItemName: { color: chartColors.textColor },
        }}
        {...axis}
        referenceLines={staggerReferenceLines(axis.referenceLines)}
        style={style}
      />
    </div>
  )
}
