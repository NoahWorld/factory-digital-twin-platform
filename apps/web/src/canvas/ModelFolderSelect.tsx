import { Select } from "../components/Select";
import type { modelCatalog } from "./model-catalog";

export function ModelFolderSelect({ catalog, onChange }: {
  catalog: ReturnType<typeof modelCatalog>;
  onChange: (folder: string) => void;
}) {
  return (
    <Select className="model-folder-select" aria-label="线上模型目录" value={catalog.folder} onValueChange={onChange}>
      <option value="">全部目录</option>
      {catalog.folders.map((folder) => <option key={folder} value={folder}>{folder}</option>)}
    </Select>
  );
}
