"use strict";

const storageKey = "taiwan-midnight-case-v3";
const icons = {
  brand: '<path d="M12 2.8 21.2 12 12 21.2 2.8 12zM12 6v12M6 12h12"/><circle cx="12" cy="12" r="2.8"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-2.9 2.3-2.9 4m0 3h.01"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>',
  person: '<circle cx="12" cy="7" r="3"/><path d="M5 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2"/>',
  pin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
  book: '<path d="M12 5v15M3 4h4a5 5 0 0 1 5 2 5 5 0 0 1 5-2h4v14h-4a7 7 0 0 0-5 2 7 7 0 0 0-5-2H3z"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  reset: '<path d="M4 12a8 8 0 1 1 3 6.2M4 4v8h8"/>',
  flag: '<path d="M5 21V4m0 1c5-5 9 5 15 0v10c-6 5-10-5-15 0"/>',
  sparkle: '<path d="M12 3l2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3L12 3zM20 3v4m-2-2h4"/>',
};

const viewContent = document.querySelector("#view-content");
const dialog = document.querySelector("#case-dialog");
const notebook = document.querySelector("#field-notebook");
const announcer = document.querySelector("#announcer");
const online = location.protocol === "http:" || location.protocol === "https:";
const letterPlaces = new Map(localCases.map(({ place }) => [place.id, place]));
const savedGame = readStorage(storageKey);
let game = loadGame(savedGame);
let board = buildBoard(game.puzzle.place, game.scheme, game.fullAddress);
let cells = board.flatMap((group) => group.cells.filter((cell) => cell.letter));
let view = "investigation";
let report = "";
let activeToken = "";
let requestController = null;
let letterController = null;

function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function readStorage(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function caseFilters(saved = {}) {
  const city = Object.hasOwn(taiwanAreas, saved.city) ? saved.city : "";
  const district = city && Object.hasOwn(taiwanAreas[city].districts, saved.district) ? saved.district : "";
  const type = Object.hasOwn(locationTypes, saved.type) ? saved.type : "";
  return { city, district, type };
}

function loadGame(saved, resolvedPlace) {
  const best = saved?.best ?? readStorage("taiwan-midnight-case-v2")?.best;
  const bestScore = Number.isInteger(best) && best >= 1 ? best : null;
  const place = resolvedPlace ?? localCases.find(({ place: entry }) => entry.id === saved?.placeId)?.place;
  const puzzle = normalizeCase({ title: saved?.title, briefing: saved?.briefing, place });
  if (puzzle && validScheme(saved.scheme) && Number.isInteger(saved.caseNumber) && saved.caseNumber >= 1 && localCases[saved.localIndex]) {
    const fullAddress = saved.fullAddress === true;
    const filters = caseFilters(saved.filters ?? { type: saved.requestedType });
    const layout = buildBoard(puzzle.place, saved.scheme, fullAddress);
    const letters = layout.flatMap((group) => group.cells.filter((cell) => cell.letter));
    if (saved.cellCount === letters.length && saved.wordCount === layout.length) {
      const guesses = Object.fromEntries(letters.flatMap((cell) => {
        const value = saved.guesses?.[cell.position];
        return typeof value === "string" && /^[A-Z]$/.test(value) ? [[cell.key, value]] : [];
      }));
      const revealed = [...new Set(Array.isArray(saved.revealed) ? saved.revealed : [])].filter((index) => Number.isInteger(index) && layout[index]?.cells.some((cell) => cell.letter));
      const notes = Object.fromEntries(letters.flatMap((cell) => {
        const value = saved.notes?.[cell.position];
        return typeof value === "string" && /^[A-Z]$/.test(value) ? [[cell.position, value]] : [];
      }));
      const history = Array.isArray(saved.history) ? saved.history.filter((entry) => validPlaceId(entry?.placeId) && Number.isInteger(entry.wordIndex) && entry.wordIndex >= 0) : [];
      const pinned = [...new Set(Array.isArray(saved.pinned) ? saved.pinned : [])].filter((index) => Number.isInteger(index) && history[index]);
      const legacyLosses = Number.isInteger(saved.legacyLosses) && saved.legacyLosses >= 0 ? saved.legacyLosses : revealed.length;
      return { puzzle, fullAddress, filters, guesses, revealed, notes, history, pinned, legacyLosses, memo: typeof saved.memo === "string" ? saved.memo.slice(0, 1200) : "", scheme: saved.scheme,
        localIndex: saved.localIndex, caseNumber: saved.caseNumber, source: saved.source === "ai" ? "ai" : "local", won: saved.won === true, best: bestScore };
    }
  }
  return { puzzle: localCases[0], fullAddress: true, filters: caseFilters(), scheme: newScheme("easy"), guesses: {}, revealed: [], notes: {}, history: [], pinned: [], legacyLosses: 0, memo: "", won: false, best: bestScore, caseNumber: 1, localIndex: 0, source: "local" };
}

function saveGame() {
  try {
    const { puzzle, guesses, ...rest } = game;
    const byPosition = Object.fromEntries(cells.filter((cell) => guesses[cell.key]).map((cell) => [cell.position, guesses[cell.key]]));
    localStorage.setItem(storageKey, JSON.stringify({ ...rest, guesses: byPosition, title: puzzle.title, briefing: puzzle.briefing,
      placeId: puzzle.place.id, google: puzzle.place.source === "google", cellCount: cells.length, wordCount: board.length }));
  } catch {
    // Puzzle state remains available for the current session.
  }
}

function knownLetters() {
  const known = new Map();
  const indices = game.won ? board.map((_, index) => index) : game.revealed;
  for (const index of indices) {
    for (const cell of board[index].cells) if (cell.letter) known.set(cell.key, cell.letter);
  }
  return known;
}

function mapLink(place, exact) {
  const query = [place.cityZh || place.city, place.districtZh || place.district];
  if (exact) query.unshift(place.mapName || place.name);
  const url = new URL("https://www.google.com/maps/search/");
  url.searchParams.set("api", "1");
  url.searchParams.set("query", query.join(" "));
  if (exact && place.source === "google") url.searchParams.set("query_place_id", place.id);
  return escapeText(url.href);
}

function attribution(place) {
  if (place.source !== "google") return "";
  const providers = Array.isArray(place.attributions) ? place.attributions : [];
  return `<span class="maps-attribution" translate="no">Google Maps${providers.map((provider) => ` · ${provider.href ? `<a href="${escapeText(provider.href)}" target="_blank" rel="noopener noreferrer">${escapeText(provider.name)}</a>` : escapeText(provider.name)}`).join("")}</span>`;
}

function renderArea(exact = false) {
  const { place } = game.puzzle;
  return `<div class="area-strip"><span class="area-pin">${icon("pin")}</span><div class="area-name"><span>已知市區</span><b>${escapeText([place.cityZh, place.districtZh].filter(Boolean).join(" ") || `${place.city} ${place.district}`)}</b><small lang="en">${escapeText(`${place.city} · ${place.district}`)}</small></div><a class="area-link" href="${mapLink(place, exact)}" target="_blank" rel="noopener noreferrer">${exact ? "查閱地標" : "查看此區"} ${icon("arrow")}</a>${attribution(place)}</div>`;
}

function letterNumber() { return game.history.length + 1; }
function victims() { return letterNumber() + game.legacyLosses; }
function rank(count) { return ["S", "A", "B", "C"][count - 1] || "D"; }
function number(value) { return String(value).padStart(2, "0"); }

function announce(message) { announcer.textContent = message; }

function renderStats() {
  const items = [
    { icon: "person", tone: "red", label: "已知受害者", value: number(victims()), unit: "人" },
    { icon: "mail", tone: "gold", label: "已收到來信", value: number(letterNumber()), unit: "封" },
    { icon: "flag", tone: game.won ? "green" : "muted", label: "案件狀態", value: game.won ? "已逮捕" : "調查中", status: true },
  ];
  document.querySelector("#case-stats").innerHTML = items.map((item) => `
    <div class="stat"><span class="stat-icon tone-${item.tone}">${icon(item.icon)}</span>
      <div><span class="stat-label">${item.label}</span><div class="stat-reading ${item.status ? "stat-reading-status" : `text-${item.tone}`}">
      ${item.status ? `<span class="status-dot ${game.won ? "status-green" : ""}"></span>` : ""}${item.value}${item.unit ? `<small>${item.unit}</small>` : ""}</div></div>
    </div>`).join("");
}

function renderBoard() {
  const known = knownLetters();
  const numbered = usesCellPositions(schemeStages(game.scheme));
  const sections = new Map();
  board.forEach((group, wordIndex) => {
    const { section } = group;
    if (!sections.has(section)) sections.set(section, []);
    const revealed = game.won || game.revealed.includes(wordIndex);
    sections.get(section).push(`<div class="cipher-word${revealed ? " word-revealed" : ""}" role="group" aria-label="第 ${wordIndex + 1} 個單字">
      ${group.cells.map((cell) => {
        if (!cell.letter) return `<span class="cipher-literal">${escapeText(cell.character)}</span>`;
        const { token, kind } = cell.code;
        const confirmed = known.get(cell.key);
        const label = tokenLabel(token, kind);
        const marks = { ".": "點", "-": "線", "/": "分隔" };
        const spoken = kind === "morse" ? [...token].map((mark) => marks[mark] || mark).join(" ") : label;
        const value = confirmed || game.guesses[cell.key] || "";
        return `<label class="cipher-cell${confirmed ? " cell-confirmed" : ""}${cell.startsBlock ? " block-start" : ""}"><span class="cipher-token token-${kind}${label.length > 6 ? " token-long" : ""}" aria-hidden="true" title="${escapeText(label)}">${escapeText(label)}</span><input type="text" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" data-token="${escapeText(cell.key)}" data-slot="${cell.position - 1}" aria-label="第 ${cell.position} 格，代碼 ${escapeText(spoken)}" value="${value}" ${confirmed ? 'readonly tabindex="-1"' : ""}>${numbered ? `<span class="cell-position">${cell.position}</span>` : ""}</label>`;
      }).join("")}
    </div>`);
  });
  if (!game.fullAddress) return `<div class="cipher-board">${[...sections.values()].flat().join("")}</div>`;
  return [...sections].map(([section, groups]) => `<section class="cipher-section" aria-labelledby="cipher-${section.id}" data-section="${section.id}">
    <h3 id="cipher-${section.id}">${section.label}</h3>
    <div class="cipher-board">${groups.join("")}${section.suffix ? `<span lang="en" class="cipher-suffix">${escapeText(section.suffix)}</span>` : ""}</div>
  </section>`).join("");
}

function renderInvestigation() {
  const stages = schemeStages(game.scheme);
  const guide = usesCellPositions(stages) ? "依符號依據從最後一層往回解。下排按照地點原本的字序填寫。" : "上排是代碼。下排填 A–Z，相同代碼會同步更新。";
  const area = !game.fullAddress || game.won ? renderArea(game.won) : "";
  const category = game.filters.type ? `<span class="letter-category">類型 ${locationTypes[game.filters.type].label}</span>` : "";
  return `<div class="investigation-layout">
    <section class="panel evidence-panel" aria-labelledby="evidence-title" aria-busy="${Boolean(letterController)}">
      <div class="panel-heading"><div class="panel-title"><span class="heading-icon">${icon("mail")}</span><h2 id="evidence-title">來信解碼</h2></div><button class="quiet-button" type="button" data-action="notebook" aria-controls="field-notebook" aria-expanded="false">${icon("book")} 填字筆記</button></div>
      ${area}
      <form class="answer-form" id="answer-form" autocomplete="off">
        <div class="letter-paper">
          <div class="letter-top"><span>第 ${number(letterNumber())} 封來信 <b>英文名稱</b></span><span>${category || `${board.length} 個單字`}</span></div>
          <p class="board-guide">${game.fullAddress ? "固定尾碼已列出，只填名稱。" : ""}${guide}</p>
          ${renderBoard()}
          ${game.fullAddress && !game.won ? attribution(game.puzzle.place) : ""}
        </div>
        <div class="answer-status" role="status" id="answer-status">${escapeText(report)}</div>
        <div class="answer-footer">
          <p id="filled-count"></p>
          <div class="answer-actions">
            ${game.won ? '<button class="secondary-button" type="button" data-action="result">查看評級</button>' : `<button class="quiet-button clear-guess" type="button" data-action="clear" ${letterController ? "disabled" : ""}>清除未確認字母</button><button class="primary-button" type="submit">${icon("target")} 提交地點</button>`}
          </div>
        </div>
      </form>
    </section>
    <aside class="side-stack">${renderRulePanel()}${renderCluePanel()}</aside>
  </div>`;
}

function renderRulePanel() {
  const { scheme } = game;
  const stages = schemeStages(scheme);
  const examples = [[], ...stages.map((_, index) => stages.slice(0, index + 1))].map((selected) =>
    buildBoard({ name: "ABCD" }, { stages: selected })[0].cells.map((cell) => cell.code));
  return `<section class="panel rule-panel" aria-labelledby="rule-title">
    <div class="panel-heading"><div class="panel-title"><span class="heading-icon">${icon("book")}</span><h2 id="rule-title">符號依據</h2></div><span class="case-chip">${difficultyLevels[scheme.difficulty].label}</span></div>
    ${stages.map((stage, index) => {
      const mode = modes[stage.method];
      const sampleSlots = stage.method === "position" ? [0, 2] : [0, 1];
      const samples = sampleSlots.map((slot) => {
        const before = examples[index][slot];
        const after = examples[index + 1][slot];
        const position = stage.method === "position" ? `${slot + 1} 格 · ` : "";
        return `<div><b>${position}${escapeText(tokenLabel(before.token, before.kind))}</b>${icon("arrow")}<strong>${escapeText(tokenLabel(after.token, after.kind))}</strong></div>`;
      }).join("");
      return `<div class="${index ? "rule-layer" : "first-rule-layer"}" data-method="${stage.method}">
        <h3 class="layer-title">第 ${index + 1} 層 · ${mode.label}</h3>
        <p class="rule-caption">${stageDescription(stage, index)}</p>
        ${stage.method === "shuffle" ? "" : `<div class="sample-pairs" aria-label="第 ${index + 1} 層編碼範例">${samples}</div>`}
        ${mode.reference ? renderReferenceTable(stage, index) : ""}
        ${stage.method === "alphabet" && index > 0 ? `<details class="notebook"><summary>展開非大寫字元的順序</summary><code class="rule-character-list">${escapeText(otherAscii.join(""))}</code></details>` : ""}
      </div>`;
    }).join("")}
    <button class="text-button" type="button" data-view="handbook">查看推理方式 ${icon("arrow")}</button>
  </section>`;
}

function stageDescription(stage, index) {
  const { method, operator, baseMode } = stage;
  if (method === "shuffle") {
    return `每個單字各分成四格一組，把每組原序 1、2、3、4 排成 <b>${stage.permutation.map((slot) => slot + 1).join("、")}</b>。末組不足四格時，略過不存在的格。`;
  }
  if (method === "position") {
    const arithmetic = operator === "multiply" || operator === "divide";
    const instructions = arithmetic ? "以 A=1 到 Z=26 代表單個大寫字母。" : "單個大寫字母加減時在 A 到 Z 間循環。";
    let conversion = instructions + (index > 0 ? "其他代碼逐字元以 ASCII 數值運算，用逗號分隔結果。" : "");
    if (baseMode) {
      const base = modes[baseMode];
      conversion = base.sequence ? `按${base.reference ? `${base.reference}對應的` : ""} A 到 Z 排序。${arithmetic ? "依序編成 1 到 26 再計算。" : "超出兩端時循環，再換回相應代碼。"}` : "將上一層的數值換成十進位再計算。";
    }
    return `每格的值 <b>${operators[operator]}</b> 本層格號。從 1 起算，略過空格、數字、標點${game.fullAddress ? "和固定尾碼" : ""}。${conversion}${operator === "divide" ? "除不盡時保留分數。" : ""}`;
  }
  let details = "";
  if (index > 0) {
    if (method === "alphabet") details = `倍率為 <b>${stage.multiplier}</b>，加值為 <b>${stage.shift}</b>。其他字元依 ASCII 33 到 126 的順序排列，略過 A 到 Z，再在該序列內循環加上相同加值。`;
    if (method === "ascii" || method === "xor") details = "多個字元的結果用逗號分隔。";
    if (method === "morse") details = "數字也使用摩斯碼。其他字元寫成 @ 加十進位 ASCII 數值。多個字元用斜線分隔。";
    if (method === "hex") details = "每兩位對應上一層的一個字元。";
  }
  if (method === "xor") details += `本題遮罩為 <b>${stage.mask}</b>。`;
  return modes[method].caption + details;
}

function renderReferenceTable(stage, index) {
  const mode = modes[stage.method];
  const characters = stage.method === "morse" && index > 0 ? alphabet + "0123456789" : alphabet;
  return `<details class="notebook"><summary><span>${icon("book")} 展開 ${mode.reference} 對照</span>${icon("chevron")}</summary>
    <div class="encoding-grid">${[...characters].map((character) => `<span><b>${character}</b> ${escapeText(tokenLabel(mode.encode(character, stage), stage.method))}</span>`).join("")}</div></details>`;
}

function readFragment(index) {
  const entry = game.history[index];
  const place = letterPlaces.get(entry?.placeId);
  if (!place) return null;
  const group = buildBoard(place, game.scheme, game.fullAddress)[entry.wordIndex];
  return group ? { ...group, place } : null;
}

function renderFragment(index, compact = false) {
  const fragment = readFragment(index);
  const label = `第 ${number(index + 1)} 封信`;
  if (!fragment) return `<button class="quiet-button" type="button" data-fragment="${index}">讀取${label}片段 ${icon("arrow")}</button>`;
  const numbered = usesCellPositions(schemeStages(game.scheme));
  const tokens = fragment.cells.map((cell) => {
    if (!cell.letter) return `<span>${escapeText(cell.character)}</span>`;
    return `<span>${numbered ? `<small>${cell.position}</small>` : ""}<code>${escapeText(tokenLabel(cell.code.token, cell.code.kind))}</code></span>`;
  }).join("");
  return `<div class="letter-fragment" data-fragment-card="${index}">
    <div class="fragment-heading"><span>${label} · ${fragment.section.label}</span><b lang="en">${escapeText(fragment.word)}</b></div>
    <div class="fragment-tokens" aria-label="原信代碼">${tokens}</div>
    ${attribution(fragment.place)}
    ${compact ? `<button class="text-button" type="button" data-fragment="${index}">查看片段 ${icon("arrow")}</button>` : ""}
  </div>`;
}

function renderCluePanel() {
  const latest = game.history.length - 1;
  return `<section class="panel clue-panel" aria-labelledby="clue-title">
    <div class="panel-heading"><div class="panel-title"><span class="heading-icon">${icon("file")}</span><h2 id="clue-title">舊信片段</h2></div>${latest >= 0 ? `<span class="case-chip">${game.history.length} 份</span>` : ""}</div>
    ${latest < 0 ? '<p class="rule-caption">答錯或等待會增加一名受害者，新信會指向另一個取證地點。上一封會留下可比對的片段。</p>' : renderFragment(latest, true)}
    ${!game.won ? `<button class="secondary-button clue-button" type="button" data-action="clue" ${letterController ? "disabled" : ""}>${icon("mail")} ${letterController ? "正在接收新信…" : "等待下一封信"} <span>+1 人</span></button>` : ""}
  </section>`;
}

function renderHandbook() {
  const methods = {
    alphabet: "從原表試填，或對照 A、B 的位置推算倍率和加值。其餘字元在符號表循環減回加值。",
    ascii: "逗號兩側分開計算。每個數減掉固定加值，再依 ASCII 換回字元。第一層可從 A=65 的範例推得加值。",
    morse: "斜線分開每個代碼，逐一對照摩斯表。@ 後的數值依 ASCII 直接換回字元。",
    hex: "每兩位一組，換成十進位後按 ASCII 對照。例如 41 是 65，對應 A。",
    base64: "單字母可查四碼對照表。較長的代碼用 A–Z、a–z、0–9、+、/ 依序編號 0 到 63。略過等號，每碼寫成六位元，從左起每八位讀成 ASCII，最後不足八位捨去。",
    xor: "每個逗號分隔的十進位數與題目公布的遮罩再做一次 XOR，依 ASCII 換回字元。",
    position: "用該層當時的格號做逆運算。加改減、減改加、乘改除、除改乘。",
    shuffle: "將每組代碼依該層列出的格號送回原位置，再解上一層。",
  };
  const stages = schemeStages(game.scheme);
  return `<div class="archive-layout"><section class="panel timeline">
    <div class="panel-heading"><div class="panel-title"><span class="heading-icon">${icon("book")}</span><h2>符號手冊</h2></div></div>
    <div class="handbook-body"><h3>從最後套用的規則往回解</h3>${stages.slice().reverse().map((stage, index) => `<p><b>第 ${stages.length - index} 層 · ${modes[stage.method].label}</b><br>${methods[stage.method]}</p>`).join("")}<h3>比對舊信片段</h3><p>每封信沿用同一套編碼。把已確認的英文片段摘進筆記，與新信的代碼和格號比對。</p>
    <button type="button" class="secondary-button" data-action="notebook" aria-controls="field-notebook" aria-expanded="false">${icon("book")} 打開填字筆記</button></div>
    </section>${renderRulePanel()}</div>`;
}

function renderArchive() {
  return `<div class="archive-layout"><section class="panel timeline">
    <div class="panel-heading"><div class="panel-title"><span class="heading-icon">${icon("file")}</span><h2>案件紀錄</h2></div><span class="case-chip">${game.source === "ai" ? "AI 案件" : "內建案件"}</span></div>
    <ol>
      ${game.won ? `<li><span class="timeline-dot timeline-success"></span><div><h3>已逮捕 <span>${rank(victims())} 級</span></h3><p lang="en">${escapeText(game.puzzle.place.name)}</p>${attribution(game.puzzle.place)}</div></li>` : ""}
      <li><span class="timeline-dot"></span><div><h3>第 ${number(letterNumber())} 封來信</h3><p>這封信指向本輪的取證地點。</p></div></li>
      ${game.history.map((entry, index) => `<li><span class="timeline-dot"></span><div><h3>第 ${number(index + 1)} 封來信 <span>${entry.waited ? "等待新信" : "未能截獲"}，增加 1 名受害者</span></h3><p>已封存一組英文與原信代碼。</p></div><button class="quiet-button" type="button" data-fragment="${index}">查看片段</button></li>`).reverse().join("")}
      <li><span class="timeline-dot"></span><div><h3>案件開始 <span>1 名受害者</span></h3><p>刑事組已收到加密地點的第一封來信。</p></div></li>
    </ol></section><aside class="panel best-panel"><div class="panel-heading"><div class="panel-title"><span class="heading-icon">${icon("flag")}</span><h2>最佳紀錄</h2></div></div>
    <div class="best-body">${game.best === null ? '<p>結案後，會記下最少受害人數。</p>' : `<div class="best-rank">${rank(game.best)}<span>級</span></div><p>最少 ${game.best} 名受害者</p>`}
    <button class="secondary-button" type="button" data-action="restart">${icon("reset")} 開啟新案件</button></div></aside></div>`;
}

function render() {
  document.querySelector("#case-title").textContent = game.puzzle.title;
  document.querySelector("#case-number").textContent = String(game.caseNumber).padStart(3, "0");
  document.querySelector("#case-summary").textContent = game.won ? "你解出取證地標，證物串起了案情。謎語人已被逮捕。" : game.puzzle.briefing;
  document.querySelectorAll(".navigation [data-view]").forEach((button) => {
    if (button.dataset.view === view) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  renderStats();
  viewContent.innerHTML = view === "handbook" ? renderHandbook() : view === "archive" ? renderArchive() : renderInvestigation();
  syncNotebookButtons();
  updateBoard();
}

function updateBoard() {
  const cells = [...viewContent.querySelectorAll("[data-token]")];
  if (!cells.length) return;
  const known = knownLetters();
  let filled = 0;
  for (const cell of cells) {
    cell.value = known.get(cell.dataset.token) || game.guesses[cell.dataset.token] || "";
    cell.closest(".cipher-cell").classList.toggle("cell-matching", cell.dataset.token === activeToken);
    if (cell.value) filled += 1;
  }
  document.querySelector("#filled-count").textContent = `已填 ${filled} / ${cells.length} 格`;
  const submit = viewContent.querySelector('button[type="submit"]');
  if (submit) submit.disabled = filled === 0 || Boolean(letterController);
}

function focusCell(index, direction = 1) {
  const cells = [...viewContent.querySelectorAll("[data-slot]")];
  for (let slot = index; slot >= 0 && slot < cells.length; slot += direction) {
    if (!cells[slot].readOnly) {
      cells[slot].focus({ preventScroll: true });
      return cells[slot];
    }
  }
  return null;
}

function newReport(message) {
  report = message;
  const area = document.querySelector("#answer-status");
  if (area) area.textContent = message;
}

function syncNotebookButtons() {
  const open = notebook.matches(":popover-open");
  document.querySelectorAll('[data-action="notebook"]').forEach((button) => button.setAttribute("aria-expanded", String(open)));
}

function renderNotebook() {
  const stages = schemeStages(game.scheme);
  const numbered = usesCellPositions(stages);
  const shuffled = stages.some(({ method }) => method === "shuffle");
  const seen = new Set();
  const rows = numbered ? cells : cells.filter((cell) => {
    if (seen.has(cell.key)) return false;
    seen.add(cell.key);
    return true;
  });
  notebook.innerHTML = `<div class="field-notebook-heading"><h2 id="notebook-title">填字筆記</h2><button class="close-dialog" type="button" data-action="close-notebook" aria-label="關閉填字筆記">${icon("close")}</button></div>
    <p>${numbered ? "依信紙上的格號記錄推測。" : "寫下代碼可能代表的字母。"}${shuffled ? "「帶入」會按換位規則填回原序。" : ""}</p>
    ${game.pinned.length ? `<section class="pinned-fragments" aria-label="摘錄的舊信片段"><h3>舊信摘錄</h3>${game.pinned.map((index) => renderFragment(index)).join("")}</section>` : ""}
    <div class="field-notes-grid">${rows.map((cell) => `<div class="field-note-row${cell.code.token.length > 7 ? " field-note-long" : ""}"><label><span>${numbered ? `<small>第 ${cell.position} 格</small>` : ""}<b>${escapeText(tokenLabel(cell.code.token, cell.code.kind))}</b></span><input type="text" maxlength="1" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" data-note="${cell.position}" aria-label="第 ${cell.position} 格代碼筆記" value="${game.notes[cell.position] || ""}"></label><button class="quiet-button" type="button" data-copy-note="${cell.position}" aria-label="帶入第 ${cell.position} 格的筆記" title="帶入答案" ${game.notes[cell.position] && !game.won ? "" : "disabled"}>${icon("arrow")}</button></div>`).join("")}</div>
    <label class="scratchpad">自由筆記<textarea data-memo rows="2" maxlength="1200" placeholder="例如位置運算的計算式">${escapeText(game.memo)}</textarea></label>`;
}

function toggleNotebook() {
  if (notebook.matches(":popover-open")) notebook.hidePopover();
  else {
    renderNotebook();
    notebook.showPopover();
  }
  syncNotebookButtons();
}

function copyNote(position) {
  const note = game.notes[position];
  const origin = cells[position - 1]?.code.origin;
  const target = cells[origin - 1];
  if (!note || !target || game.won) return;
  if (knownLetters().has(target.key)) {
    announce(`第 ${origin} 格已由來信確認。`);
    return;
  }
  game.guesses[target.key] = note;
  saveGame();
  if (view !== "investigation") {
    view = "investigation";
    render();
  } else updateBoard();
  announce(`已將筆記 ${note} 帶入第 ${origin} 格。`);
}

function submitAnswer(takeClue = false) {
  if (game.won || letterController) return;
  const known = knownLetters();
  const wrong = board.map((group) => group.cells.some((cell) => cell.letter && (known.get(cell.key) || game.guesses[cell.key]) !== cell.letter));

  if (!takeClue && !wrong.some(Boolean)) {
    game.won = true;
    game.best = Math.min(game.best ?? Infinity, victims());
    report = "所有字母都吻合，謎語人已被逮捕。";
    saveGame();
    if (notebook.matches(":popover-open")) notebook.hidePopover();
    render();
    showResult();
    return;
  }

  const available = board.flatMap((group, index) => group.cells.some((cell) => cell.letter) ? [index] : []);
  const unrevealed = available.filter((index) => !game.revealed.includes(index));
  const wordIndex = unrevealed.find((index) => wrong[index] && board[index].section.id === "landmark") ??
    unrevealed.find((index) => wrong[index]) ?? unrevealed[0] ?? available[0];
  void advanceLetter(wordIndex, takeClue);
}

async function nextLetterPlace(current, signal) {
  const previous = current.puzzle.place;
  if (previous.source === "catalog") {
    const index = localCases.findIndex(({ place }) => place.id === previous.id);
    return localCases[(index + 1) % localCases.length].place;
  }
  if (!online) throw new Error("請透過本機伺服器開啟遊戲，以查詢新信的取證地點。");
  const params = new URLSearchParams({ current: previous.id, answer: placeAnswer(previous) });
  for (const [key, value] of Object.entries(current.filters)) if (value) params.set(key, value);
  for (const entry of current.history.slice(-6)) params.append("recent", entry.placeId);
  const response = await fetch(`/api/letters/next?${params}`, { method: "POST", signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "無法載入下一封信，請再試一次。");
  return result.place;
}

async function advanceLetter(wordIndex, waited) {
  const current = game;
  const previous = current.puzzle.place;
  const word = board[wordIndex]?.word;
  if (!word) return;
  const controller = new AbortController();
  letterController = controller;
  newReport("正在確認下一封來信的取證地點…");
  render();
  let advanced = false;
  try {
    const place = await nextLetterPlace(current, controller.signal);
    if (game !== current || controller.signal.aborted) return;
    const puzzle = normalizeCase({ ...current.puzzle, place });
    if (!puzzle || place.id === previous.id || placeAnswer(place) === placeAnswer(previous)) {
      throw new Error("下一封信需要不同的取證地點。請再試一次。");
    }
    const nextBoard = buildBoard(puzzle.place, current.scheme, current.fullAddress);
    const nextCells = nextBoard.flatMap((group) => group.cells.filter((cell) => cell.letter));
    letterPlaces.set(previous.id, previous);
    current.history.push({ placeId: previous.id, wordIndex, waited });
    current.puzzle = puzzle;
    current.guesses = {};
    current.revealed = [];
    current.notes = {};
    board = nextBoard;
    cells = nextCells;
    activeToken = "";
    newReport(`${waited ? "又發生了一起案件。" : "這次沒能解出完整地點。"}舊信片段「${word}」已封存，第 ${number(letterNumber())} 封信指向新的取證地點。`);
    saveGame();
    advanced = true;
  } catch (error) {
    if (game === current && !controller.signal.aborted) {
      newReport(error instanceof TypeError ? "暫時無法連上新信服務，請再試一次。" : error.message);
    }
  } finally {
    if (letterController === controller) letterController = null;
    if (game === current && !controller.signal.aborted) {
      render();
      if (advanced && notebook.matches(":popover-open")) renderNotebook();
      if (advanced && view === "investigation" && !dialog.open && !notebook.matches(":popover-open")) {
        focusCell(0)?.scrollIntoView({ block: "nearest" });
      }
      announce(report);
    }
  }
}

function showDialog(title, body, actions = "", badge = "") {
  if (notebook.matches(":popover-open")) notebook.hidePopover();
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${title}</h2><button class="close-dialog" type="button" aria-label="關閉" data-action="close">${icon("close")}</button></div>${badge}<div class="dialog-body">${body}</div>${actions ? `<div class="dialog-actions">${actions}</div>` : ""}`;
  if (!dialog.open) dialog.showModal();
  dialog.querySelector(".close-dialog").focus();
}

async function fetchLetterPlace(id) {
  const params = new URLSearchParams({ id });
  const response = await fetch(`/api/place?${params}`);
  const result = await response.json();
  if (!response.ok || result.place?.id !== id) throw new Error("無法重新載入該封信的資料。");
  return result.place;
}

async function showFragment(index) {
  const current = game;
  const entry = current.history[index];
  if (!entry) return;
  const title = `第 ${number(index + 1)} 封信 · 已確認片段`;
  const close = '<button class="secondary-button" type="button" data-action="close">返回調查</button>';
  if (!letterPlaces.has(entry.placeId)) {
    showDialog(title, `<p data-loading-fragment="${index}" role="status">正在讀取舊信片段…</p>`, close);
    try {
      const place = await fetchLetterPlace(entry.placeId);
      const stillOpen = dialog.open && dialog.querySelector(`[data-loading-fragment="${index}"]`);
      if (game !== current || !stillOpen) return;
      const puzzle = normalizeCase({ ...current.puzzle, place });
      if (!puzzle) throw new Error("Invalid place");
      letterPlaces.set(place.id, puzzle.place);
    } catch {
      if (game === current && dialog.open && dialog.querySelector(`[data-loading-fragment="${index}"]`)) {
        showDialog(title, '<p>暫時無法讀取這封舊信。可以稍後再試。</p>', close);
      }
      return;
    }
  }
  if (!readFragment(index)) {
    showDialog(title, '<p>這封舊信的片段目前無法還原。</p>', close);
    return;
  }
  const button = current.pinned.includes(index) ? "開啟填字筆記" : "摘入填字筆記";
  showDialog(title, `${renderFragment(index)}<p>上方是已確認的英文和舊信原碼。用同一套規則比對本輪的新信。</p>`,
    `${close}<button class="primary-button" type="button" data-pin-fragment="${index}">${icon("book")} ${button}</button>`);
}

function pinFragment(index) {
  if (!game.history[index]) return;
  if (!game.pinned.includes(index)) {
    game.pinned.push(index);
    saveGame();
  }
  dialog.close();
  renderNotebook();
  notebook.showPopover();
  syncNotebookButtons();
}

function showHelp() {
  showDialog("遊戲說明", `<ol class="help-steps">
    <li><b>讀取證來信。</b> ${game.fullAddress ? "依序填寫縣市、行政區和取證地標的英文名稱。City、District 等尾碼已經列出。" : "左上已列出市和區。只要填寫取證地標的英文名稱。"}</li>
    <li><b>逐層還原。</b> 從八種編碼隨機抽取。簡單一種、普通兩種、困難三種。依符號依據從最後一層往回解，也能打開填字筆記。</li>
    <li><b>追查下一封信。</b> 答錯或等待會增加 1 名受害者，新信會指向另一個地點。上一封的部分英文和原碼會封存，可以摘進填字筆記再比對。</li>
    <li><b>阻止下一起案件。</b> 在本輪解出完整地名就能取得證物、結束追查。</li>
    </ol><p class="rank-key">1 人受害為 S 級，2 人為 A 級，3 人為 B 級，4 人為 C 級，5 人以上為 D 級。</p>`,
    '<button class="primary-button" type="button" data-action="close">返回調查</button>');
}

function showResult() {
  const grade = rank(victims());
  const { place } = game.puzzle;
  const reference = place.reference ? `<a class="area-link" href="${escapeText(place.reference)}" target="_blank" rel="noopener noreferrer">地標官方資料 ${icon("arrow")}</a>` : "";
  showDialog("謎語人已被逮捕", `<p>你解出了取證地標，取得了結案需要的證物。</p><p class="result-address" lang="en">${escapeText(place.name)}</p>${renderArea(true)}${reference}<p>本案共 <b>${victims()} 名受害者</b>。${game.best === victims() ? "這是目前的最佳紀錄。" : ""}</p>`,
    '<button class="secondary-button" type="button" data-action="close">返回案卷</button><button class="primary-button" type="button" data-action="restart">開啟新案件</button>',
    `<div class="result-badge">${grade}<span>級</span></div>`);
}

function showNewCase() {
  showDialog("開啟新案件", `<p>選好出題條件，或保留不限讓 AI 隨機挑選。${game.won ? "" : "開案後，本案進度會重置。"}</p>
    <fieldset class="case-filters"><legend>出題條件</legend>
      <label>縣市<select name="city"><option value="">不限縣市</option>${Object.keys(taiwanAreas).map((city) => `<option>${city}</option>`).join("")}</select></label>
      <label>鄉鎮市區<select name="district" disabled><option value="">請先選縣市</option></select></label>
      <label>地點類型<select name="type"><option value="">不限類型</option>${Object.entries(locationTypes).map(([id, { label }]) => `<option value="${id}">${label}</option>`).join("")}</select></label>
    </fieldset>
    <fieldset class="difficulty-picker"><legend>選擇難度</legend>${Object.entries(difficultyLevels).map(([id, level]) => `<label><input type="radio" name="difficulty" value="${id}" ${game.scheme.difficulty === id ? "checked" : ""}><span><b>${level.label}</b><small>抽 ${level.count} 種編碼</small></span></label>`).join("")}</fieldset>
    <p class="new-case-status" id="new-case-status" role="status">${online ? "" : "用本機伺服器開啟遊戲可使用 AI 出題。"}</p>`,
    `<button type="button" class="secondary-button" data-action="local-case">下一個內建案件</button><button type="button" class="primary-button" data-action="ai-case" ${online ? "" : "disabled"}>${icon("sparkle")} <span>AI 隨機出題</span></button>`);
}

function readCaseFilters() {
  return Object.fromEntries(["city", "district", "type"].map((key) => [key, dialog.querySelector(`[name="${key}"]`).value]));
}

function refreshCaseButtons() {
  const ai = dialog.querySelector('[data-action="ai-case"]');
  if (!ai) return;
  const filtered = Object.values(readCaseFilters()).some(Boolean);
  ai.querySelector("span").textContent = filtered ? "AI 依條件出題" : "AI 隨機出題";
  ai.disabled = !online || Boolean(requestController);
  dialog.querySelector('[data-action="local-case"]').disabled = filtered || Boolean(requestController);
}

function startCase(puzzle, difficulty, source, localIndex, notice = "", filters = caseFilters()) {
  letterController?.abort();
  letterController = null;
  const scheme = newScheme(difficulty);
  game = { puzzle, scheme, source, localIndex, fullAddress: true, filters, caseNumber: game.caseNumber + 1, best: game.best,
    guesses: {}, revealed: [], notes: {}, history: [], pinned: [], legacyLosses: 0, memo: "", won: false };
  board = buildBoard(puzzle.place, scheme, game.fullAddress);
  cells = board.flatMap((group) => group.cells.filter((cell) => cell.letter));
  view = "investigation";
  report = notice;
  activeToken = "";
  saveGame();
  dialog.close();
  render();
  window.scrollTo(0, 0);
  document.querySelector('.navigation [data-view="investigation"]').focus();
  announce("新案件已開始。第一封信已送達。");
}

function startLocalCase() {
  const localIndex = (game.localIndex + 1) % localCases.length;
  const difficulty = dialog.querySelector('[name="difficulty"]:checked').value;
  startCase(localCases[localIndex], difficulty, "local", localIndex);
}

async function startAiCase() {
  if (requestController) return;
  const controller = new AbortController();
  requestController = controller;
  const status = dialog.querySelector("#new-case-status");
  const controls = dialog.querySelectorAll("fieldset");
  const difficulty = dialog.querySelector('[name="difficulty"]:checked').value;
  const filters = readCaseFilters();
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  const url = params.size ? `/api/case?${params}` : "/api/case";
  refreshCaseButtons();
  controls.forEach((fieldset) => { fieldset.disabled = true; });
  status.textContent = "正在生成新案件…";
  try {
    const response = await fetch(url, { method: "POST", signal: controller.signal });
    const result = await response.json();
    if (controller.signal.aborted || !dialog.open) return;
    const puzzle = normalizeCase(result.case);
    if (!response.ok || !puzzle) {
      status.textContent = typeof result.message === "string" ? result.message : "AI 沒有回傳可用的案件。";
      return;
    }
    startCase(puzzle, difficulty, "ai", game.localIndex, result.notice || "", filters);
  } catch {
    if (!controller.signal.aborted && dialog.open) status.textContent = "無法連上出題服務。可以重試，或選擇內建案件。";
  } finally {
    if (requestController === controller) requestController = null;
    controls.forEach((fieldset) => { fieldset.disabled = false; });
    refreshCaseButtons();
  }
}

async function restoreGoogleCase(saved) {
  const current = game;
  try {
    const place = await fetchLetterPlace(saved.placeId);
    if (game !== current || Object.keys(game.guesses).length || game.revealed.length || Object.keys(game.notes).length || game.memo || game.won) return;
    const restored = loadGame(saved, place);
    if (restored.puzzle.place.id !== saved.placeId) throw new Error("Place changed");
    game = restored;
    board = buildBoard(game.puzzle.place, game.scheme, game.fullAddress);
    cells = board.flatMap((group) => group.cells.filter((cell) => cell.letter));
    if (notebook.matches(":popover-open")) renderNotebook();
    render();
  } catch {
    if (game === current && !Object.keys(game.guesses).length && !game.revealed.length) newReport("暫時無法重開上一題的地圖資料。你仍可調查目前的內建案件。");
  }
}

viewContent.addEventListener("input", (event) => {
  const cell = event.target;
  if (!cell.dataset.token || cell.readOnly || event.isComposing) return;
  const letter = cell.value.toUpperCase().replace(/[^A-Z]/g, "").slice(-1);
  if (letter) game.guesses[cell.dataset.token] = letter;
  else delete game.guesses[cell.dataset.token];
  saveGame();
  updateBoard();
  if (letter && !focusCell(Number(cell.dataset.slot) + 1)) cell.select();
});

viewContent.addEventListener("focusin", (event) => {
  activeToken = event.target.dataset.token || "";
  updateBoard();
  if (activeToken) event.target.select();
});

viewContent.addEventListener("keydown", (event) => {
  const cell = event.target;
  if (!cell.dataset.token || event.isComposing) return;
  const slot = Number(cell.dataset.slot);
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    const direction = event.key === "ArrowRight" ? 1 : -1;
    event.preventDefault();
    focusCell(slot + direction, direction);
  } else if (event.key === "Backspace" && !cell.value) {
    event.preventDefault();
    const previous = focusCell(slot - 1, -1);
    if (previous) {
      delete game.guesses[previous.dataset.token];
      saveGame();
      updateBoard();
    }
  }
});

function pasteLetters(text) {
  const letters = text.toUpperCase().replace(/[^A-Z]/g, "");
  if (!game.fullAddress || letters.length <= cells.length) return letters;

  let cursor = 0;
  let answer = "";
  const sections = puzzleSections(game.puzzle.place, true);
  for (const section of sections) {
    const length = section.name.replace(/[^A-Za-z]/g, "").length;
    const suffix = section.suffix.toUpperCase();
    answer += letters.slice(cursor, cursor + length);
    cursor += length;
    if (!letters.startsWith(suffix, cursor)) return letters;
    cursor += suffix.length;
  }
  return cursor === letters.length ? answer : letters;
}

viewContent.addEventListener("paste", (event) => {
  const cell = event.target;
  if (!cell.dataset.token || cell.readOnly) return;
  event.preventDefault();
  const letters = pasteLetters(event.clipboardData.getData("text"));
  if (!letters) return;
  const cells = [...viewContent.querySelectorAll("[data-slot]")];
  const start = letters.length === cells.length ? 0 : Number(cell.dataset.slot);
  if (start + letters.length > cells.length) {
    newReport("貼上的字母超過剩餘格數。請核對名稱和欄位順序。");
    return;
  }
  const guesses = new Map();
  for (const [index, letter] of [...letters].entries()) {
    const target = cells[start + index];
    if (!target) break;
    const token = target.dataset.token;
    if ((target.readOnly && target.value !== letter) || (guesses.has(token) && guesses.get(token) !== letter)) {
      newReport("貼上的文字與已確認字母或重複代碼不一致。請核對後再試。");
      return;
    }
    if (!target.readOnly) guesses.set(token, letter);
  }
  for (const [token, letter] of guesses) game.guesses[token] = letter;
  saveGame();
  newReport("");
  updateBoard();
  focusCell(start + letters.length);
});

viewContent.addEventListener("submit", (event) => {
  event.preventDefault();
  if (event.target.id === "answer-form") submitAnswer();
});

dialog.addEventListener("close", () => {
  requestController?.abort();
  requestController = null;
});

dialog.addEventListener("change", (event) => {
  if (!event.target.closest(".case-filters")) return;
  if (event.target.name === "city") {
    const { value: city } = event.target;
    const select = dialog.querySelector('[name="district"]');
    select.replaceChildren(new Option(city ? "不限行政區" : "請先選縣市", ""));
    if (city) {
      for (const district of Object.keys(taiwanAreas[city].districts)) select.add(new Option(district, district));
    }
    select.disabled = !city;
  }
  refreshCaseButtons();
});

notebook.addEventListener("toggle", syncNotebookButtons);
notebook.addEventListener("input", (event) => {
  const input = event.target;
  if (input.hasAttribute("data-memo")) game.memo = input.value;
  else if (input.dataset.note) {
    const letter = input.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 1);
    input.value = letter;
    if (letter) game.notes[input.dataset.note] = letter;
    else delete game.notes[input.dataset.note];
    notebook.querySelector(`[data-copy-note="${input.dataset.note}"]`).disabled = !letter || game.won;
  }
  saveGame();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !dialog.open && notebook.matches(":popover-open")) notebook.hidePopover();
});

document.querySelectorAll("[data-icon]").forEach((element) => { element.innerHTML = icon(element.dataset.icon); });

document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const { action, view: nextView, copyNote: notePosition, fragment, pinFragment: pin } = button.dataset;
  if (nextView) {
    view = nextView;
    activeToken = "";
    render();
  } else if (action === "help") showHelp();
  else if (action === "notebook") toggleNotebook();
  else if (action === "close-notebook") notebook.hidePopover();
  else if (fragment !== undefined) void showFragment(Number(fragment));
  else if (pin !== undefined) pinFragment(Number(pin));
  else if (notePosition) copyNote(Number(notePosition));
  else if (action === "restart") showNewCase();
  else if (action === "close") dialog.close();
  else if (action === "result") showResult();
  else if (action === "clue") submitAnswer(true);
  else if (action === "local-case") startLocalCase();
  else if (action === "ai-case") void startAiCase();
  else if (action === "clear") {
    game.guesses = {};
    saveGame();
    updateBoard();
    focusCell(0);
  }
});

render();
if (!savedGame) saveGame();
if (savedGame?.google && online) void restoreGoogleCase(savedGame);
