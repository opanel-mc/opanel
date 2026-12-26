import type { ActivityData } from "@/lib/types";
import { format, isValidDate, parse } from "date-format-parse";

const MIN_ACTIVITY_DATA_LENGTH = 30;

export function parseActivityDate(dateText: string | null): Date | null {
  if(!dateText) return null;

  const date = parse(dateText, "YYYY-MM-DDTHH:mm:ss");
  if(!isValidDate(date)) return null;

  date.setHours(0, 0, 0, 0);
  return date;
}

function addDays(date: Date, days: number): Date {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + days);
  return nextDate;
}

function createEmptyActivity(date: Date): ActivityData {
  return {
    date: format(date, "YYYY-MM-DD[T00:00:00]"),
    players: []
  };
}

export function fillActivityData(activities: ActivityData[]): ActivityData[] {
  const filledActivities: ActivityData[] = [];
  let previousDate: Date | null = null;

  for(const activity of activities) {
    const currentDate = parseActivityDate(activity.date);

    if(previousDate && currentDate) {
      let missingDate = addDays(previousDate, 1);

      while(missingDate < currentDate) {
        filledActivities.push(createEmptyActivity(missingDate));
        missingDate = addDays(missingDate, 1);
      }
    }

    filledActivities.push(activity);
    previousDate = currentDate;
  }

  const firstDate = filledActivities
    .map((activity) => parseActivityDate(activity.date))
    .find((date) => date !== null);
  let paddingDate = firstDate ?? addDays(new Date(), 1);

  while(filledActivities.length < MIN_ACTIVITY_DATA_LENGTH) {
    paddingDate = addDays(paddingDate, -1);
    filledActivities.unshift(createEmptyActivity(paddingDate));
  }

  return filledActivities;
}
