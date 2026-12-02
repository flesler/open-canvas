/**
 * Synthetic deploy-metrics report — public demo data in ./data/* only.
 * Agents: `open-canvas check` → fix TEXT/DATA/LINT → `open-canvas generate`.
 */
import { BarChart, Callout, Card, CardBody, CardHeader, Code, Grid, H1, H2, LineChart, Row, Spacer, Stack, Stat, Table, Text, type ChartSeries, type TableRowTone, useHostTheme } from 'cursor/canvas'
import daily from './data/daily.tsv'
import deployEvents from './data/deploy-events.jsonl'
import outlierRows from './data/outliers.csv'
import phaseRssMb from './data/phase-rss.yaml'
import report from './data/report.json'

type PhaseRssMb = {
  rows: { phase: string; p90: number }[]
}

const OUTLIER_HEADERS = [
  'App',
  'Stack',
  'Total',
  'Peak RSS',
  'Files@pack',
] as const

const OUTLIER_TABLE = {
  headers: [...OUTLIER_HEADERS],
  rows: outlierRows.map(r => [
    r.app,
    r.stack,
    r.total,
    r.peak_rss,
    r.files_pack,
  ]),
}

function outlierRowTones(): (TableRowTone | undefined)[] {
  return outlierRows.map((_, i) => {
    if (i === 0) {
      return 'danger'
    }
    if (i < 3) {
      return 'warning'
    }
    if (i === outlierRows.length - 1) {
      return 'success'
    }
    return undefined
  })
}

export default function AgentReportCanvas() {
  const theme = useHostTheme()
  const { meta, kpis, durationByPhase } = report
  const cap = { color: theme.text.tertiary, fontSize: 12 }
  const phases = durationByPhase.rows.map(r => r.phase)
  const durationSeries: ChartSeries[] = [
    { name: 'p50', data: durationByPhase.rows.map(r => r.p50), tone: 'info' },
    {
      name: 'p90',
      data: durationByPhase.rows.map(r => r.p90),
      tone: 'warning',
    },
  ]
  const rssRows = (phaseRssMb as PhaseRssMb).rows
  const dayLabels = daily.map(d => d.date.slice(5))

  return (
    <Stack gap={20}>
      <section id="section-summary" aria-label="Report summary">
        <Stack gap={14}>
          <Row gap={12} align="center">
            <H1>{meta.title}</H1>
            <Spacer />
            <Text size="small" tone="tertiary">
              Synthetic metrics · open-canvas demo
            </Text>
          </Row>
          <Text tone="secondary">
            Seven-day build plane snapshot from sidecar{' '}
            <Code>./data/report.json</Code> (CSV, TSV, YAML, JSONL siblings).
          </Text>
          <Text size="small" tone="secondary">
            {meta.periodStart} → {meta.periodEnd} ·{' '}
            {meta.deployCount.toLocaleString()} deploys · {deployEvents.length}{' '}
            tail events in JSONL
          </Text>
          <Grid columns={3} gap={12}>
            {kpis.map(k => (
              <Card key={k.label}>
                <CardBody>
                  <Stat value={k.value} label={k.label} />
                  {k.hint ? (
                    <Text style={{ ...cap, marginTop: 4 }}>{k.hint}</Text>
                  ) : null}
                </CardBody>
              </Card>
            ))}
          </Grid>
          <Callout tone="danger" title="Deps dominates p90; watch tail latency">
            Deps ~51% of p90 wall time (211s of 412s). Max 47m 27s is 6.9× p90 —
            check cache and workspace size.
          </Callout>
        </Stack>
      </section>

      <div aria-hidden style={{ breakBefore: 'page' }} />

      <section id="section-phases" aria-label="Phase breakdown">
        <Stack gap={16}>
          <H2>Phase duration &amp; memory</H2>
          <Grid columns={2} gap={16}>
            <Card>
              <CardHeader>Phase duration (p50 vs p90)</CardHeader>
              <CardBody>
                <Text style={cap}>Y: seconds</Text>
                <BarChart
                  categories={phases}
                  series={durationSeries}
                  height={260}
                  valueSuffix="s"
                  beginAtZero
                />
              </CardBody>
            </Card>
            <Card>
              <CardHeader>Peak RSS by phase (p90)</CardHeader>
              <CardBody>
                <Text style={cap}>Y: megabytes</Text>
                <BarChart
                  categories={rssRows.map(r => r.phase)}
                  series={[
                    {
                      name: 'p90',
                      data: rssRows.map(r => r.p90),
                      tone: 'danger',
                    },
                  ]}
                  height={260}
                  valueSuffix=" MB"
                  beginAtZero
                />
              </CardBody>
            </Card>
          </Grid>
        </Stack>
      </section>

      <div aria-hidden style={{ breakBefore: 'page' }} />

      <section id="section-trends" aria-label="Daily trends and outliers">
        <Stack gap={16}>
          <H2>Daily trends &amp; slow deploys</H2>
          <Grid columns={2} gap={16}>
            <Card>
              <CardHeader>Daily total duration p90</CardHeader>
              <CardBody>
                <LineChart
                  categories={dayLabels}
                  series={[
                    {
                      name: 'p90',
                      data: daily.map(d => Number(d.totalDurationP90Sec)),
                      tone: 'info',
                    },
                  ]}
                  height={220}
                  valueSuffix="s"
                  fill
                  showValues={false}
                />
              </CardBody>
            </Card>
            <Card>
              <CardHeader>Daily deploy volume</CardHeader>
              <CardBody>
                <BarChart
                  categories={dayLabels}
                  series={[
                    {
                      name: 'deploys',
                      data: daily.map(d => Number(d.deploys)),
                      tone: 'neutral',
                    },
                  ]}
                  height={220}
                  beginAtZero
                  showValues
                />
              </CardBody>
            </Card>
          </Grid>
          <Card>
            <CardHeader>Slowest deploys (top 8)</CardHeader>
            <CardBody>
              <Table
                headers={OUTLIER_TABLE.headers}
                columnAlign={['left', 'left', 'right', 'right', 'right']}
                rowTone={outlierRowTones()}
                rows={OUTLIER_TABLE.rows}
                striped
              />
            </CardBody>
          </Card>
        </Stack>
      </section>
    </Stack>
  )
}