import { ComingSoon, Page } from "@/components/page";
import { t } from "@/lib/i18n";

export default function CategoriesPage() {
  return (
    <Page title={t.nav.categories}>
      <ComingSoon ticket="TNX-30 · categories" />
    </Page>
  );
}
