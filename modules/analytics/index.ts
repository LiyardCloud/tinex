/**
 * Analytics Module
 * Export all analytics-related components and utilities
 */

export { default as SpendingInsights } from './SpendingInsights';
export { default as PresetSelector } from './PresetSelector';
export {
  analyzeSpendingTrend,
  findPeakWeek,
  calculateRecentTrend,
  type TrendDirection,
  type SpendingInsight,
} from './SpendingTrendAnalyzer';

// v2 (AN1): cards of /analytics and /analytics/transfers.
export {
  CategoriesCard,
  compareLabel,
  FxCard,
  InsightsCard,
  PairsCard,
  PeriodSummaryCard,
  RunwayCards,
  SpendingCard,
  TransferSummaryCard,
} from './analytics-cards';
