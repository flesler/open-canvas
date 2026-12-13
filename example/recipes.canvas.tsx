/**
 * Recipes beyond the SDK — one section per recipe in src/vendor/skill-bundle/references/recipes.md.
 *
 * Line chart markers and a second Y axis use SDK `LineChart` `library` (Mantine props).
 * `./recipes/BarChart.tsx` is `open-canvas source --eject BarChart` plus `labelWidth` and staggered reference labels.
 * Web-only (imports @mantine/charts, recharts and @flesler/cursor-canvas-web/extend); smoke verifies and renders it.
 */
import { BarChart as MantineBarChart, ChartLegend } from '@mantine/charts'
import '@mantine/charts/styles.css'
import { CHART_LEGEND_STYLES, CHART_TOOLTIP_PROPS, compactNumber, dayKey, duration, formatIsoDate, pct, pctDelta, toMantineSeries, toneHex, useSeriesColor } from '@flesler/cursor-canvas-web/extend'
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import { Card, CardBody, CardHeader, Grid, H1, H2, LineChart, Pill, Row, Stack, Table, Text, useHostTheme } from 'cursor/canvas'
import { BarChart } from './recipes/BarChart'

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
  id: String(i + 1),
  build: Math.round(3 + 4 * rand()),
  test: Math.round(5 + 10 * rand()),
  rollout: Math.round(2 + (i % 37 === 0 ? 30 : 6) * rand()),
}))

const FORMATS: [string, string][] = [
  ['pct(0.1234)', pct(0.1234)],
  ['pctDelta(-0.018)', pctDelta(-0.018)],
  ['compactNumber(48_200)', compactNumber(48_200)],
  ['duration(0.65, \'h\')', duration(0.65, 'h')],
  ['formatIsoDate(\'2026-11-30\')', formatIsoDate('2026-11-30')],
]
const EVENT_TIMES = ['2026-11-30T14:00:00Z', '2026-11-30T23:30:00Z', '2026-12-01T02:00:00Z', '2026-12-01T15:00:00Z']
const EVENTS_PER_DAY = new Map<string, number>()
for (const t of EVENT_TIMES) {
  const day = dayKey(t, 'America/New_York')
  EVENTS_PER_DAY.set(day, (EVENTS_PER_DAY.get(day) ?? 0) + 1)
}
const OPTIONS = [
  { name: 'Canary 10%', p50: 182, cost: 0.12 },
  { name: 'Blue/green', p50: 176, cost: 0.31 },
  { name: 'Big bang', p50: 240, cost: 0.05 },
]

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
        <YAxis tick={tick} tickLine={false} axisLine={false} width={56} />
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
      <Text tone="secondary">Markers and dual axes pass Mantine props through `library` on SDK charts; other recipes use an ejected wrapper or a direct library import.</Text>
      <Row gap={6} wrap>
        <a href="#recommended">Recommended row</a>
        <span>·</span>
        <a href="#dense">Dense per-event bars</a>
      </Row>

      <Grid columns={2} gap={16}>
        <Card style={{ gridColumn: '1 / -1' }}>
          <CardHeader trailing="ms">Event markers on a time axis</CardHeader>
          <CardBody>
            <LineChart
              categories={DAYS}
              series={[{ name: 'p50 latency', data: LATENCY, tone: 'info' }]}
              showValues={false}
              library={p => ({
                referenceLines: [
                  ...(p.referenceLines ?? []),
                  { x: '11-08', label: 'v2.1', color: toneHex.neutral, labelPosition: 'insideTopRight' },
                  { x: '11-19', label: 'cache off', color: toneHex.danger, labelPosition: 'insideTopRight' },
                ],
              })}
            />
          </CardBody>
        </Card>
        <Card style={{ gridColumn: '1 / -1' }}>
          <CardHeader trailing="ms">Second Y axis</CardHeader>
          <CardBody>
            <LineChart
              categories={DAYS}
              series={[{ name: 'p50 latency', data: LATENCY, tone: 'info' }, { name: 'requests', data: REQUESTS, tone: 'warning' }]}
              showValues={false}
              library={p => ({
                series: p.series.map(s => s.label === 'requests' ? { ...s, yAxisId: 'right' } : s),
                withRightYAxis: true,
              })}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader trailing="ms">Uncertainty band</CardHeader>
          <CardBody>
            <BandChart rows={BAND} />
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

      <Grid columns={2} gap={16}>
        <Card>
          <CardHeader>Formatting helpers</CardHeader>
          <CardBody>
            <Table headers={['Call', 'Output']} columnAlign={['left', 'right']} rows={FORMATS} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader trailing="America/New_York">Timestamps grouped by local day</CardHeader>
          <CardBody>
            <Table
              headers={['Day', 'Events']}
              columnAlign={['left', 'right']}
              rows={[...EVENTS_PER_DAY].map(([day, n]) => [formatIsoDate(day), String(n)])}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader trailing="min">Long labels on a horizontal bar</CardHeader>
          <CardBody>
            <BarChart
              horizontal
              labelWidth={180}
              categories={['checkout-service canary', 'search-indexer rollout', 'payments-api blue/green', 'notifications backfill']}
              series={[{ name: 'minutes', data: [42, 35, 28, 12] }]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader trailing="ms">Close reference lines</CardHeader>
          <CardBody>
            <BarChart
              categories={['W1', 'W2', 'W3', 'W4', 'W5', 'W6']}
              series={[{ name: 'p50', data: [96, 104, 99, 108, 101, 97], tone: 'info' }]}
              showValues={false}
              referenceLines={[{ value: 100, label: 'SLO' }, { value: 103, label: 'Target', tone: 'success' }]}
            />
          </CardBody>
        </Card>
      </Grid>

      <div id="recommended" />
      <Card>
        <CardHeader trailing="SDK only, works in Cursor">Recommended row</CardHeader>
        <CardBody>
          <Table
            headers={['Strategy', 'p50', 'Cost']}
            columnAlign={['left', 'right', 'right']}
            rowTone={OPTIONS.map((_, i) => i === 0 ? 'success' : undefined)}
            rows={OPTIONS.map((o, i) => [
              <Row key={o.name} gap={8} align="center">
                <Text as="span">{o.name}</Text>
                {i === 0 && <Pill active size="sm">Recommended</Pill>}
              </Row>,
              `${o.p50} ms`,
              pct(o.cost, 0),
            ])}
          />
        </CardBody>
      </Card>

      <div id="dense" />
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
