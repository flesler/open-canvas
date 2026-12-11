# Recipes beyond the SDK

Each recipe adds a few lines to an ejected wrapper or to a direct `recharts` / `@mantine/charts` import. Colors, legends and axes come from `@flesler/cursor-canvas-web/extend`, so the result looks like the SDK charts beside it. These canvases export to web formats only (html, png, pdf, jpg), not `--formats cursor`.

```bash
open-canvas source --eject LineChart -o path/to/canvas-dir   # writes LineChart.tsx; --force overwrites
```

The ejected file is the SDK wrapper with its internal imports pointed at `/extend`. Import it from the canvas (`import { LineChart } from './LineChart'`) and edit it there. `check` typechecks it with the canvas. `outline` DATA reads ejected charts too, through the Mantine chart they render.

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

## Formatting numbers and dates

`/extend` has the formatters reports keep rewriting. Output is `en-US`, and non-finite values print `—`. `formatIsoDate` keeps the written date in every time zone (`new Date('2026-11-30')` shows Nov 29 west of UTC). `dayKey` groups timestamps by local day; pass the time zone so the export does not depend on the machine.

```tsx
import { compactNumber, dayKey, duration, formatIsoDate, pct, pctDelta } from '@flesler/cursor-canvas-web/extend'
pct(0.1234)                  // '12.3%'      pct(0.5, 0) → '50%'
pctDelta(-0.018)             // '-1.8 pp'
compactNumber(48_200)        // '48.2k'
duration(0.65, 'h')          // '39 min'     default unit is ms
formatIsoDate('2026-11-30')  // 'Nov 30, 2026'
const perDay = new Map<string, number>()
for (const t of timestamps) {
  const day = dayKey(t, 'America/New_York')  // '2026-11-30'
  perDay.set(day, (perDay.get(day) ?? 0) + 1)
}
```

## Long labels on a horizontal bar

The SDK `BarChart` truncates horizontal category labels at about 75px. Eject `BarChart`, add a `labelWidth` prop, and pass it to `horizontalBarProps`:

```tsx
// props: labelWidth?: number
{...(horizontal ? horizontalBarProps(withBarValueLabel, { labelWidth }) : …)}
<BarChart horizontal labelWidth={180} categories={['checkout-service canary', …]} series={…} />
```

## Close reference lines

Two reference lines with close values print their labels on top of each other. In an ejected chart, pass the lines through `staggerReferenceLines` after `{...axis}`. Lines within 5% of the largest value (or `minGap` data units) get different label corners; the rest keep the default.

```tsx
{...axis}
referenceLines={staggerReferenceLines(axis.referenceLines)}
```

## Recommended row in a table

To mark the pick in an SDK `Table`, tint its row with `rowTone` and put an active `Pill` in its first cell. These are SDK features only, so it also works in Cursor (`--formats cursor`).

```tsx
<Table headers={['Strategy', 'p50']} rowTone={rows.map((_, i) => i === pick ? 'success' : undefined)}
  rows={rows.map((r, i) => [
    <Row key={r.name} gap={8} align="center"><Text as="span">{r.name}</Text>{i === pick && <Pill active size="sm">Recommended</Pill>}</Row>,
    `${r.p50} ms`,
  ])} />
```

## Flag cells that cross a threshold

`open-canvas icon <terms>` searches the pinned Lucide set; `open-canvas icon <name> --jsx` prints an inline `<svg>` (no import, so the canvas still renders in Cursor). Put the icon before the number so a right-aligned column stays aligned (`inline-flex`, gap 4, `nowrap`). One `useHostTheme()` color per meaning. The snippet already has `role="img"` and a `<title>`. Repeat those icons in a legend under the table, and put a sort arrow in the sorted column's header.

```tsx
const theme = useHostTheme()

function Icon({ color, children }: { color: string; children: JSX.Element }) {
  return <span style={{ display: 'inline-flex', color }}>{children}</span>
}

function Flagged({ icon, value, color }: { icon: JSX.Element; value: string; color: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
      <Icon color={color}>{icon}</Icon>
      {value}
    </span>
  )
}

function Legend() {
  const theme = useHostTheme()
  return (
    <Row gap={16}>
      <Flagged icon={clock} value="over a day" color={theme.category.orange} />
      <Flagged icon={check} value="within a day" color={theme.category.green} />
    </Row>
  )
}

<Table
  columnAlign={['left', 'right']}
  headers={['Review', <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>Hours {arrowDown}</span>]}
  rows={[
    ['api', <Flagged icon={clock} value="30" color={theme.category.orange} />],
    ['docs', '4'],
  ]}
/>
<Legend />
```

`clock`, `check`, and `arrowDown` are the `--jsx` snippets (`--size 12`). Stroke stays `currentColor`, so the wrapper's `color` paints them. No emoji as icons.

## Contents that jump to sections in the PDF

`#id` links become internal links in the exported PDF. Put the `id` on an empty element right after the section's page break, so the jump lands at the top of the page:

```tsx
<Row gap={6} wrap>
  <a href="#plan">1 · Plan</a><span>·</span><a href="#method">2 · Method</a>
</Row>
…
<div style={{ breakBefore: 'page' }} />
<div id="plan" />
<H2>Plan</H2>
```

Other links need a full `https://` URL: an empty or relative `href` becomes a `file://` link into the build folder (`check` warns under `LINKS`).

## Gotchas

- `PieChart` already appends each slice's percent to its legend, so a label that includes the percent prints it twice (`check` LINT flags it).
- Keep one unit per chart. Split minutes and counts into separate charts; use a second Y axis only when they must share the time axis. `outline` DATA warns when series on one axis differ by more than 20x in scale (a Mantine `yAxisId: 'right'` or recharts `yAxisId` series is compared only with its own axis).
- A missing point in a `LineChart` is `NaN` (`data` is `number[]`): the web skips it (no dot, the line bridges it) and Cursor draws 0. `outline` DATA lists it as skipped, not as a warning; `null` and `undefined` still warn, since they usually mean a wrong field name.
- Category labels on a horizontal `BarChart` are narrow. Keep them short and explain abbreviations in a caption, or eject and set `labelWidth` (above); `outline` flags labels that get cut off.
- `check` types JSON tuple rows as tuples: `[["2026-11-01", 3, 5]]` is `[string, number, number][]`. Index rows directly with no `as unknown as` casts. Cast only what JSON cannot prove, such as flat mixed arrays, nullable columns, or a string narrowed to a union. A computed index such as `r[k + 1]` types as the union of every column; destructure (`const [day, open, closed] = r`) or index with literals.
