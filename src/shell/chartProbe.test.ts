import { createElement, Fragment } from 'react'
import type { ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { probeMantineCharts, probeRecharts } from './chartProbe.js'

const target = { global: '__ocChartsTest', attr: 'data-oc-chart' }
const flags = { fill: false, donut: false, horizontal: false }

function fake(name: string): ComponentType<Record<string, unknown>> {
  const C = () => null
  C.displayName = name
  return C
}

function lib(names: string[]): Record<string, unknown> {
  return Object.fromEntries(names.map(n => [n, fake(n)]))
}

function records(): unknown[] {
  return Object.values((globalThis as unknown as Record<string, Record<string, unknown>>)[target.global] ?? {})
}

function render(Chart: unknown, props: Record<string, unknown>, ...children: unknown[]): unknown[] {
  renderToStaticMarkup(createElement(Chart as ComponentType<Record<string, unknown>>, props, ...children as []))
  return records()
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>)[target.global]
})

describe('chart probe', () => {
  it('records Mantine rows by dataKey and series name, with the right axis and orientation', () => {
    const mantine = lib(['LineChart', 'BarChart', 'AreaChart', 'CompositeChart', 'PieChart', 'DonutChart', 'ScatterChart', 'Sparkline'])
    const probed = probeMantineCharts(mantine, target)
    const data = [{ day: 'a', p50: 1, deploys: 4 }, { day: 'b', p50: 2, deploys: null }]
    expect(render(probed.LineChart, {
      data,
      dataKey: 'day',
      series: [{ name: 'p50', label: 'P50' }, { name: 'deploys', yAxisId: 'right' }],
      referenceLines: [{ y: 99.9, label: 'SLO' }, { x: 'b', label: 'Ship' }],
    })).toEqual([{
      guides: [{ label: 'SLO', value: 99.9 }, { label: 'Ship', value: 'b' }],
      type: 'line',
      categories: ['a', 'b'],
      series: [{ name: 'P50', data: [1, 2], axis: undefined }, { name: 'deploys', data: [4, null], axis: 'right' }],
      flags,
    }])
  })

  it('records Mantine pies, horizontal bars, scatter and sparklines', () => {
    const mantine = lib(['LineChart', 'BarChart', 'AreaChart', 'CompositeChart', 'PieChart', 'DonutChart', 'ScatterChart', 'Sparkline'])
    const probed = probeMantineCharts(mantine, target)
    const [donut] = render(probed.DonutChart, { data: [{ name: 'ok', value: 3 }] })
    expect(donut).toEqual({ type: 'pie', data: [{ label: 'ok', value: 3 }], flags: { ...flags, donut: true } })
    delete (globalThis as Record<string, unknown>)[target.global]
    const [bar] = render(probed.BarChart, { data: [{ k: 'x', v: 1 }], dataKey: 'k', series: [{ name: 'v' }], orientation: 'vertical' })
    expect(bar).toMatchObject({ type: 'bar', flags: { horizontal: true } })
    delete (globalThis as Record<string, unknown>)[target.global]
    const [stacked] = render(probed.BarChart, { data: [{ k: 'x', lo: 40, hi: 2 }], dataKey: 'k', type: 'stacked', series: [{ name: 'lo' }, { name: 'hi' }] })
    expect(stacked).toMatchObject({ type: 'bar', flags: { stacked: true } })
    delete (globalThis as Record<string, unknown>)[target.global]
    const [scatter] = render(probed.ScatterChart, { data: [{ name: 'S', data: [{ x: 1, y: 5 }, { x: 2, y: 6 }] }], dataKey: { x: 'x', y: 'y' } })
    expect(scatter).toEqual({ type: 'scatter', series: [{ name: 'S', data: [5, 6] }], flags })
    delete (globalThis as Record<string, unknown>)[target.global]
    expect(render(probed.Sparkline, { data: [1, 2, 3] })).toEqual([{ type: 'line', categories: [1, 2, 3], series: [{ name: '', data: [1, 2, 3] }], flags }])
  })

  it('records recharts rows with value columns from children, through fragments', () => {
    const recharts = lib(['LineChart', 'BarChart', 'AreaChart', 'ComposedChart', 'PieChart', 'ScatterChart', 'Line', 'Bar', 'Area', 'Scatter', 'Pie', 'XAxis', 'YAxis'])
    const probed = probeRecharts(recharts, target)
    const el = (name: string, props: Record<string, unknown>) => createElement(recharts[name] as ComponentType<Record<string, unknown>>, props)
    const data = [{ day: 'a', p50: 1, range: [0, 2], n: 7 }, { day: 'b', p50: 2, range: [1, 3], n: 8 }]
    expect(render(
      probed.ComposedChart,
      { data },
      el('XAxis', { dataKey: 'day' }),
      createElement(Fragment, null, el('Area', { dataKey: 'range' }), el('Line', { dataKey: 'p50', name: 'P50' })),
      el('Bar', { dataKey: (r: { n: number }) => r.n, yAxisId: 'right' }),
      el('Line', {}),
    )).toEqual([{
      type: 'composed',
      categories: ['a', 'b'],
      series: [
        { name: 'range', data: [[0, 2], [1, 3]], axis: undefined },
        { name: 'P50', data: [1, 2], axis: undefined },
        { name: 'series 3', data: [7, 8], axis: 'right' },
      ],
      flags,
    }])
  })

  it('records recharts pies from their Pie child', () => {
    const recharts = lib(['LineChart', 'BarChart', 'AreaChart', 'ComposedChart', 'PieChart', 'ScatterChart', 'Line', 'Bar', 'Area', 'Scatter', 'Pie', 'XAxis', 'YAxis'])
    const probed = probeRecharts(recharts, target)
    const pie = createElement(recharts.Pie as ComponentType<Record<string, unknown>>, { data: [{ k: 'a', v: 2 }], nameKey: 'k', dataKey: 'v', innerRadius: 40 })
    expect(render(probed.PieChart, {}, pie)).toEqual([{ type: 'pie', data: [{ label: 'a', value: 2 }], flags: { ...flags, donut: true } }])
  })

  it('keeps library statics and the display name', () => {
    const LineChart = Object.assign(fake('LineChart'), { classes: { root: 'r' } })
    const probed = probeMantineCharts({ ...lib(['BarChart']), LineChart }, target) as Record<string, { displayName?: string; classes?: unknown }>
    expect(probed.LineChart.displayName).toBe('LineChart')
    expect(probed.LineChart.classes).toEqual({ root: 'r' })
  })
})
