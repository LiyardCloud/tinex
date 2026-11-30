import { ComingSoon, Page } from "@/components/page";
import { t } from "@/lib/i18n";

export default function ImportPage() {
  return (
    <Page title={t.nav.import}>
      <ComingSoon ticket="TNX-30 · import" />
    </Page>
  );
}
