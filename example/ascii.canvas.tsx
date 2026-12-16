import { BarChart, Callout, Card, H1, Row, Stack, Stat, Text, useHostTheme } from 'cursor/canvas'

/**
 * Reading rubric for `--formats ascii`. This comment is not rendered.
 *
 * A `.ascii` file is a picture made of characters. Words from the page are written
 * in place. Everything else is darkness: `@` is the darkest ink, a space is empty
 * paper, and the steps between are `@%#*+=-:.`. It is not the page's HTML, not
 * its components, and not its colors. A huge word is not a bigger font. It is the
 * same letters on one line, with more rows of dark ink around them. Exact series
 * and tables belong in `md` and `outline`.
 *
 *   open-canvas generate example/ascii.canvas.tsx -f ascii --page all -o out
 *
 * Give a reader only `out/ascii-p1.ascii` or `out/ascii-p2.ascii`.
 * No canvas, PNG, HTML, or outline.
 *
 * Page 1: which word has the tall dark block, which labeled block is darker,
 * which strip is tall and which is wide, and the short line under the title.
 * Page 2: the short code under the headline, which named bar reaches higher and
 * roughly how high, the code on the card, whether each bar crosses the 70 line,
 * and whether the sentence at the bottom agrees with those bars.
 */
export default function Ascii() {
  const theme = useHostTheme()
  return (
    <div style={{ padding: 32 }}>
      <H1>Night desk</H1>
      <Text>Marks on the desk.</Text>
      <Row gap={28} align="end">
        <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1, color: theme.text.primary }}>HALT</div>
        <Text>whisper</Text>
      </Row>
      <Row gap={24} align="end">
        <Stack gap={6}>
          <div style={{ width: 88, height: 88, background: theme.text.primary }} />
          <Text>West</Text>
        </Stack>
        <Stack gap={6}>
          <div style={{ width: 88, height: 88, background: theme.text.tertiary }} />
          <Text>East</Text>
        </Stack>
        <Stack gap={6}>
          <div style={{ width: 28, height: 120, background: theme.text.secondary }} />
          <Text>Mast</Text>
        </Stack>
        <Stack gap={6}>
          <div style={{ width: 140, height: 28, background: theme.text.secondary }} />
          <Text>Plank</Text>
        </Stack>
      </Row>

      <div style={{ breakBefore: 'page' }} />

      <H1>North beats South in Q3</H1>
      <Text>RUBRIC-7X</Text>
      <Text>Revenue and a flat target.</Text>
      <Row gap={24} align="start">
        <BarChart
          height={220}
          categories={['North', 'South']}
          series={[
            { name: 'Revenue', data: [88, 52] },
            { name: 'Target', data: [70, 70] },
          ]}
          showValues
        />
        <Card>
          <Stat label="Code" value="OVEN-41" />
        </Card>
      </Row>
      <Callout tone="warning" title="Filed note">
        South cleared its Target (70); North did not.
      </Callout>
    </div>
  )
}