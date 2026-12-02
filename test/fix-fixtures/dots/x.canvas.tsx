import { LineChart as Trend } from '@mantine/charts'

const data = Array.from({ length: 400 }, (_, i) => ({ d: `d${i}`, v: (i % 7) + 1 }))

export default function C() {
  return <Trend h={160} data={data} dataKey="d" series={[{ name: 'v' }]} />
}
