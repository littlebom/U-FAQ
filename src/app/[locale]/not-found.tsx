import { NotFoundView } from "@/shared/components/not-found-view";

/** Shown with HTTP 404 when a page under /[locale] calls notFound(): a missing, hidden or unpublished category or article. */
export default function PortalNotFound() {
  return <NotFoundView />;
}
