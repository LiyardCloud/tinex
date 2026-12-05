// Home: widget registry, widgets and per-breakpoint layouts (prototype components/dashboard).
export { Dashboard } from './dashboard';
export { LAYOUTS, MOBILE_LAYOUT, DESK_ROWS, WIDGETS, type WidgetId } from './registry';
export { buildCtx, collectAlerts, dashStage, type DashCtx, type DashStage } from './widgets';
