# cursor/canvas API

Generated from the shim's SDK `.d.ts` (`npx vitest -u src/util/apiSheet.test.ts`). `?` marks optional props; a `{a, b}` value is an object with those keys. On the web every component also forwards native attributes (`id`, `className`, `data-*`, `aria-*`); the IDE drops them. React's `useState`, `useEffect`, `useMemo`, `useRef` are re-exported too.

## Components

- **BarChart** beginAtZero?: boolean, yMin?: number, yMax?: number, referenceLines?: ChartReferenceLine[], categories?: string[], series?: ChartSeries[], height?: number, stacked?: boolean, horizontal?: boolean, normalized?: boolean, valueSuffix?: string, valuePrefix?: string, showValues?: boolean, style?: CSSProperties
- **Button** children?: ReactNode, variant?: "primary" | "secondary" | "ghost", disabled?: boolean, type?: "button" | "submit" | "reset", style?: CSSProperties, onClick?: () => void
- **Callout** children?: ReactNode, tone?: CalloutTone, title?: ReactNode, icon?: ReactNode, style?: CSSProperties
- **Card** children?: ReactNode, variant?: CardVariant, size?: CardSize, stickyHeader?: boolean, collapsible?: boolean, defaultOpen?: boolean, open?: boolean, onOpenChange?: (open: boolean) => void, style?: CSSProperties
- **CardBody** children?: ReactNode, style?: CSSProperties
- **CardHeader** children?: ReactNode, trailing?: ReactNode, style?: CSSProperties
- **Checkbox** checked?: boolean, onChange?: (checked: boolean) => void, disabled?: boolean, label?: ReactNode, style?: CSSProperties
- **Code** children?: ReactNode, style?: CSSProperties
- **CollapsibleSection** title: string, leading?: ReactNode, count?: number, trailing?: ReactNode, children?: ReactNode, defaultOpen?: boolean, style?: CSSProperties
- **DiffStats** additions?: number, deletions?: number, style?: CSSProperties
- **DiffView** lines?: DiffLineData[], path?: string, language?: string, showLineNumbers?: boolean, coloredLineNumbers?: boolean, showAccentStrip?: boolean, style?: CSSProperties
- **Divider** style?: CSSProperties
- **Grid** children?: ReactNode, columns: number | string, gap?: number, align?: "start" | "center" | "end" | "stretch", style?: CSSProperties
- **H1** children?: ReactNode, style?: CSSProperties
- **H2** children?: ReactNode, style?: CSSProperties
- **H3** children?: ReactNode, style?: CSSProperties
- **IconButton** children: ReactNode, onClick?: () => void, disabled?: boolean, title?: string, variant?: "default" | "circle", size?: "sm" | "md", style?: CSSProperties
- **LineChart** beginAtZero?: boolean, yMin?: number, yMax?: number, referenceLines?: ChartReferenceLine[], categories?: string[], series?: ChartSeries[], height?: number, fill?: boolean, valueSuffix?: string, valuePrefix?: string, showValues?: boolean, showHoverGuide?: boolean, style?: CSSProperties
- **Link** children?: ReactNode, href: string, style?: CSSProperties
- **PieChart** data?: Array<ChartDataPoint & { tone?: ChartTone }>, size?: number, donut?: boolean, style?: CSSProperties
- **Pill** children?: ReactNode, active?: boolean, tone?: PillTone, size?: PillSize, leadingContent?: ReactNode, keyboardHint?: string, disabled?: boolean, title?: string, style?: CSSProperties, onClick?: () => void
- **Row** children?: ReactNode, gap?: number, align?: "start" | "center" | "end" | "stretch", justify?: "start" | "center" | "end" | "space-between", wrap?: boolean, style?: CSSProperties
- **Select** value?: string, onChange?: (value: string) => void, options?: SelectOption[], placeholder?: string, disabled?: boolean, style?: CSSProperties
- **Spacer** (no props)
- **Stack** children?: ReactNode, gap?: number, style?: CSSProperties
- **Stat** value: ReactNode, label: string, tone?: StatTone, style?: CSSProperties
- **Swatch** color: Color, style?: CSSProperties
- **Table** headers?: ReactNode[], rows?: ReactNode[][], columnAlign?: Array<TableColumnAlign | undefined>, rowTone?: Array<TableRowTone | undefined>, framed?: boolean, striped?: boolean, stickyHeader?: boolean, style?: CSSProperties, emptyMessage?: ReactNode
- **Text** children?: ReactNode, tone?: "primary" | "secondary" | "tertiary" | "quaternary", size?: "body" | "small", as?: "p" | "span", weight?: TextWeight, italic?: boolean, truncate?: boolean | "start" | "end", style?: CSSProperties
- **TextArea** value?: string, onChange?: (value: string) => void, placeholder?: string, disabled?: boolean, rows?: number, style?: CSSProperties
- **TextInput** value?: string, onChange?: (value: string) => void, placeholder?: string, disabled?: boolean, type?: "text" | "email" | "password" | "number" | "url" | "search", style?: CSSProperties
- **TodoList** todos?: readonly TodoItem[], dimmedTodoIds?: ReadonlySet<string>, onTodoClick?: (todo: TodoItem) => void, style?: CSSProperties
- **TodoListCard** todos?: readonly TodoItem[], dimmedTodoIds?: ReadonlySet<string>, defaultExpanded?: boolean, onTodoClick?: (todo: TodoItem) => void, style?: CSSProperties
- **Toggle** checked?: boolean, onChange?: (checked: boolean) => void, disabled?: boolean, size?: "sm" | "md", style?: CSSProperties
- **UsageBar** segments: readonly UsageBarSegment[], total: number, topLeftLabel?: ReactNode, topRightLabel?: ReactNode, style?: CSSProperties

## Hooks

- `useCanvasAction(): (action: CanvasAction) => void`
- `useCanvasState<T>(key: string, defaultValue: T): [T, SetCanvasState<T>]`
- `useHostTheme(): CanvasHostTheme`

## Shapes

- `CalloutTone` = "info" | "success" | "warning" | "danger" | "neutral"
- `CanvasAction` = | { type: 'openAgent'; agentId: string } | { type: 'newComposerChat'; userPrompt?: string } | { typ…
- `CanvasHostTheme` kind: string, brand: CanvasHostThemeBrand, tokens: CanvasTokens, palette: CanvasPalette, radius: CanvasRadius, typography: CanvasTypography, chart: {palette, sequence}, bg: {editor, chrome, elevated}, text: {primary, secondary, tertiary, quaternary, link, onAccent}, stroke: {primary, secondary, tertiary, focused}, fill: {primary, secondary, tertiary, quaternary}, accent: {primary, control, controlHover}, diff: {insertedLine, removedLine, stripAdded, stripRemoved}, category: CategoryPalette
- `CanvasHostThemeBrand` = "cursor" | "grok"
- `CanvasPalette` {foreground, foregroundSecondary, foregroundTertiary, foregroundQuaternary, editor, chrome, sidebar, elevated, fillPrimary, fillSecondary, fillTertiary, fillQuaternary, …}, each: string
- `CanvasTokens` bg: {editor, chrome, elevated}, text: {primary, secondary, tertiary, quaternary, link, onAccent}, stroke: {primary, secondary, tertiary, focused}, fill: {primary, secondary, tertiary, quaternary}, accent: {primary, control, controlHover}, diff: {insertedLine, removedLine, stripAdded, stripRemoved}, category: CategoryPalette
- `CardSize` = "base" | "lg"
- `CardVariant` = "default" | "borderless"
- `CategoryPalette` = Readonly<Record<Color, string>>
- `ChartDataPoint` label: string, value: number
- `ChartPalette` = { readonly [K in keyof typeof chartPalette]: string }
- `ChartReferenceLine` value: number, label?: string, tone?: ChartTone
- `ChartSeries` name: string, data: number[], tone?: ChartTone
- `ChartTone` = "success" | "danger" | "warning" | "info" | "neutral"
- `Color` = "gray" | "purple" | "green" | "yellow" | "cyan" | "pink" | "blue" | "orange" | "red"
- `DAGLayoutEdge` from: string, to: string, sourceX: number, sourceY: number, targetX: number, targetY: number, isBackEdge: boolean
- `DAGLayoutNode` id: string, x: number, y: number, rank: number, order: number
- `DAGLayoutOptions` nodes?: Array<{ id: string }>, edges?: Array<{ from: string; to: string }>, direction?: "vertical" | "horizontal", nodeWidth?: number, nodeHeight?: number, rankGap?: number, nodeGap?: number, padding?: number
- `DAGLayoutRank` rank: number, x: number, y: number, width: number, height: number, nodeIds: string[]
- `DAGLayoutResult` nodes: DAGLayoutNode[], edges: DAGLayoutEdge[], ranks: DAGLayoutRank[], direction: "vertical" | "horizontal", width: number, height: number
- `DiffLineData` type: DiffLineType, content: string, lineNumber?: number
- `DiffLineType` = "added" | "removed" | "unchanged"
- `PillSize` = "sm" | "md"
- `PillTone` = "neutral" | "added" | "deleted" | "renamed" | "success" | "warning" | "info"
- `SelectOption` value: string, label: string, disabled?: boolean
- `SetCanvasState` = (action: T | ((prev: T) => T)) => void
- `StatTone` = "success" | "danger" | "warning" | "info"
- `TableColumnAlign` = "left" | "center" | "right"
- `TableRowTone` = "success" | "danger" | "warning" | "info" | "neutral"
- `TextWeight` = "normal" | "medium" | "semibold" | "bold"
- `TodoItem` id: string, content: string, status: TodoStatus
- `TodoStatus` = "pending" | "in_progress" | "completed" | "cancelled"
- `UsageBarSegment` id: string, value: number, color?: Color
