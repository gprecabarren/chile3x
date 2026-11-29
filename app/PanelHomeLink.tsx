import { ActionAnchor } from "./ActionButton";
import { ActionIcon } from "./ActionIcon";

export function PanelHomeLink({ panel }: { panel: "admin" | "account" }) {
  return <ActionAnchor className={panel + "-view-site"} href="/">
    <ActionIcon name="back" /><span>Volver a la página principal</span>
  </ActionAnchor>;
}
