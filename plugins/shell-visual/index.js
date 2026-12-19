(() => {
  "use strict";

  // ===================== parte pura (testavel no node) =====================
  const MAX_PARSE = 60000;
  const MAX_FILES = 20;
  const MAX_STEPS = 12;
  const EXT =
    "py|js|ts|tsx|jsx|mjs|cjs|json|md|txt|css|scss|html|ps1|sh|bat|cmd|go|rs|java|c|h|cpp|hpp|yaml|yml|toml|sql|ini|cfg|xml|vue|svelte|php|rb|lua|kt|swift|cs|csv|log|env";
  const FILE_RE = new RegExp("((?:[A-Za-z]:)?[^\\s'\"`<>|;&]*[\\w.\\-]+\\.(?:" + EXT + "))\\b", "g");

  const stripAnsi = (s) => {
    let t = String(s || "");
    if (t.indexOf("\x1b") !== -1) t = t.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g, "");
    if (t.indexOf("\r") !== -1) t = t.replace(/\r\n?/g, "\n");
    return t;
  };

  function cleanPath(raw) {
    let p = String(raw || "").trim().replace(/^[`'"]+|[`'"]+$/g, "");
    p = p.replace(/[),:;]+$/g, "");
    if (!p || p === "-" || p === "..." || p === ".") return "";
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p)) return "";
    if (/^(nul|con|\/dev\/null)$/i.test(p)) return "";
    if (/^&[12]$/.test(p)) return "";
    if (p.length > 260) return "";
    p = p.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
    while (p.startsWith("./")) p = p.slice(2);
    return p;
  }

  function segments(command) {
    const out = [];
    let buf = "";
    let quote = "";
    const push = () => {
      if (buf.trim()) out.push(buf.trim());
      buf = "";
    };
    for (let i = 0; i < command.length; i++) {
      const ch = command[i];
      if (quote) {
        buf += ch;
        if (ch === quote && command[i - 1] !== "\\") quote = "";
        continue;
      }
      if (ch === "'" || ch === '"' || ch === "`") {
        quote = ch;
        buf += ch;
        continue;
      }
      if ((ch === "&" && command[i + 1] === "&") || (ch === "|" && command[i + 1] === "|")) {
        push();
        i++;
        continue;
      }
      if (ch === ";" || ch === "\n" || ch === "|") {
        push();
        continue;
      }
      buf += ch;
    }
    push();
    return out;
  }

  function mergeHeredocs(list) {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const seg = list[i];
      const m = seg.match(/<<-?\s*['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?/);
      if (!m) {
        out.push(seg);
        continue;
      }
      const term = m[1];
      let merged = seg;
      let j = i + 1;
      while (j < list.length) {
        merged += "\n" + list[j];
        if (list[j].trim() === term) break;
        j++;
      }
      out.push(merged);
      i = j;
    }
    return out;
  }

  function explain(seg) {
    const first = String(seg || "").split("\n")[0].trim().replace(/\s+/g, " ");
    const cmd = first.length > 100 ? first.slice(0, 97) + "..." : first;
    const low = first.toLowerCase();
    const rules = [
      [/^mkdir\b/, "cria pasta", "prepara o destino dos arquivos"],
      [/^cd\b/, "entra na pasta", "os proximos comandos rodam ali"],
      [/^(pip3?|npm|yarn|pnpm|bun)\b.*\b(install|add|i)\b/, "instala dependencias", "o projeto precisa delas para rodar"],
      [/^(python|python3|py)\b/, "executa Python", "roda o script que faz o trabalho"],
      [/^node\b/, "executa Node", "roda o script que faz o trabalho"],
      [/^(pytest|py\.test)\b/, "roda testes", "valida o que foi feito"],
      [/^(npm|bun|yarn|pnpm)\s+(run\s+)?test\b/, "roda testes", "valida o que foi feito"],
      [/^git\b/, "git", "versiona as mudancas"],
      [/^(curl|wget)\b/, "baixa recurso", "traz algo da rede"],
      [/(^|[^0-9&])>{1,2}\|?\s*\S|\btee\b|\bset-content\b|\bout-file\b|\badd-content\b/, "escreve arquivo", "cria/atualiza o conteudo"],
      [/^(cat|type|get-content)\b/, "le arquivo", ""],
      [/^(ls|dir|get-childitem)\b/, "lista arquivos", "confere o que existe"],
      [/^(rm|del|remove-item)\b/, "remove", ""],
      [/^(cp|copy|copy-item)\b/, "copia", ""],
      [/^(mv|move|move-item)\b/, "move", ""],
    ];
    for (const rule of rules) if (rule[0].test(low)) return { cmd, what: rule[1], why: rule[2] };
    return { cmd, what: "roda comando", why: "" };
  }

  function filesFromSegment(seg) {
    const found = [];
    const add = (p, action) => {
      const path = cleanPath(p);
      if (path) found.push({ path, action });
    };
    let m;
    const quoted = [...seg.matchAll(/"[^"]*"|'[^']*'|`[^`]*`/g)].map((q) => [q.index, q.index + q[0].length]);
    const inQuote = (i) => quoted.some(([a, b]) => i > a && i < b);
    const redirect = /(?:^|[^0-9&])?>{1,2}\|?\s*("[^"]+"|'[^']+'|[^\s;&|<>]+)/g;
    while ((m = redirect.exec(seg))) {
      if (inQuote(m.index + m[0].indexOf(">"))) continue;
      const target = m[1].replace(/^["']|["']$/g, "");
      if (/^\/dev\/null$|^NUL$|^\$null$|^&[12]$|^con$/i.test(target)) continue;
      add(target, />>/.test(m[0]) ? "modified" : "created");
    }
    const tee = /\btee\s+(?:-a\s+)?("[^"]+"|'[^']+'|[^\s;&|]+)/g;
    while ((m = tee.exec(seg))) add(m[1], /-a/.test(m[0]) ? "modified" : "modified");
    const splitArgs = (s) => (s.match(/"[^"]*"|'[^']*'|[^\s]+/g) || []).map((t) => t.replace(/^["']|["']$/g, ""));
    const touch = /\btouch\s+([^;&|]+)/g;
    while ((m = touch.exec(seg)))
      for (const p of splitArgs(m[1])) add(p, "created");
    const mkdir = /\bmkdir\s+(?:-[a-zA-Z]+\s+)*([^;&|]+)/g;
    while ((m = mkdir.exec(seg)))
      for (const p of splitArgs(m[1])) add(p, "created");
    const sedInPlace = /\b(?:sed|perl)\s+-[a-zA-Z]*i[a-zA-Z]*\b[^;&|]*?\s([^\s;&|]+)\s*$/g;
    while ((m = sedInPlace.exec(seg))) add(m[1], "modified");
    const curlOut = /\b(?:curl|wget)\b[^;&|]*?\s(?:-o|-O|--output|-OutFile)\s+("[^"]+"|'[^']+'|[^\s;&|]+)/g;
    while ((m = curlOut.exec(seg))) add(m[1], "created");
    const psWrite = /\b(?:Set-Content|Out-File|Add-Content)\b[^;&|]*?(?:-Path|-FilePath|-LiteralPath)\s+("[^"]+"|'[^']+'|[^\s;&|]+)/gi;
    while ((m = psWrite.exec(seg))) add(m[1], /Add-Content/i.test(m[0]) ? "modified" : "created");
    const copyTo = /\b(?:cp|copy|mv|move|install)\s+(?:-[a-zA-Z]+\s+)*[^\s;&|]+\s+("[^"]+"|'[^']+'|[^\s;&|]+)/g;
    while ((m = copyTo.exec(seg))) add(m[1], "created");
    return found;
  }

  const INLINE_WRITES = [
    /\bopen\s*\(\s*(['"])([^'"]+)\1\s*,\s*['"][^'"]*[wa][^'"]*['"]/g,
    /\bPath\s*\(\s*(['"])([^'"]+)\1\s*\)\s*\.\s*write_(?:text|bytes)\b/g,
    /\b(?:writeFileSync|writeFile|appendFileSync|appendFile)\s*\(\s*(['"])([^'"]+)\1/g,
    /\bBun\s*\.\s*write\s*\(\s*(['"])([^'"]+)\1/g,
  ];

  function inlineWrites(command) {
    const out = [];
    for (const re of INLINE_WRITES) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(command))) {
        const path = cleanPath(m[2]);
        if (path) out.push({ path, action: "modified" });
      }
    }
    return out;
  }

  const NEVER = [
    /^\s*File ".*", line \d+/,
    /^\s+at .+ \(.+:\d+:\d+\)/,
    /^(Reading|Loaded|Loading|Skipping|Ignoring)\b/i,
    /^(PASSED|FAILED|ERROR)\s/,
    /^Traceback\b/,
    /^During handling\b/,
    /node_modules[\\/]/,
    /^\s*[MADRCU?]{1,2}\s+\S/,
    /^\?\?\s/,
  ];
  const STRONG = [
    [/^create mode \d+ (.+)$/gm, "created"],
    [/^\+\+\+ b\/(.+)$/gm, "modified"],
    [/^patching file (.+)$/gm, "modified"],
    [/^(?:wrote|saved(?: to)?|created|generated|output written to)\s+[`'"]?([^\s`'"]+)[`'"]?$/gim, "created"],
    [/^(?:Writing|Updating)\s+([^\s]+)$/gm, "modified"],
  ];

  function filesFromOutput(output) {
    const out = [];
    for (const raw of String(output || "").split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      if (NEVER.some((re) => re.test(line))) continue;
      let matched = false;
      for (const pair of STRONG) {
        const re = pair[0];
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(line))) {
          const path = cleanPath(m[1]);
          if (path) out.push({ path, action: pair[1] });
          matched = true;
        }
      }
      if (matched) continue;
      if (line.indexOf(".") === -1) continue; // FILE_RE exige ponto
      for (const m of line.matchAll(FILE_RE)) {
        const path = cleanPath(m[1]);
        if (path) out.push({ path, action: "changed" });
      }
    }
    return out;
  }

  function derive(command, output) {
    const text = String(output || "");
    const capped = text.length > MAX_PARSE ? text.slice(0, MAX_PARSE) : text;
    const files = new Map();
    const rank = { changed: 0, modified: 1, created: 2 };
    const addFile = (path, action) => {
      const key = path.toLowerCase();
      const prev = files.get(key);
      if (!prev) files.set(key, { path, action });
      else if (rank[action] > rank[prev.action]) prev.action = action;
    };
    const steps = [];
    for (const seg of mergeHeredocs(segments(String(command || "")))) {
      const info = explain(seg);
      const segFiles = filesFromSegment(seg);
      for (const f of segFiles) addFile(f.path, f.action);
      steps.push({ cmd: info.cmd, what: info.what, why: info.why, files: segFiles.map((f) => f.path) });
    }
    for (const f of filesFromOutput(capped)) addFile(f.path, f.action);
    for (const f of inlineWrites(String(command || ""))) addFile(f.path, f.action);
    const list = [...files.values()];
    return {
      files: list.slice(0, MAX_FILES),
      steps: steps.slice(0, MAX_STEPS),
      totalFiles: list.length,
      totalSteps: steps.length,
      incomplete: list.length > MAX_FILES || steps.length > MAX_STEPS || text.length > MAX_PARSE,
    };
  }

  const api = { derive, segments, mergeHeredocs, explain, filesFromSegment, filesFromOutput, inlineWrites, cleanPath };

  if (typeof window === "undefined") {
    if (typeof module !== "undefined") module.exports = api;
    return;
  }
  window.__ksvDerive = derive;

  // ===================== parte DOM =====================
  if (window.__ksvStarted && window.__ksvStop) window.__ksvStop();
  window.__ksvStarted = true;

  const CARD_ATTR = "data-ksv-card";
  const RAW_ATTR = "data-ksv-raw";
  const SIG_ATTR = "data-ksv-sig";
  const SELECTOR = '[data-component="bash-output"][data-variant="shell"]';
  const cardOf = new WeakMap();
  let uid = 0;
  let observer;

  const hash = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };

  function buildCard() {
    const card = document.createElement("div");
    card.className = "ksv-card";
    card.setAttribute(CARD_ATTR, "");
    const head = document.createElement("div");
    head.className = "ksv-head";
    const title = document.createElement("span");
    title.className = "ksv-title";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "ksv-toggle";
    head.append(title, toggle);
    const files = document.createElement("ul");
    files.className = "ksv-files";
    files.setAttribute("aria-label", "arquivos");
    const steps = document.createElement("ol");
    steps.className = "ksv-steps";
    steps.setAttribute("aria-label", "passos");
    card.append(head, files, steps);
    return card;
  }

  function chip(file) {
    const li = document.createElement("li");
    li.className = "ksv-file";
    li.setAttribute("data-action", file.action);
    const name = document.createElement("code");
    name.textContent = file.path.split("/").pop();
    const dir = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "";
    if (dir) {
      const small = document.createElement("span");
      small.className = "ksv-dir";
      small.textContent = dir;
      li.append(name, small);
    } else li.append(name);
    const badge = document.createElement("span");
    badge.className = "ksv-badge";
    badge.textContent = file.action === "created" ? "criado" : file.action === "modified" ? "alterado" : "visto";
    li.append(badge);
    return li;
  }

  function stepItem(step, index) {
    const li = document.createElement("li");
    li.className = "ksv-step";
    const n = document.createElement("span");
    n.className = "ksv-step-n";
    n.textContent = String(index + 1);
    const body = document.createElement("div");
    body.className = "ksv-step-body";
    const code = document.createElement("code");
    code.textContent = step.cmd;
    const desc = document.createElement("span");
    desc.textContent = step.what + (step.why ? " - " + step.why : "");
    body.append(code, desc);
    li.append(n, body);
    return li;
  }

  function renderCard(card, activity, raw) {
    card.querySelector(".ksv-title").textContent =
      (activity.totalFiles ? activity.totalFiles + " arquivo(s)" : "sem arquivos detectados") +
      " - " + activity.totalSteps + " passo(s)" +
      (activity.incomplete ? " (parcial)" : "");
    const files = card.querySelector(".ksv-files");
    files.replaceChildren(...activity.files.map(chip));
    const steps = card.querySelector(".ksv-steps");
    steps.replaceChildren(...activity.steps.map(stepItem));
    const toggle = card.querySelector(".ksv-toggle");
    const collapsed = raw.getAttribute(RAW_ATTR) !== "open";
    toggle.textContent = collapsed ? "ver saida completa" : "recolher saida";
    toggle.setAttribute("aria-expanded", String(!collapsed));
    if (!raw.id) raw.id = "ksv-raw-" + ++uid;
    toggle.setAttribute("aria-controls", raw.id);
    toggle.onclick = () => {
      raw.setAttribute(RAW_ATTR, collapsed ? "open" : "collapsed");
      renderCard(card, activity, raw);
    };
  }

  function processElement(el) {
    const cmdNodes = el.querySelectorAll('[data-slot="bash-command"] code');
    const outNodes = el.querySelectorAll('[data-slot="bash-result"] code');
    if (!cmdNodes.length && !outNodes.length) return;
    const command = [...cmdNodes].map((n) => n.textContent || "").join("\n");
    const rawOut = [...outNodes].map((n) => n.textContent || "").join("\n");
    const output = stripAnsi(rawOut.length > MAX_PARSE ? rawOut.slice(0, MAX_PARSE) : rawOut);
    const sig = command.length + ":" + output.length + ":" + hash(command + "\u0000" + output);
    if (el.getAttribute(SIG_ATTR) === sig) return;
    const activity = derive(command, output);
    const outLines = output ? output.split("\n").length : 0;
    if (!activity.totalFiles && outLines <= 12) {
      el.setAttribute(SIG_ATTR, sig);
      el.removeAttribute(RAW_ATTR); // sem card nao ha toggle: libera a saida
      const prev = el.previousElementSibling;
      if (prev && prev.hasAttribute(CARD_ATTR)) prev.remove();
      return;
    }
    el.setAttribute(SIG_ATTR, sig);
    if (!el.hasAttribute(RAW_ATTR)) el.setAttribute(RAW_ATTR, "collapsed");
    let card = cardOf.get(el);
    if (!card || !card.isConnected || card.nextElementSibling !== el) {
      if (card && card.isConnected) card.remove();
      card = buildCard();
      cardOf.set(el, card);
      el.parentNode.insertBefore(card, el);
    }
    renderCard(card, activity, el);
  }

  const pending = new Set();
  let scheduled = false;
  function scan() {
    scheduled = false;
    for (const card of document.querySelectorAll("[" + CARD_ATTR + "]")) {
      const el = card.nextElementSibling;
      if (!el || !el.matches(SELECTOR) || cardOf.get(el) !== card) card.remove();
    }
    const queue = pending.size ? [...pending] : [...document.querySelectorAll(SELECTOR)];
    pending.clear();
    let n = 0;
    for (const el of queue) {
      if (n++ >= 40) break;
      try {
        processElement(el);
      } catch (e) {
        el.removeAttribute(SIG_ATTR);
      }
    }
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(scan);
  }

  const start = () => {
    observer = new MutationObserver((records) => {
      for (const r of records) {
        const t = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        const el = t && t.closest ? t.closest(SELECTOR) : null;
        if (el) pending.add(el);
        else if (r.removedNodes && r.removedNodes.length) schedule();
        if (r.addedNodes && r.addedNodes.length) {
          for (const node of r.addedNodes) {
            if (node.nodeType !== 1) continue;
            if (node.matches && node.matches(SELECTOR)) pending.add(node);
            else if (node.querySelector) {
              const hit = node.querySelector(SELECTOR);
              if (hit) pending.add(hit);
            }
          }
        }
      }
      if (pending.size) schedule();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    schedule();
  };
  window.__ksvStop = () => {
    if (observer) observer.disconnect();
  };
  if (document.documentElement) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
