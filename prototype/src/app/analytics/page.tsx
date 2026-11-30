import { ComingSoon, Page } from "@/components/page";
import { t } from "@/lib/i18n";

export default function AnalyticsPage() {
  return (
    <Page title={t.nav.analytics}>
      <ComingSoon ticket="TNX-29 · analytics, runway, trends" />
    </Page>
  );
}
