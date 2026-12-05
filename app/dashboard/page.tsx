import { redirect } from "next/navigation";

/** Home moved to «/» (TNX-89); old links and bookmarks land there. */
export default function DashboardRedirect() {
  redirect("/");
}
