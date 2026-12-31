const shapes = {
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  upload: "M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5",
  save: "M4 3h12l5 5v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM8 3v6h8V3M7 21v-8h10v8",
  panelLeft: "M3 4h18v16H3zM10 4v16",
  panelRight: "M3 4h18v16H3zM14 4v16",
  twin: "M12 2 2.8 7.2v9.6L12 22l9.2-5.2V7.2L12 2Zm0 10L3 7.3M12 12l9-4.7M12 12v10M7.6 4.6l9.2 5.1",
  sim: "M4 6h8m4 0h4M4 12h2m4 0h10M4 18h10m4 0h2M14 4v4M8 10v4M16 16v4",
  logistics: "M2 5h13v12H8m-4 0H2V5m13 4h4l3 4v4h-2m-4 0h-1M5 9h6M6 15a2 2 0 1 0 0 4 2 2 0 1 0 0-4m12 0a2 2 0 1 0 0 4 2 2 0 1 0 0-4",
  orders: "M8 5H5v16h14V5h-3M9 3h6v4H9zM9 12h6m-6 4h6",
  compare: "M3 3v17h18M8 15V9m5 6V4m5 11V7",
  full: "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6",
  restore: "M9 3v6H3m18 0h-6V3M3 15h6v6m6 0v-6h6",
  home: "M2.5 11 12 3l9.5 8M5 9v12h5v-7h4v7h5V9",
  reset: "M3 9a9 9 0 1 1 .6 7M3 3v6h6",
  orbit: "M14 5C8 5 2 8 2 12s4 6 10 6 10-3 10-6c0-2-2-4-4-5M10 2l4 3-4 3M9 12h6",
  layers: "M2 7l10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5",
  zoom: "M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M9 12h6m-3-3v6",
  play: "M6 4v16l13-8Z", pause: "M7 5h3v14H7zm7 0h3v14h-3z",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l4 2",
  next: "m9 5 7 7-7 7", close: "M6 6l12 12M6 18 18 6",
  bolt: "M14 2 4 14h7l-1 8 10-12h-7l1-8Z",
  trend: "M3 18l6-6 4 3 8-9m-6 0h6v6",
  stop: "M5 5h14v14H5z", finish: "M4 5l9 7-9 7V5Zm14 0v14",
  export: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  link:"M9 15l6-6M7.5 10.5l-2 2a4.25 4.25 0 0 0 6 6l2-2m-3-9 2-2a4.25 4.25 0 0 1 6 6l-2 2",
  marker: "M12 3 2 21h20L12 3Zm0 6v5m0 3v.3",
  right: "M3 12h18m-7-7 7 7-7 7",
  chip: "M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3",
};
export function Icon({name,size=18}: {name: keyof typeof shapes; size?: number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={name==="play" || name==="pause"?"currentColor":"none"}
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={shapes[name]}/></svg>;
}
