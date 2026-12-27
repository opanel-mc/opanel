import type { MonitorData, MonitorHistoryPoint, MonitorHistoryResponse } from "@/lib/types";
import { format } from "date-format-parse";

export type MonitorMetric = keyof MonitorData;

export type MonitorHistoryChartData = {
  timestamp: number
  durationMs: number
  sampleCount: number
} & Record<MonitorMetric, number | null>;

export interface MonitorHistoryRange {
  from: number
  to: number
}

const EMPTY_METRICS: Record<MonitorMetric, null> = {
  cpu: null,
  memory: null,
  jvmMemory: null,
  tps: null,
  networkUpload: null,
  networkDownload: null,
  diskRead: null,
  diskWrite: null
};

function pointToChartData(point: MonitorHistoryPoint): MonitorHistoryChartData {
  return {
    timestamp: point.timestamp,
    durationMs: point.durationMs,
    sampleCount: point.sampleCount,
    ...point.average
  };
}

export function fillMonitorHistoryGaps(response: MonitorHistoryResponse): MonitorHistoryChartData[] {
  if(response.points.length === 0 || response.resolutionMs <= 0) return [];

  const points = [...response.points].sort((a, b) => a.timestamp - b.timestamp);
  const pointByTimestamp = new Map(points.map((point) => [point.timestamp, point]));
  const firstTimestamp = points[0].timestamp;
  const lastTimestamp = points[points.length - 1].timestamp;
  const result: MonitorHistoryChartData[] = [];

  for(
    let timestamp = firstTimestamp;
    timestamp <= lastTimestamp;
    timestamp += response.resolutionMs
  ) {
    const point = pointByTimestamp.get(timestamp);
    result.push(
      point
      ? pointToChartData(point)
      : {
        timestamp,
        durationMs: response.resolutionMs,
        sampleCount: 0,
        ...EMPTY_METRICS
      }
    );
  }

  return result;
}

export function getMonitorHistoryAverage(
  data: MonitorHistoryChartData[],
  metric: MonitorMetric
): number | null {
  let sum = 0;
  let sampleCount = 0;

  // Use the detail data queried for the selected range, weighting each bucket by its samples.
  for(const point of data) {
    const value = point[metric];
    if(value === null || !Number.isFinite(value) || point.sampleCount <= 0) continue;

    sum += value * point.sampleCount;
    sampleCount += point.sampleCount;
  }

  return sampleCount > 0 ? sum / sampleCount : null;
}

export function getMonitorHistoryRange(
  data: MonitorHistoryChartData[],
  startIndex: number,
  endIndex: number,
  maximumTo: number
): MonitorHistoryRange | null {
  if(data.length === 0) return null;

  const safeStartIndex = Math.max(0, Math.min(startIndex, data.length - 1));
  const safeEndIndex = Math.max(safeStartIndex, Math.min(endIndex, data.length - 1));
  const start = data[safeStartIndex];
  const end = data[safeEndIndex];
  const to = Math.min(maximumTo, end.timestamp + end.durationMs);

  if(start.timestamp >= to) return null;
  return { from: start.timestamp, to };
}

export function formatMonitorHistoryRange(range: MonitorHistoryRange, showSeconds = false): string {
  const pattern = showSeconds ? "YYYY-MM-DD HH:mm:ss" : "YYYY-MM-DD HH:mm";
  return `${format(new Date(range.from), pattern)} – ${format(new Date(range.to), pattern)}`;
}

export function formatMonitorHistoryResolution(resolutionMs: number): string {
  const seconds = Math.round(resolutionMs / 1000);
  if(seconds < 60) return `${seconds}s`;
  if(seconds < 3600) return `${Math.round(seconds / 60)}m`;
  if(seconds < 86400) return `${Math.round(seconds / 3600)}h`;
  return `${Math.round(seconds / 86400)}d`;
}

export function formatMonitorHistoryAxisTick(timestamp: number, span: number): string {
  const pattern = (
    span <= 24 * 60 * 60 * 1000
    ? "HH:mm"
    : span <= 180 * 24 * 60 * 60 * 1000
    ? "MM-DD"
    : "YYYY-MM"
  );
  return format(new Date(timestamp), pattern);
}

export function formatMonitorHistoryTooltip(
  payload: readonly { payload?: unknown }[] | undefined
): string {
  const value = payload?.[0]?.payload as Partial<MonitorHistoryChartData> | undefined;
  if(
    typeof value?.timestamp !== "number"
    || typeof value.durationMs !== "number"
  ) return "";

  return formatMonitorHistoryRange({
    from: value.timestamp,
    to: value.timestamp + value.durationMs
  }, value.durationMs < 60_000);
}
