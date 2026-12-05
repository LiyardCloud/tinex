"use client";

import { Fragment } from "react";
import type { MockData } from "@/lib/mock/types";
import { usePrefs } from "@/lib/prefs";
import { LAYOUTS, type WidgetId, WIDGETS } from "./registry";
import { type Breakpoint, buildCtx, dashStage } from "./widgets";

/** Renders the mobile and the desktop layout; CSS shows one of them. Disabled widgets drop out of both. */
export function Dashboard({ data }: { data: MockData }) {
  const { baseCurrency } = usePrefs();
  const ctx = buildCtx(data, baseCurrency);
  const layout = LAYOUTS[dashStage(data)];
  const render = (ids: WidgetId[], bp: Breakpoint) =>
    ids.filter((id) => WIDGETS[id].enabled).map((id) => <Fragment key={id}>{WIDGETS[id].render(ctx, bp)}</Fragment>);

  return (
    <>
      <div className="flex flex-col gap-5 md:hidden">{render(layout.mobile, "mobile")}</div>
      <div className="hidden flex-col gap-6 md:flex">
        {layout.desk.map((row, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] items-start gap-6">
            <div className="flex min-w-0 flex-col gap-6">{render(row.main, "desktop")}</div>
            <div className="flex min-w-0 flex-col gap-6">{render(row.rail, "desktop")}</div>
          </div>
        ))}
      </div>
    </>
  );
}
