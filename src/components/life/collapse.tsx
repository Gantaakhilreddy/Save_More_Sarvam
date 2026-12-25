import type { ReactNode } from "react";

export function Collapse({ open, id, children }: { open: boolean; id?: string; children: ReactNode }) {
  return (
    <div id={id} className="collapse-region" data-open={open} inert={!open} aria-hidden={!open}>
      <div className="collapse-inner">{children}</div>
    </div>
  );
}
