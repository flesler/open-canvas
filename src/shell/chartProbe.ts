/**
 * Outline build only: wraps `@mantine/charts` and `recharts` chart components so they record their
 * data like the `cursor/canvas` probe, and tag their root element through a ref (see `chartProbePlugin`).
 */
import { Children, createElement, Fragment, isValidElement, useCallback, useId } from 'react'
import type { ComponentType, ReactNode, Ref } from 'react'

export type ChartProbeTarget = { global: string; attr: string }

/** Same shape the `cursor/canvas` probe records; `outlineEval` reads it. */
type ChartRecord = {
  type: 'line' | 'bar' | 'area' | 'composed' | 'scatter' | 'pie';
  categories?: unknown[];
  /** `axis`: a value axis other than the default one. */
  series?: Array<{ name?: unknown; data?: unknown[]; axis?: string }>;
  data?: Array<{ label?: unknown; value?: unknown }>;
  flags: { fill: boolean; donut: boolean; horizontal: boolean; stacked?: boolean; normalized?: boolean };
  /** Reference lines: label plus the value-axis position (`SLO` at `99.9`). */
  guides?: Array<{ label?: unknown; value?: unknown }>;
  /** `file:line:col` of the chart's JSX, tagged by `chartSourcePlugin`. */
  src?: string;
  /** A `cursor/canvas` chart, whose props differ from the libraries' (no `withDots`). */
  sdk?: boolean
}

type Row = Record<string, unknown>
type Props = Record<string, unknown> & { ref?: Ref<Element>; children?: ReactNode }
type Lib = Record<string, unknown>
type Read = (props: Props) => ChartRecord

const NO_FLAGS = { fill: false, donut: false, horizontal: false }
/** Keys of a component object that belong to React, not to the library's statics (`extend`, `classes`). */
const REACT_KEYS = new Set(['$$typeof', 'render', 'type', 'compare', 'defaultProps', 'propTypes', 'displayName'])

const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((r): r is Row => typeof r === 'object' && r !== null) : [])

function guideList(v: unknown): ChartRecord['guides'] {
  const out: NonNullable<ChartRecord['guides']> = []
  for (const line of rows(v)) {
    const value = line.value ?? line.y ?? line.x
    if (line.label == null && value == null) {
      continue
    }
    out.push({ label: line.label, value })
  }
  return out.length ? out : undefined
}
const valueOf = (row: Row, key: unknown): unknown => (typeof key === 'function' ? (key as (r: Row) => unknown)(row) : row[String(key)])

function assignRef(ref: Ref<Element> | undefined, el: Element | null): void {
  if (typeof ref === 'function') {
    ref(el)
  } else if (ref) {
    ref.current = el
  }
}

function probe(Chart: unknown, target: ChartProbeTarget, read: Read): unknown {
  function Probed(props: Props) {
    const id = useId()
    const store = ((globalThis as Record<string, unknown>)[target.global] ??= {}) as Record<string, ChartRecord>
    const src = props['data-oc-src']
    store[id] = { ...read(props), ...(typeof src === 'string' ? { src } : {}) }
    const userRef = props.ref
    // Keeps an id already on the element: the outer probe (e.g. a `cursor/canvas` host) wins.
    const ref = useCallback((el: Element | null) => {
      if (el && !el.hasAttribute(target.attr)) {
        el.setAttribute(target.attr, id)
      }
      assignRef(userRef, el)
    }, [id, userRef])
    return createElement(Chart as ComponentType<Props>, { ...props, ref })
  }
  const named = Chart as { displayName?: string; name?: string }
  Probed.displayName = named.displayName || named.name
  for (const [key, value] of Object.entries(Chart as object)) {
    if (!REACT_KEYS.has(key)) {
      Object.assign(Probed, { [key]: value })
    }
  }
  return Probed
}

function probeAll(lib: Lib, target: ChartProbeTarget, readers: Record<string, Read>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(readers).map(([name, read]) => [name, lib[name] && probe(lib[name], target, read)]))
}

/** Mantine: `data` rows, `dataKey` names the category column, `series[].name` the value column. */
export function probeMantineCharts(lib: Lib, target: ChartProbeTarget): Record<string, unknown> {
  const cartesian = (type: ChartRecord['type']): Read => (p) => {
    const data = rows(p.data)
    const guides = guideList(p.referenceLines)
    return {
      type,
      categories: data.map(r => valueOf(r, p.dataKey)),
      series: rows(p.series).map(s => ({ name: s.label ?? s.name, data: data.map(r => valueOf(r, s.name)), axis: s.yAxisId === 'right' ? 'right' : undefined })),
      flags: {
        ...NO_FLAGS,
        horizontal: p.orientation === 'vertical',
        ...(p.type === 'stacked' ? { stacked: true } : {}),
        ...(p.type === 'percent' ? { normalized: true } : {}),
      },
      ...(guides ? { guides } : {}),
    }
  }
  const pie = (donut: boolean): Read => p => ({
    type: 'pie',
    data: rows(p.data).map(r => ({ label: r.name, value: r.value })),
    flags: { ...NO_FLAGS, donut },
  })
  return probeAll(lib, target, {
    LineChart: cartesian('line'),
    BarChart: cartesian('bar'),
    AreaChart: cartesian('area'),
    CompositeChart: cartesian('composed'),
    PieChart: pie(false),
    DonutChart: pie(true),
    ScatterChart: (p) => {
      const y = (p.dataKey as { y?: unknown } | undefined)?.y ?? 'y'
      return { type: 'scatter', series: rows(p.data).map(s => ({ name: s.name, data: rows(s.data).map(r => valueOf(r, y)) })), flags: NO_FLAGS }
    },
    Sparkline: (p) => {
      const data = Array.isArray(p.data) ? p.data : []
      return { type: 'line', categories: data, series: [{ name: '', data }], flags: NO_FLAGS }
    },
  })
}

/** Recharts: rows on the chart, value columns on `<Line>`/`<Bar>`/`<Area>`/`<Scatter>`/`<Pie>` children. */
export function probeRecharts(lib: Lib, target: ChartProbeTarget): Record<string, unknown> {
  const children = (node: ReactNode): Array<{ type: unknown; props: Props }> => Children.toArray(node).flatMap((child) => {
    if (!isValidElement<Props>(child)) {
      return []
    }
    return child.type === Fragment ? children(child.props.children) : [{ type: child.type, props: child.props }]
  })
  const ofType = (p: Props, ...names: string[]) => children(p.children).filter(c => names.some(n => c.type === lib[n]))
  const seriesOf = (kids: Array<{ props: Props }>, data: Row[], key: (k: Props) => unknown) => kids
    .filter(k => key(k.props) !== undefined)
    .map((k, i) => ({
      name: k.props.name ?? (typeof key(k.props) === 'string' ? key(k.props) : `series ${i + 1}`),
      data: (k.props.data === undefined ? data : rows(k.props.data)).map(r => valueOf(r, key(k.props))),
      axis: k.props.yAxisId === undefined || k.props.yAxisId === 0 ? undefined : String(k.props.yAxisId),
    }))
  const cartesian = (type: ChartRecord['type']): Read => (p) => {
    const data = rows(p.data)
    const horizontal = p.layout === 'vertical'
    const axis = ofType(p, horizontal ? 'YAxis' : 'XAxis')[0]
    const guides = guideList([...ofType(p, 'ReferenceLine').map(k => k.props), ...rows(p.referenceLines)])
    return {
      type,
      categories: data.map(r => (axis?.props.dataKey === undefined ? undefined : valueOf(r, axis.props.dataKey))),
      series: seriesOf(ofType(p, 'Line', 'Bar', 'Area', 'Scatter'), data, k => k.dataKey),
      flags: { ...NO_FLAGS, horizontal },
      ...(guides ? { guides } : {}),
    }
  }
  return probeAll(lib, target, {
    LineChart: cartesian('line'),
    BarChart: cartesian('bar'),
    AreaChart: cartesian('area'),
    ComposedChart: cartesian('composed'),
    ScatterChart: (p) => {
      const y = ofType(p, 'YAxis')[0]?.props.dataKey ?? 'y'
      return { type: 'scatter', series: seriesOf(ofType(p, 'Scatter'), rows(p.data), () => y), flags: NO_FLAGS }
    },
    PieChart: (p) => {
      const pie = ofType(p, 'Pie')[0]?.props
      const data = rows(pie?.data ?? p.data)
      return {
        type: 'pie',
        data: data.map(r => ({ label: valueOf(r, pie?.nameKey ?? 'name'), value: valueOf(r, pie?.dataKey ?? 'value') })),
        flags: { ...NO_FLAGS, donut: Boolean(pie?.innerRadius) },
      }
    },
  })
}
