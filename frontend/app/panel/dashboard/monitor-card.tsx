import Link from "next/link";
import { useContext, useEffect, useId, useRef } from "react";
import { Area, AreaChart, YAxis } from "recharts";
import { ArrowUpRight, Cpu, MemoryStick, Server } from "lucide-react";
import { Card } from "@/components/ui/card";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { MonitorContext } from "@/contexts/api-context";
import { $ } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { googleSansCode } from "@/lib/fonts";

// Keep the outgoing point and one more for overlapping updates off the left edge.
export const MONITOR_BUFFER_SIZE = 2;

const chartConfig = {
  cpu: {
    label: "CPU",
    icon: Cpu,
    color: "var(--color-foreground)"
  },
  memory: {
    label: $("dashboard.monitor.memory.title"),
    icon: MemoryStick,
    color: "var(--color-chart-2)"
  },
  tps: {
    label: "TPS",
    icon: Server,
    color: "var(--color-chart-3)"
  }
} satisfies ChartConfig;

export function MonitorCard({
  metric
}: Readonly<{
  metric: keyof typeof chartConfig
}>) {
  const data = useContext(MonitorContext);
  const value = data.at(-1)?.[metric];
  const { label, icon: Icon, color } = chartConfig[metric];
  const gradientId = useId();
  const chartRef = useRef<HTMLDivElement>(null);
  const previousDataRef = useRef(data);
  const remainingStepsRef = useRef(0);
  const intervals = data.length - 1;
  const visibleIntervals = intervals - MONITOR_BUFFER_SIZE;

  useEffect(() => {
    const chart = chartRef.current;
    // Live updates retain sample objects, while a fresh history replaces them all.
    const steps = previousDataRef.current.indexOf(data[0]);
    previousDataRef.current = data;

    if(
      !chart
      || visibleIntervals <= 0
      || steps <= 0
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      remainingStepsRef.current = 0;
      return;
    }

    const distance = Math.min(steps + remainingStepsRef.current, MONITOR_BUFFER_SIZE);
    const animation = chart.animate([
      { transform: `translateX(${100 * distance / intervals}%)` },
      { transform: "translateX(0)" }
    ], { duration: 400, easing: "ease-out" });

    return () => {
      const progress = animation.effect?.getComputedTiming().progress ?? 1;
      remainingStepsRef.current = distance * (1 - progress);
      animation.cancel();
    };
  }, [data, intervals, visibleIntervals]);

  return (
    <Card className="@container/metric p-0 rounded-sm gap-2 overflow-hidden">
      <Link
        href="/panel/monitor"
        className="px-6 @max-2xs/metric:px-4 pt-4 flex items-center gap-3 @max-2xs/metric:gap-2 group/metric">
        <Icon size={20} className="shrink-0"/>
        <h2 className="text-lg @max-2xs/metric:text-base font-semibold truncate" title={label}>{label}</h2>
        <ArrowUpRight size={18} className="ml-auto shrink-0 group-hover/metric:text-foreground text-muted-foreground"/>
      </Link>
      <div className={cn("px-6 @max-2xs/metric:px-4 text-[28px] font-semibold tabular-nums leading-8", googleSansCode.className)}>
        {
          value === undefined
          ? "—"
          : metric === "tps"
          ? value.toFixed(2)
          : `${value}%`
        }
      </div>
      <ChartContainer
        ref={chartRef}
        config={chartConfig}
        className="flex-1 min-h-0 self-end aspect-auto"
        style={{ width: visibleIntervals > 0 ? `${100 * intervals / visibleIntervals}%` : "100%" }}>
        <AreaChart
          accessibilityLayer
          data={data}
          margin={{ top: 6, left: 0, right: 0, bottom: 1 }}>
          <Area
            dataKey={metric}
            type="monotone"
            fill={`url(#${gradientId})`}
            stroke={color}
            strokeWidth="2"
            isAnimationActive={false}/>
          <YAxis hide domain={[0, metric === "tps" ? 20 : 100]}/>
          <ChartTooltip
            cursor={false}
            content={(
              <ChartTooltipContent
                hideLabel
                indicator="line"
                valueFormatter={(value) => metric === "tps" ? value : `${value}%`}/>
            )}/>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35}/>
              <stop offset="100%" stopColor={color} stopOpacity={0}/>
            </linearGradient>
          </defs>
        </AreaChart>
      </ChartContainer>
    </Card>
  );
}
