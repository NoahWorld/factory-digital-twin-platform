// Use CSV for the editable text snapshot. A one-column table must also preserve embedded commas.
export function editableTable(header: string[], rows: string[][]): string {
  return [header,...rows].map(row => row.map(value =>
    /[",\r\n]/.test(value) ? '"' + value.replaceAll('"','""') + '"' : value
  ).join(",")).join("\n");
}

// Excel copies tab-separated cells. CSV supports quoted delimiters and doubled quotes.
export function importRows(input: string, header: string[]): string[][] {
  if (input.length > 65536) throw new Error("粘贴内容过长，请分批处理");
  const text = input.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").replace(/\n+$/,"");
  if (!text.trim()) throw new Error("先粘贴数据");
  const separator = text.split("\n",1)[0].includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let cell = "", row: string[] = [], quoted = false, closed = false;
  for (let i=0; i<=text.length; i++) {
    const ch = text[i] ?? "\n";
    if (quoted) {
      if (ch === '"' && text[i+1] === '"') { cell += '"'; i++; }
      else if (ch === '"') { quoted = false; closed = true; }
      else cell += ch;
    } else if (ch === separator || ch === "\n") {
      row.push(cell.trim()); cell = ""; closed = false;
      if (ch === "\n") {
        if (row.length !== header.length) throw new Error("第 " + (rows.length+1) + " 行需要 " + header.length + " 列");
        rows.push(row); row = [];
      }
    } else if (closed) throw new Error("引号后的分隔符无效");
    else if (ch === '"' && !cell) quoted = true;
    else cell += ch;
  }
  if (quoted) throw new Error("引号未闭合");
  return rows[0]?.every((s,i) => s === header[i]) ? rows.slice(1) : rows;
}
