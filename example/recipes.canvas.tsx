/**
 * Recipes beyond the SDK — one section per recipe in src/vendor/skill-bundle/references/recipes.md.
 *
 * `./recipes/LineChart.tsx` is `open-canvas source --eject LineChart` plus the marker and right-axis lines.
 * Web-only (imports @mantine/charts, recharts and @flesler/cursor-canvas-web/extend); smoke verifies and renders it.
 */
import { BarChart as MantineBarChart, ChartLegend } from '@mantine/charts'
import '@mantine/charts/styles.css'
import { CHART_LEGEND_STYLES, CHART_TOOLTIP_PROPS, toMantineSeries, useSeriesColor } from '@flesler/cursor-canvas-web/extend'
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import { Card, CardBody, CardHeader, Grid, H1, H2, Stack, Table, Text, useHostTheme } from 'cursor/canvas'
import { LineChart } from './recipes/LineChart'

function random(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const rand = random(7)
const DAYS = Array.from({ length: 30 }, (_, i) => `11-${String(i + 1).padStart(2, '0')}`)
const LATENCY = DAYS.map((_, i) => Math.round(180 + 40 * Math.sin(i / 4) + 20 * rand() + (i >= 18 ? 60 : 0)))
const REQUESTS = DAYS.map(() => Math.round(4 + 8 * rand()))
const BAND = DAYS.map((day, i) => ({ day, p50: LATENCY[i], lo: LATENCY[i] - 20 - Math.round(15 * rand()), hi: LATENCY[i] + 25 + Math.round(30 * rand()) }))

const PHASES = ['build', 'test', 'rollout'] as const
const EVENTS = Array.from({ length: 240 }, (_, i) => ({
  id: `d${i + 1}`,
  build: Math.round(3 + 4 * rand()),
  test: Math.round(5 + 10 * rand()),
  rollout: Math.round(2 + (i % 37 === 0 ? 30 : 6) * rand()),
}))

function SeriesLegend({ items }: { items: { name: string; color: string }[] }) {
  const theme = useHostTheme()
  return (
    <ChartLegend
      payload={items.map(item => ({ dataKey: item.name, value: item.name, color: item.color, type: 'circle' }))}
      series={items}
      legendPosition="bottom"
      centered
      onHighlight={() => undefined}
      styles={{ legend: { ...CHART_LEGEND_STYLES.legend, color: theme.text.primary }, legendItemName: { color: theme.text.primary } }}
    />
  )
}

function BandChart({ rows, height = 240 }: { rows: { day: string; p50: number; lo: number; hi: number }[]; height?: number }) {
  const theme = useHostTheme()
  const color = useSeriesColor()('info', 0)
  const tick = { fill: theme.text.secondary, fontSize: 12 }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={rows.map(r => ({ day: r.day, p50: r.p50, range: [r.lo, r.hi] }))} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={theme.stroke.tertiary} strokeDasharray="5 5" />
        <XAxis dataKey="day" tick={tick} tickLine={false} axisLine={false} interval={4} />
        <YAxis tick={tick} tickLine={false} axisLine={false} width={56} tickFormatter={v => `${v} ms`} />
        <Area dataKey="range" stroke="none" fill={color} fillOpacity={0.18} isAnimationActive={false} />
        <Line dataKey="p50" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

function DenseBars() {
  const seriesColor = useSeriesColor()
  const series = toMantineSeries(PHASES.map(name => ({ name, data: [] })), seriesColor)
  return (
    <Stack gap={0}>
      <MantineBarChart
        h={200}
        data={EVENTS}
        dataKey="id"
        type="stacked"
        series={series}
        barChartProps={{ barCategoryGap: 0 }}
        xAxisProps={{ interval: 39 }}
        tooltipProps={CHART_TOOLTIP_PROPS}
        valueFormatter={v => `${v} min`}
      />
      <SeriesLegend items={series} />
    </Stack>
  )
}

function EventStrip({ height = 140 }: { height?: number }) {
  const theme = useHostTheme()
  const colors = { build: theme.category.blue, test: theme.category.purple, rollout: theme.category.orange }
  const max = Math.max(...EVENTS.map(e => e.build + e.test + e.rollout))
  const width = EVENTS.length * 4
  return (
    <Stack gap={0}>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" role="img" aria-label="Minutes per job by phase">
        {EVENTS.map((e, i) => {
          let y = height
          return PHASES.map((phase) => {
            const h = (e[phase] / max) * height
            y -= h
            return <rect key={`${e.id}-${phase}`} x={i * 4} y={y} width={4} height={h} fill={colors[phase]} />
          })
        })}
      </svg>
      <SeriesLegend items={PHASES.map(name => ({ name, color: colors[name] }))} />
    </Stack>
  )
}

function ValueWithInterval({ value, lo, hi, unit }: { value: number; lo: number; hi: number; unit: string }) {
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end' }}>
      <Text as="span">{value} {unit}</Text>
      <Text as="span" size="small" tone="secondary">{lo}–{hi}</Text>
    </span>
  )
}

export default function Recipes() {
  return (
    <Stack gap={16}>
      <H1>Recipes beyond the SDK</H1>
      <Text tone="secondary">Each chart starts from an ejected wrapper or a direct library import and keeps the SDK colors via /extend.</Text>

      <Grid columns={2} gap={16}>
        <Card>
          <CardHeader>Event markers on a time axis</CardHeader>
          <CardBody>
            <LineChart
              categories={DAYS}
              series={[{ name: 'p50 latency', data: LATENCY, tone: 'info' }]}
              valueSuffix=" ms"
              showValues={false}
              markers={[{ at: '11-08', label: 'v2.1' }, { at: '11-19', label: 'cache off', tone: 'danger' }]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader>Uncertainty band</CardHeader>
          <CardBody>
            <BandChart rows={BAND} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader>Second Y axis</CardHeader>
          <CardBody>
            <LineChart
              categories={DAYS}
              series={[{ name: 'p50 latency', data: LATENCY, tone: 'info' }, { name: 'requests', data: REQUESTS, tone: 'warning' }]}
              valueSuffix=" ms"
              showValues={false}
              rightSeries={['requests']}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader>Interval under a table value</CardHeader>
          <CardBody>
            <Table
              headers={['Service', 'p50 (95% CI)']}
              columnAlign={['left', 'right']}
              rows={BAND.slice(0, 4).map(r => [`svc-${r.day}`, <ValueWithInterval key={r.day} value={r.p50} lo={r.lo} hi={r.hi} unit="ms" />])}
            />
          </CardBody>
        </Card>
      </Grid>

      <H2>Dense per-event stacked bars</H2>
      <Card>
        <CardHeader trailing="240 events">Recharts: no category gap, sparse ticks</CardHeader>
        <CardBody>
          <DenseBars />
        </CardBody>
      </Card>
      <Card>
        <CardHeader trailing="240 events">Hand-drawn SVG with theme category colors</CardHeader>
        <CardBody>
          <EventStrip />
        </CardBody>
      </Card>
    </Stack>
  )
}
