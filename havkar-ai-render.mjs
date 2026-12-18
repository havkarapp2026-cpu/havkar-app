export function ssePayloads(buffer, flush) {
  const lines = String(buffer || "").split(/\r?\n/);
  const rest = flush ? "" : (lines.pop() ?? "");
  const payloads = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) continue;
    const data = trimmed.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    try { payloads.push(JSON.parse(data)); } catch { payloads.push(null); }
  }
  return { rest, payloads };
}

export function assistantBlocks(text) {
  const blocks = [];
  String(text || "").split("```").forEach((part, index) => {
    if (index % 2 === 1) {
      const newline = part.indexOf("\n");
      blocks.push({ type: "code", text: newline === -1 ? part : part.slice(newline + 1) });
    } else if (part) {
      blocks.push({ type: "text", text: part });
    }
  });
  return blocks;
}

/** Split inline text into plain, **bold**, and `code` parts without HTML injection. */
export function markdownInlineParts(text) {
  const source = String(text || "");
  const parts = [];
  const pattern = /(\*\*([^*]+)\*\*|`([^`]+)`)/g;
  let lastIndex = 0;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: "text", text: source.slice(lastIndex, match.index) });
    }
    if (match[2] != null) parts.push({ type: "strong", text: match[2] });
    else parts.push({ type: "code", text: match[3] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < source.length) {
    parts.push({ type: "text", text: source.slice(lastIndex) });
  }
  return parts;
}

function appendMarkdownText(parent, text) {
  markdownInlineParts(text).forEach((part) => {
    if (part.type === "strong") {
      const strong = document.createElement("strong");
      strong.textContent = part.text;
      parent.appendChild(strong);
      return;
    }
    if (part.type === "code") {
      const code = document.createElement("code");
      code.textContent = part.text;
      parent.appendChild(code);
      return;
    }
    parent.appendChild(document.createTextNode(part.text));
  });
}

function isTableSeparator(line) {
  return /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line);
}

function splitTableRow(line) {
  let source = String(line || "").trim();
  if (source.startsWith("|")) source = source.slice(1);
  if (source.endsWith("|")) source = source.slice(0, -1);
  return source.split("|").map((cell) => cell.trim());
}

function headingLevel(line) {
  // Accept ATX headings through ######. Extra hashes must not remain visible as text.
  const match = /^(#{1,6})\s*(.+)$/.exec(String(line || "").trim());
  if (!match) return null;
  const text = match[2].trim().replace(/^#+\s*/, "");
  if (!text) return null;
  return { level: match[1].length, text };
}

function listItem(line) {
  const unordered = /^\s*[-*+]\s+(.+)$/.exec(line);
  if (unordered) return { ordered: false, text: unordered[1] };
  const ordered = /^\s*\d+[.)]\s+(.+)$/.exec(line);
  if (ordered) return { ordered: true, text: ordered[1] };
  return null;
}

/** First strong directional character: rtl / ltr / auto. Used for list marker side. */
export function textDirection(text) {
  const sample = String(text || "");
  for (const ch of sample) {
    const code = ch.codePointAt(0);
    if (
      (code >= 0x0590 && code <= 0x08FF) ||
      (code >= 0xFB1D && code <= 0xFDFF) ||
      (code >= 0xFE70 && code <= 0xFEFF)
    ) {
      return "rtl";
    }
    if (
      (code >= 0x0041 && code <= 0x005A) ||
      (code >= 0x0061 && code <= 0x007A) ||
      (code >= 0x00C0 && code <= 0x024F) ||
      (code >= 0x0400 && code <= 0x04FF)
    ) {
      return "ltr";
    }
  }
  return "auto";
}

export function listDirection(items) {
  let rtl = 0;
  let ltr = 0;
  for (const item of items || []) {
    const direction = textDirection(item);
    if (direction === "rtl") rtl += 1;
    else if (direction === "ltr") ltr += 1;
  }
  if (rtl > ltr) return "rtl";
  if (ltr > rtl) return "ltr";
  return textDirection((items && items[0]) || "") || "auto";
}

function isHorizontalRule(line) {
  return /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(String(line || ""));
}

export function assistantTextBlocks(text) {
  const lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }
    if (isHorizontalRule(line)) {
      blocks.push({ type: "hr" });
      index += 1;
      continue;
    }
    const heading = headingLevel(line.trim());
    if (heading) {
      blocks.push({ type: "heading", level: heading.level, text: heading.text });
      index += 1;
      continue;
    }
    if (line.includes("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
      const rows = [splitTableRow(line)];
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        rows.push(splitTableRow(lines[index]));
        index += 1;
      }
      blocks.push({ type: "table", rows });
      continue;
    }
    const item = listItem(line);
    if (item) {
      const items = [item.text];
      const ordered = item.ordered;
      index += 1;
      while (index < lines.length) {
        const next = listItem(lines[index]);
        if (!next || next.ordered !== ordered) break;
        items.push(next.text);
        index += 1;
      }
      blocks.push({ type: ordered ? "ol" : "ul", items });
      continue;
    }
    const paragraph = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !isHorizontalRule(lines[index]) &&
      !headingLevel(lines[index].trim()) &&
      !listItem(lines[index]) &&
      !(lines[index].includes("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1]))
    ) {
      paragraph.push(lines[index]);
      index += 1;
    }
    blocks.push({ type: "p", text: paragraph.join("\n") });
  }
  return blocks;
}

function appendTextBlocks(container, text) {
  assistantTextBlocks(text).forEach((block) => {
    if (block.type === "hr") {
      container.appendChild(document.createElement("hr"));
      return;
    }
    if (block.type === "heading") {
      const tag =
        block.level <= 1 ? "h3" :
        block.level === 2 ? "h4" :
        block.level === 3 ? "h5" :
        "h6";
      const heading = document.createElement(tag);
      heading.dir = "auto";
      appendMarkdownText(heading, block.text);
      container.appendChild(heading);
      return;
    }
    if (block.type === "ul" || block.type === "ol") {
      const list = document.createElement(block.type);
      // One list direction keeps markers on one side; plaintext on items handles mixed scripts.
      list.dir = listDirection(block.items);
      block.items.forEach((item) => {
        const li = document.createElement("li");
        // Direction comes from the list; CSS applies unicode-bidi: plaintext for mixed scripts.
        appendMarkdownText(li, item);
        list.appendChild(li);
      });
      container.appendChild(list);
      return;
    }
    if (block.type === "table") {
      const wrap = document.createElement("div");
      wrap.className = "md-table";
      const table = document.createElement("table");
      table.dir = "auto";
      block.rows.forEach((row, rowIndex) => {
        const tr = document.createElement("tr");
        row.forEach((cell) => {
          const cellNode = document.createElement(rowIndex === 0 ? "th" : "td");
          cellNode.dir = "auto";
          appendMarkdownText(cellNode, cell);
          tr.appendChild(cellNode);
        });
        table.appendChild(tr);
      });
      wrap.appendChild(table);
      container.appendChild(wrap);
      return;
    }
    const paragraph = document.createElement("p");
    paragraph.dir = "auto";
    appendMarkdownText(paragraph, block.text);
    container.appendChild(paragraph);
  });
}

export function renderAssistant(container, text) {
  const actions = container.querySelector(".bubble-actions");
  container.replaceChildren();
  assistantBlocks(text).forEach((block) => {
    if (block.type === "code") {
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = block.text;
      pre.appendChild(code);
      container.appendChild(pre);
    } else {
      appendTextBlocks(container, block.text);
    }
  });
  if (actions) container.appendChild(actions);
}
