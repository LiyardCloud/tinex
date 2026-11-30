import { ComingSoon, Page } from "@/components/page";
import { t } from "@/lib/i18n";

export default function BudgetsPage() {
  return (
    <Page title={t.nav.budgets}>
      <ComingSoon ticket="TNX-29 · budgets" />
    </Page>
  );
}
