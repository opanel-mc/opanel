import type { EconomyAccount } from "@/lib/types";
import { memo, useContext } from "react";
import { ChartColumn } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis
} from "recharts";
import { FunctionalCard } from "@/components/functional-card";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { EconomyContext } from "@/contexts/api-context";
import { $ } from "@/lib/i18n";
import { getSettings } from "@/lib/settings";

const MAX_POSITIVE_RANGES = 5;

export function getBalanceDistribution(accounts: EconomyAccount[]) {
  const balances = accounts.flatMap((account) => account.status === "AVAILABLE" ? [account.balance] : []);
  const negative = balances.filter((balance) => balance < 0).length;
  const zero = balances.filter((balance) => balance === 0).length;
  const positive = balances.filter((balance) => balance > 0);
  const ranges: { label: string, range: string, players: number }[] = [];
  if(negative) ranges.push({ label: "< 0", range: "< 0", players: negative });
  if(zero) ranges.push({ label: "0", range: "0", players: zero });
  if(!positive.length) return ranges;

  const format = new Intl.NumberFormat(getSettings("system.language"), {
    notation: "compact",
    maximumSignificantDigits: 3
  });
  const max = positive.reduce((max, balance) => Math.max(max, balance), 0);
  // Round the interval up to one significant digit, keeping integer balances in whole units.
  const magnitude = 10 ** Math.floor(Math.log10(max / MAX_POSITIVE_RANGES)) || Number.MIN_VALUE;
  const unit = positive.every(Number.isInteger) ? Math.max(1, magnitude) : magnitude;
  const step = Math.ceil(max / unit / MAX_POSITIVE_RANGES) * unit;
  let lower = 0;
  for(let i = 1; i <= MAX_POSITIVE_RANGES; i++) {
    const rounded = Number((step * i).toPrecision(2));
    // The last rounded boundary can be just below the largest balance.
    const upper = !Number.isFinite(rounded) || (i === MAX_POSITIVE_RANGES && rounded < max) ? max : rounded;
    const players = positive.filter((balance) => balance > lower && balance <= upper).length;
    ranges.push({
      label: `${format.format(lower)}–${format.format(upper)}`,
      range: `(${lower}, ${upper}]`,
      players
    });
    if(upper >= max) break;
    lower = upper;
  }
  return ranges;
}

export const BalanceChartCard = memo(function BalanceChartCard() {
  const { accounts } = useContext(EconomyContext)!;
  const data = getBalanceDistribution(accounts);

  return (
    <FunctionalCard
      title={$("economy.distribution.title")}
      icon={ChartColumn}
      className="@min-[800px]:col-span-2"
      innerClassName="px-4 pb-4">
      {
        data.length
        ? (
          <ChartContainer
            config={{ players: { label: $("economy.distribution.players"), color: "var(--color-highlight-primary)" } }}
            className="w-full h-48">
            <BarChart accessibilityLayer data={data} margin={{ top: 12, right: 8, bottom: 6 }}>
              <CartesianGrid vertical={false} stroke="var(--border)"/>
              <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={8}/>
              <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={36}/>
              <ChartTooltip
                cursor={false}
                content={(
                  <ChartTooltipContent
                    labelFormatter={(_, payload) => payload[0]?.payload.range}
                    indicator="line"/>
                )}/>
              <Bar
                dataKey="players"
                fill="var(--color-players)"
                radius={[5, 5, 0, 0]}
                maxBarSize={64}
                isAnimationActive={false}/>
            </BarChart>
          </ChartContainer>
        )
        : <div className="h-48 flex justify-center items-center text-sm text-muted-foreground">{$("table.empty")}</div>
      }
    </FunctionalCard>
  );
});
