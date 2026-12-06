import { BarChart, Callout, DiffView, Grid, H1, H2, H3, Row, Stack, Stat, Table, Text, TodoList } from 'cursor/canvas'
import type { ReactNode } from 'react'

// Document-shaped canvas whose md, --text and --links exports are pinned in this folder
// (generate.test.ts, outline.test.ts).
// Each block exercises a common export pattern; keep it small and extend when a bug slips through.

const PR = 'https://github.com/acme/app/pull'

function Kicker({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: 11, letterSpacing: 1, textTransform: 'uppercase' }}>{children}</div>
}

function Quote({ url, who, children }: { url: string; who: string; children: ReactNode }) {
  return (
    <a href={url} style={{ textDecoration: 'none' }}>
      <div style={{ padding: 8, borderLeft: '3px solid' }}>
        <span>&ldquo;{children}&rdquo;</span>
        <div>
          {who} <span>↗</span>
        </div>
      </div>
    </a>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div>
      <Row gap={8} align="center">
        <span>{n}</span>
        <H3>{title}</H3>
        <span>done</span>
      </Row>
      <Text>{children}</Text>
    </div>
  )
}

export default function Document() {
  const pct = '81%'
  return (
    <Stack gap={16}>
      <Kicker>Findings · Mar 9, 2026 · Ann Lee (Kitchen)</Kicker>
      <H1>Half of the late orders start at the oven</H1>
      <Row gap={6} wrap>
        <a href="#plan">1 · Plan</a>
        <span>·</span>
        <a href="#method">2 · Method</a>
        <span>·</span>
        <a href="#missing">3 · Missing anchor</a>
      </Row>
      <Text>
        A second count found {pct} on time against{' '}
        {'80%'} here, in <a href={`${PR}/101`}>#101</a> and the{' '}
        <a href="https://slack.example/archives/C1/p1">#feedback</a> thread.
      </Text>
      <Grid columns={3} gap={10}>
        <Stat value="50%" label="Late orders from the oven" />
        <Stat value="3.1% vs 4.8%" label="Complaints, morning vs evening" />
        <Stat value="About 40" label="Saved by a second oven" tone="success" />
      </Grid>
      <Callout tone="success" title="Recommendation">
        Bake the bread batch before the pastries.
      </Callout>
      <Grid columns={2} gap={10}>
        <Quote url="https://slack.example/archives/C1/p2" who="Bo Chen">The oven queue is doing most of the damage.</Quote>
        <Quote url="https://slack.example/archives/C1/p3" who="Cy Diaz">Fridays are the exception.</Quote>
      </Grid>
      <div>
        Raised by Bo Chen <span>↗</span>
      </div>

      <div style={{ breakBefore: 'page' }} />
      <div id="plan" />
      <Kicker>Part 1 · For reviewers</Kicker>
      <H2>Plan and open questions</H2>
      <Step n={1} title="Write the new schedule">
        One page for the morning shift. Draft PR <a href={`${PR}/102`}>#102</a>.
      </Step>
      <Step n={2} title="Try it for two weeks">
        14 shifts, 2 stores.
      </Step>
      <Grid columns={2} gap={16}>
        <Text>No cause logged (42). Late orders with no note from the driver; these need a call rather than a schedule change.</Text>
        <Text>Traffic (27). Almost all on the bridge route; the new map already sends drivers around it.</Text>
      </Grid>
      <Table
        headers={['PR', 'Why it was late', 'Under the plan']}
        rowTone={['danger']}
        rows={[
          [<a key="a" href={`${PR}/103`}>#103</a>, 'oven queue: bread and pastries together', 'On time'],
          [<a key="b" href={`${PR}/104`}>#104</a>, 'driver sick', '-'],
        ]}
      />
      <H3>Open questions</H3>
      {['Start with one store?', 'Is the Friday menu right?'].map((q, i) => (
        <Row key={q} gap={6}>
          <span>{`${i + 1}.`}</span>
          <Text>{q}</Text>
        </Row>
      ))}

      <div style={{ breakBefore: 'page' }} />
      <div id="method" />
      <H2>How the numbers were made</H2>
      <Text>Weeks start on Monday.</Text>
      <BarChart
        categories={['Alpha', 'Beta', 'Gamma']}
        series={[{ name: 'On time', data: [16, 17, 15] }, { name: 'Late', data: [6, 3, 8] }]}
        referenceLines={[{ value: 12, label: 'Target' }, { value: 20, label: 'Budget' }]}
        valueSuffix="%"
        stacked
        height={160}
      />
      <svg width={300} height={40} aria-label="Inline chart summary">
        <text x={0} y={14} fontSize={12}>0%</text>
        <text x={140} y={14} fontSize={12}>10%</text>
        <text x={0} y={34} fontSize={12}>9.2% of 130 total</text>
      </svg>
      <Text>
        Sources: <a href="">draft</a>, <a href="docs/method.md">method notes</a>.
      </Text>
      <H3>Patch and tasks</H3>
      <DiffView
        lines={[
          { type: 'unchanged', content: 'export function bake() {', lineNumber: 1 },
          { type: 'removed', content: '  return pastries', lineNumber: 2 },
          { type: 'added', content: '  return bread', lineNumber: 2 },
          { type: 'unchanged', content: '}', lineNumber: 3 },
        ]}
      />
      <TodoList
        todos={[
          { id: '1', content: 'Write the morning schedule', status: 'completed' },
          { id: '2', content: 'Try one store', status: 'in_progress' },
          { id: '3', content: 'Keep the Friday menu', status: 'pending' },
          { id: '4', content: 'Second oven', status: 'cancelled' },
        ]}
      />

      <div style={{ breakBefore: 'page' }} />
      <Text>Late batch</Text>
      <BarChart
        categories={['Alpha', 'Beta']}
        series={[{ name: 'Cost', data: [4, 9] }]}
        valuePrefix="$"
        valueSuffix="s"
        height={200}
      />
      <Text>On-time %</Text>
      <BarChart
        categories={['Alpha']}
        series={[{ name: 'On time', data: [80] }]}
        valueSuffix="%"
        referenceLines={[{ value: 90, label: 'SLO' }]}
        height={200}
      />
    </Stack>
  )
}
