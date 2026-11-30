import { ComingSoon, Page } from "@/components/page";
import { t } from "@/lib/i18n";

export default function WishlistsPage() {
  return (
    <Page title={t.nav.wishlists}>
      <ComingSoon ticket="TNX-30 · wishlists" />
    </Page>
  );
}
