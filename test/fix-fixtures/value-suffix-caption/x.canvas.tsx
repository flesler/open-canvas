import { LineChart, Stack, Text } from 'cursor/canvas'

export default function C() {
  return (
    <Stack gap={8}>
      <Text tone="secondary" size="small">
        Y-axis: median growth (MiB)
      </Text>
      <LineChart
        categories={['20', '50', '200']}
        series={[{ name: 'A', data: [81.7, 500, 951.7] }]}
        beginAtZero
        valueSuffix=" MiB"
        height={280}
      />
    </Stack>
  )
}