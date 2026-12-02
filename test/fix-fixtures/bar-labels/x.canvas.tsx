import { BarChart } from 'cursor/canvas'

const rules = Array.from({ length: 20 }, (_, i) => `R${i + 1}`)

export default function C() {
  return <BarChart horizontal height={250} categories={rules} series={[{ name: 'Hits', data: rules.map((_, i) => 20 - i) }]} />
}
