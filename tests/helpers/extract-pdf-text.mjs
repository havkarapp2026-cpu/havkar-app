export function extractPdfText(buf) {
  const raw = Buffer.isBuffer(buf) ? buf.toString("latin1") : String(buf || "");
  const maps = [];
  const cmapRe = /beginbfchar([\s\S]*?)endbfchar/g;
  let match;
  while ((match = cmapRe.exec(raw))) {
    const map = new Map();
    const pairRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let pair;
    while ((pair = pairRe.exec(match[1]))) {
      map.set(pair[1].toLowerCase().padStart(4, "0"), String.fromCharCode(parseInt(pair[2], 16)));
    }
    maps.push(map);
  }
  const fontOrder = ["F1", "F2", "F3", "F4"];
  const chunks = [];
  const runRe = /\/(F[1-4])\s+[0-9.]+\s+Tf[\s\S]*?<([0-9A-Fa-f]+)>\s*Tj/g;
  while ((match = runRe.exec(raw))) {
    const fontIndex = fontOrder.indexOf(match[1]);
    const map = maps[fontIndex] || maps[0] || new Map();
    const hex = match[2];
    let text = "";
    for (let i = 0; i < hex.length; i += 4) {
      const gid = hex.slice(i, i + 4).toLowerCase();
      text += map.get(gid) || "";
    }
    chunks.push(text);
  }
  return chunks.join("\n");
}
