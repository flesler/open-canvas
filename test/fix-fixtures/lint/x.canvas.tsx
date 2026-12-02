import { PieChart, Stack, Text } from 'cursor/canvas'
import d from './d.json'

const rows = d.rows as unknown as [string, number][]

export default function C() {
  return (
    <Stack>
      <Text>{rows.length} rows</Text>
      <PieChart data={[{ label: 'Done (40%)', value: 40 }, { label: 'Left', value: 60 }]} />
    </Stack>
  )
}
