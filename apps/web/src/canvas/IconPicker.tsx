import { useMemo, useRef, useState } from "react";
import { getIcon, iconCatalog, iconCategories, iconSections, isIconId, type IconId } from "../../../../shared/icon-catalog";
import { Select } from "../components/Select";
import { LocalIcon } from "./LocalIcon";

const pageSize = 24;
const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[-_]+/g, " ").trim();

// Index once. Each page renders only its own SVGs, regardless of catalog size.
const counts = new Map<string, number>();
const sectionOf = new Map(Object.entries(iconSections).flatMap(([section, names]) =>
  names.map((name) => [name, section] as const)));
const entries = iconCatalog.map(({ id, label, category, keywords }) => {
  const rank = counts.get(category) ?? 0;
  counts.set(category, rank + 1);
  const section = sectionOf.get(category)!;
  // The internal file prefix is not an industry tag. Keep full IDs searchable by exact match.
  const text = normalize([label, category, section, keywords, id.replace(/^smt-/, "")].join(" "));
  return { id, label, category, section, text, rank };
});
// An unfiltered first page offers a cross-section of the library, rather than a single process.
entries.sort((a, b) => a.rank - b.rank);
const sectionNames = ["全部", ...Object.keys(iconSections)];

export function IconPicker({ value, onChange, disabled, allowNone = false }: {
  value: string; onChange: (id: IconId | "none") => void; disabled: boolean; allowNone?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [section, setSection] = useState("全部");
  const categoryNames = section === "全部" ? iconCategories : iconSections[section];
  const [category, setCategory] = useState("全部");
  const [page, setPage] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const current = isIconId(value) ? getIcon(value) : null;
  const matches = useMemo(() => {
    const words = normalize(search).split(/\s+/).filter(Boolean);
    return entries.filter((entry) =>
      (section === "全部" || entry.section === section)
      && (category === "全部" || entry.category === category)
      && (entry.id === search.trim().toLowerCase() || words.every((word) => entry.text.includes(word))));
  }, [section, category, search]);
  const pages = Math.ceil(matches.length / pageSize);
  const visible = matches.slice(page * pageSize, (page + 1) * pageSize);
  function reset() {
    setSearch("");
    setSection("全部");
    setCategory("全部");
    setPage(0);
  }

  return <div className="icon-picker">
    <div className="icon-picker-current">
      {current ? <button type="button" title={`在图标库定位「${current.label}」`}
        aria-label={`定位当前图标 ${current.label}`} onClick={() => {
          const siblings = entries.filter((entry) => entry.category === current.category);
          setSearch("");
          setSection(sectionOf.get(current.category)!);
          setCategory(current.category);
          setPage(Math.floor(siblings.findIndex((entry) => entry.id === current.id) / pageSize));
          requestAnimationFrame(() => {
            grid.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
          });
        }}>
        <LocalIcon name={current.id} size={26} strokeWidth={1.6} />
        <strong>{current.label}</strong><span>定位</span>
      </button> : null}
      {allowNone ? <button type="button" className="icon-picker-none" disabled={disabled}
        aria-pressed={value === "none"} onClick={() => onChange("none")}>不显示图标</button> : null}
    </div>
    <div className="icon-picker-search">
      <LocalIcon name="search" size={16} />
      <input type="search" aria-label="搜索图标" placeholder="搜索名称、工序或缩写，如 AOI"
        value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} />
    </div>
    <div className="icon-picker-sections" role="group" aria-label="图标用途">
      {sectionNames.map((name) =>
        <button key={name} type="button" aria-pressed={section === name}
          onClick={() => { setSection(name); setCategory("全部"); setPage(0); }}>{name}</button>)}
    </div>
    <div className="icon-picker-filter">
      <Select aria-label="图标分类" value={category} onValueChange={(next) => { setCategory(next); setPage(0); }}>
        <option value="全部">全部分类</option>
        {categoryNames.map((name) => <option key={name} value={name}>{name} · {counts.get(name)}</option>)}
      </Select>
      <span role="status">{matches.length} 个</span>
      {(search || section !== "全部" || category !== "全部") && <button type="button" onClick={reset}>重置</button>}
    </div>
    {visible.length ? <div key={`${section}-${category}-${search}-${page}`} ref={grid} className="icon-picker-grid" role="group" aria-label="本地图标库">
      {visible.map(({ id, label, category: group }) =>
        <button key={id} type="button" aria-label={label} title={`${group} · ${label}`}
          aria-pressed={value === id} disabled={disabled} onClick={() => onChange(id)}>
          <LocalIcon name={id} size={28} strokeWidth={1.6} />
          <span>{label}</span>
        </button>)}
    </div> : <p className="icon-picker-empty" role="status">没有匹配的图标，请更换关键词或分类。</p>}
    {pages > 1 && <div className="icon-picker-pages">
      <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>上一页</button>
      <Select aria-label="图标页码" value={page} onValueChange={(next) => setPage(Number(next))}>
        {Array.from({ length: pages }, (_, index) =>
          <option key={index} value={index}>{index + 1} / {pages}</option>)}
      </Select>
      <button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>下一页</button>
    </div>}
  </div>;
}
