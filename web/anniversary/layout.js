// Widget coordinates count whole cells from the top right of the usable area.
export const sizes = { S: [1, 1], M: [2, 1], L: [2, 2] };
export function arrange(items, cols, rows, priority) {
  const occupied = new Set(),
    places = new Map();
  for (const item of [...items].sort((a, b) => Number(b.id === priority) - Number(a.id === priority))) {
    const [w, h] = sizes[item.size] || sizes.S;
    let best = null,
      score = Infinity;
    for (let y = 0; y <= rows - h; y++)
      for (let x = 0; x <= cols - w; x++) {
        const delta = Math.abs(item.x - x) + Math.abs(item.y - y);
        if (delta >= score) continue;
        const cells = Array.from({ length: w * h }, (_, i) => (y + Math.floor(i / w)) * cols + x + (i % w));
        if (cells.some((c) => occupied.has(c))) continue;
        score = delta;
        best = { x, y, w, h, cells };
      }
    if (!best) continue;
    for (const c of best.cells) occupied.add(c);
    places.set(item.id, best);
  }
  return places;
}
