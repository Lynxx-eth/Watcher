import { FICTION_NOTICE, FICTION_NOTICE_MORE } from "@watcher/shared/constants";

/**
 * Always-on notice. Rendered by every layout in both apps;
 * not dismissible by design.
 */
export function FictionBanner() {
  return (
    <div className="w-fiction" role="note">
      <span>{FICTION_NOTICE}</span>
      <span className="w-fiction__more">· {FICTION_NOTICE_MORE}</span>
    </div>
  );
}
