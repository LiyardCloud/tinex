import { ComingSoon, Page } from "@/components/page";
import { t } from "@/lib/i18n";

export default function ScheduledPage() {
  return (
    <Page title={t.nav.scheduled}>
      <ComingSoon ticket="TNX-29 · scheduled payments forecast" />
    </Page>
  );
}
