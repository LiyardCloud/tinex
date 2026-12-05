import { Landing } from "@/modules/welcome";

/** Signed-out landing (TNX-99). Signed-in visitors see it too; Home sends signed-out visitors here. */
export default function WelcomePage() {
  return <Landing />;
}
