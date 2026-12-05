import { notFound } from "next/navigation";
import { DesignCatalog } from "./design-catalog";

// Component catalog for development; production builds answer 404 (TNX-85).
export default function DesignPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DesignCatalog />;
}
