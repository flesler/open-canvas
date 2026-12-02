import { LineChart } from 'cursor/canvas'

export default function C() {
  return (
    <LineChart
      categories={['a', 'b', 'c']}
      series={[{ name: 'A', data: [100, 300, 500] }, { name: 'B', data: [130, 200, 300] }]}
      height={200}
      showValues
    />
  )
}
