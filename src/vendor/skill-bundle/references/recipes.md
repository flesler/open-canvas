# Recipes beyond the SDK

Each recipe adds a few lines to an ejected wrapper or to a direct `recharts` / `@mantine/charts` import. Colors, legends and axes come from `@flesler/cursor-canvas-web/extend`, so the result looks like the SDK charts beside it. These canvases export to web formats only (html, png, pdf, jpg), not `--formats cursor`.

```bash
open-canvas source --eject LineChart -o path/to/canvas-dir   # writes LineChart.tsx; --force overwrites
```

The ejected file is the SDK wrapper with its internal imports pointed at `/extend`. Import it from the canvas (`import { LineChart } from './LineChart'`) and edit it there. `verify` typechecks it with the canvas. `outline` DATA reads ejected charts too, through the Mantine chart they render.

## Event marker on a time axis

Eject `LineChart` and add a `markers` prop. Mantine's `referenceLines` accepts `x` (a category) as well as `y`, and draws a recharts `ReferenceLine`. Color it with `toneHex` as the SDK does for its own reference lines.

```tsx
import { type ChartTone, toneHex } from '@flesler/cursor-canvas-web/extend'
// props: markers = [] as { at: string; label: string; tone?: ChartTone }[]
referenceLines: [
  ...axis.referenceLines ?? [],
  ...markers.map(m => ({ x: m.at, label: m.label, color: toneHex[m.tone ?? 'neutral'], labelPosition: 'insideTopRight' as const })),
],
```

With a raw recharts chart, the same line is `<ReferenceLine x="11-08" stroke={toneHex.neutral} label="v2.1" />`.

## Uncertainty band

Use a recharts `ComposedChart` with an `Area` whose `dataKey` holds a `[lo, hi]` pair, which draws a range band, and a `Line` for the middle value. Take the color from `useSeriesColor()` and the axis and grid colors from `useHostTheme()`.

```tsx
const theme = useHostTheme()
const color = useSeriesColor()('info', 0)
const tick = { fill: theme.text.secondary, fontSize: 12 }
<ResponsiveContainer width="100%" height={240}>
  <ComposedChart data={rows.map(r => ({ day: r.day, p50: r.p50, range: [r.lo, r.hi] }))}>
    <CartesianGrid vertical={false} stroke={theme.stroke.tertiary} strokeDasharray="5 5" />
    <XAxis dataKey="day" tick={tick} tickLine={false} axisLine={false} />
    <YAxis tick={tick} tickLine={false} axisLine={false} width={56} tickFormatter={v => `${v} ms`} />
    <Area dataKey="range" stroke="none" fill={color} fillOpacity={0.18} isAnimationActive={false} />
    <Line dataKey="p50" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />
  </ComposedChart>
</ResponsiveContainer>
```

Another way is a stacked `Area`: an invisible `lo` series, then `hi - lo` stacked on top of it.

## Second Y axis

Eject `LineChart`, move the chosen series to the right axis with `yAxisId: 'right'`, and turn on Mantine's right axis. Label both units, for example in the card title. Use this only when two units must share one time axis; otherwise split the chart.

```tsx
// props: rightSeries = [] as string[], rightSuffix?: string
const mantineSeries = toMantineSeries(series, seriesColor)
  .map(s => rightSeries.includes(s.name) ? { ...s, yAxisId: 'right' } : s)
// in `common`:
...(rightSeries.length > 0 && { withRightYAxis: true, rightYAxisProps: { tickFormatter: valueFormatter(rightSuffix) } }),
```

## Dense per-event stacked bars

The SDK `BarChart` labels every category. When there are hundreds of events (one bar per event), import Mantine's `BarChart` directly, set `barCategoryGap: 0`, and show every Nth tick.

```tsx
const series = toMantineSeries(PHASES.map(name => ({ name, data: [] })), useSeriesColor())
<MantineBarChart h={200} data={events} dataKey="id" type="stacked" series={series}
  barChartProps={{ barCategoryGap: 0 }} xAxisProps={{ interval: 39 }} tooltipProps={CHART_TOOLTIP_PROPS} />
```

For thousands of events, or a timeline layout, draw `<rect>`s in an SVG instead. Take fills from `useHostTheme().category` (or `toneHex` for semantic tones) so they flip with the theme, and never hard-code hex:

```tsx
const theme = useHostTheme()
const colors = { build: theme.category.blue, test: theme.category.purple, rollout: theme.category.orange }
<rect x={i * 4} y={y} width={4} height={h} fill={colors[phase]} />
```

## Custom legend matching SDK charts

Hand-drawn SVGs and raw recharts charts have no SDK legend. Mantine's `ChartLegend` is the component the SDK charts render, so use it with the same styles:

```tsx
import { ChartLegend } from '@mantine/charts'
import { CHART_LEGEND_STYLES } from '@flesler/cursor-canvas-web/extend'
function SeriesLegend({ items }: { items: { name: string; color: string }[] }) {
  const theme = useHostTheme()
  return (
    <ChartLegend payload={items.map(i => ({ dataKey: i.name, value: i.name, color: i.color, type: 'circle' }))}
      series={items} legendPosition="bottom" centered onHighlight={() => undefined}
      styles={{ legend: { ...CHART_LEGEND_STYLES.legend, color: theme.text.primary }, legendItemName: { color: theme.text.primary } }} />
  )
}
```

For pie-style shares, `PieChartLegend` from `/extend` adds each item's percent.

## Table cell with a value and a muted interval

`Table` cells accept nodes. Stack the value over a small secondary line, right-aligned to match `columnAlign`:

```tsx
<span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end' }}>
  <Text as="span">{value} ms</Text>
  <Text as="span" size="small" tone="secondary">{lo}–{hi}</Text>
</span>
```

## Gotchas

- `PieChart` already appends each slice's percent to its legend, so a label that includes the percent prints it twice (verify LINT flags it).
- Keep one unit per chart. Split minutes and counts into separate charts; use a second Y axis only when they must share the time axis. `outline` DATA warns when series on one axis differ by more than 20x in scale (a Mantine `yAxisId: 'right'` or recharts `yAxisId` series is compared only with its own axis).
- Category labels on a horizontal `BarChart` are narrow. Keep them short and explain abbreviations in a caption; `outline` flags labels that get cut off.
- `verify` types JSON tuple rows as tuples: `[["2026-11-01", 3, 5]]` is `[string, number, number][]`. Index rows directly with no `as unknown as` casts. Cast only what JSON cannot prove, such as flat mixed arrays, nullable columns, or a string narrowed to a union.
