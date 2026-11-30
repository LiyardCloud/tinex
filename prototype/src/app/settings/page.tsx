"use client";

import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { toastManager } from "@/components/ui/toast";
import { mockActions } from "@/lib/mock/store";
import { CURRENCIES, type Currency } from "@/lib/mock/types";
import { LOCALES, type LocaleId, setPrefs, type Theme, usePrefs } from "@/lib/prefs";
import { t } from "@/lib/i18n";

const currencyItems = CURRENCIES.map((c) => ({ value: c, label: c }));
const localeItems = LOCALES.map((l) => ({ value: l.id, label: l.label }));

/** Prototype-only settings needed to review the screens. Full settings design is TNX-30. */
export default function SettingsPage() {
  const prefs = usePrefs();

  return (
    <Page title={t.nav.settings}>
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>{t.settings.appearance}</CardTitle>
          </CardHeader>
          <CardPanel>
            <Field>
              <FieldLabel>{t.settings.theme}</FieldLabel>
              <SegmentedControl>
                {(["dark", "light"] as Theme[]).map((th) => (
                  <SegmentedControlItem
                    key={th}
                    data-checked={prefs.theme === th ? "" : undefined}
                    aria-pressed={prefs.theme === th}
                    onClick={() => setPrefs({ theme: th })}
                  >
                    {th === "dark" ? t.settings.dark : t.settings.light}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
            </Field>
          </CardPanel>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t.settings.format}</CardTitle>
          </CardHeader>
          <CardPanel className="flex flex-col gap-4">
            <Field>
              <FieldLabel>{t.settings.baseCurrency}</FieldLabel>
              <Select items={currencyItems} value={prefs.baseCurrency} onValueChange={(v) => setPrefs({ baseCurrency: v as Currency })}>
                <SelectTrigger className="max-w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {currencyItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              <FieldDescription>{t.settings.baseCurrencyHint}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel>{t.settings.numberFormat}</FieldLabel>
              <Select items={localeItems} value={prefs.locale} onValueChange={(v) => setPrefs({ locale: v as LocaleId })}>
                <SelectTrigger className="max-w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {localeItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </Field>
          </CardPanel>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t.settings.data}</CardTitle>
            <CardDescription>{t.settings.resetHint}</CardDescription>
          </CardHeader>
          <CardPanel>
            <Button
              variant="destructive-outline"
              onClick={() => {
                mockActions.resetToSeed();
                toastManager.add({ title: t.settings.resetDone, type: "success" });
              }}
            >
              {t.settings.reset}
            </Button>
          </CardPanel>
        </Card>
      </div>
    </Page>
  );
}
