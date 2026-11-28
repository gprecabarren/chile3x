import { ActionAnchor } from "./ActionButton";
import { ActionIcon } from "./ActionIcon";
import { PanelSectionSearch, type PanelSearchEntry } from "./PanelSectionSearch";

export function PanelToolbarTools({ panel, entries }: { panel: "admin" | "account"; entries: PanelSearchEntry[] }) {
  return <div className="panel-toolbar-tools">
    <PanelSectionSearch entries={entries} />
    <ActionAnchor className={panel + "-view-site"} href="/">
      <ActionIcon name="back" /><span>Volver a la página principal</span>
    </ActionAnchor>
  </div>;
}
