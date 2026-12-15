/*
  Static Pyret compiled-output viewer, shared by the C11 and WASM demo pages.

  Every edit to the source is compiled in the page with the same front end the
  CLIs use (compileStaticDAG), then handed to the backend:
    - c11:  compileDAGToC(dag)    -> C source text
    - wasm: compileDAGToWasm(dag) -> a .wasm module, shown as WAT via wabt
  Nothing is sent anywhere.

  Generated functions carry their Pyret origin (demo-branch patches):
    - C:    a "/* @pyret <module-uri> :: <label> * /" comment above each function
    - WASM: a `name` section, plus artifact.funcLabels [{fnIdx, name, unit}]
  "My module" keeps only functions whose module is the program being edited
  (dag.leaf); the other scopes show the compiled stdlib too.
*/
(function () {
  "use strict";

  var BACKEND = document.body.getAttribute("data-backend"); // "c11" | "wasm"
  var SP = window.StaticPyretBrowser;
  var $ = function (id) { return document.getElementById(id); };

  var srcEl = $("source");
  var codeEl = $("code");
  var statsEl = $("stats");
  var statusEl = $("status");
  var scopeEl = $("scope");
  var exampleEl = $("example");
  var downloadBtn = $("download");
  var runBtn = $("run");
  var runOut = $("run-output");

  var HIGHLIGHT_LIMIT = 600 * 1024; // larger views are shown as plain text
  var last = null;
  var wabt = null;
  var token = 0;
  var compilesFinished = 0;
  var timer = null;

  function finished() {
    compilesFinished += 1;
    document.body.setAttribute("data-compiles", String(compilesFinished));
  }

  // ---------- examples + editor ----------

  PYRET_DEMO_EXAMPLES.forEach(function (ex, i) {
    var o = document.createElement("option");
    o.value = String(i);
    o.textContent = ex.name;
    exampleEl.appendChild(o);
  });
  exampleEl.addEventListener("change", function () {
    srcEl.value = PYRET_DEMO_EXAMPLES[+exampleEl.value].src;
    schedule(0);
  });
  srcEl.value = PYRET_DEMO_EXAMPLES[0].src;

  srcEl.addEventListener("keydown", function (e) {
    if (e.key === "Tab") {
      e.preventDefault();
      srcEl.setRangeText("  ", srcEl.selectionStart, srcEl.selectionEnd, "end");
      schedule();
    }
  });
  srcEl.addEventListener("input", function () { schedule(); });
  scopeEl.addEventListener("change", render);

  function schedule(delay) {
    clearTimeout(timer);
    timer = setTimeout(compile, delay === undefined ? 500 : delay);
  }

  // ---------- highlighting ----------

  function esc(s) {
    return s.replace(/[&<>]/g, function (c) { return c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;"; });
  }

  var C_RULES = [
    ["pyret", /\/\* @pyret [^\n]*?\*\//y],
    ["com", /\/\*[\s\S]*?\*\/|\/\/[^\n]*/y],
    ["str", /"(?:[^"\\\n]|\\.)*"/y],
    ["kw", /\b(?:static|const|void|return|if|else|for|while|switch|case|break|default|goto|continue|sizeof|typedef|struct|int|double|int64_t|uint64_t|int32_t|uint32_t|size_t|bool)\b/y],
    ["ty", /\bsp_(?:val|closure|variant_meta)\b/y],
    ["fn", /\bsp_(?:def_fn|def_mth|def_init|val_init|lam|mod_main)_\d+\b/y],
    ["num", /\b\d+(?:\.\d+)?(?:LL|ULL|u|U)?\b/y],
  ];
  var WAT_RULES = [
    ["com", /;;[^\n]*/y],
    ["str", /"(?:[^"\\\n]|\\.)*"/y],
    ["kw", /\((?:func|param|result|local|type|module|import|export|table|memory|global|elem|data|tag|mut)\b/y],
    ["ctl", /\b(?:block|loop|if|else|end|then|br|br_if|br_table|return|return_call|return_call_indirect|call|call_indirect|try_table|throw|throw_ref|unreachable|select|drop)\b/y],
    ["fn", /\$[^\s()]+/y],
    ["op", /\b[if](?:32|64)\.[a-z0-9_]+\b|\b(?:local|global|memory|table|ref)\.[a-z_]+\b/y],
    ["num", /-?\b\d+(?:\.\d+)?\b/y],
  ];

  function highlight(text, rules) {
    if (text.length > HIGHLIGHT_LIMIT) return esc(text);
    var out = [];
    var plainStart = 0;
    var i = 0;
    var n = text.length;
    while (i < n) {
      var matched = false;
      for (var r = 0; r < rules.length; r++) {
        var re = rules[r][1];
        re.lastIndex = i;
        var m = re.exec(text);
        if (m && m[0].length > 0) {
          if (plainStart < i) out.push(esc(text.slice(plainStart, i)));
          out.push('<span class="h-' + rules[r][0] + '">' + esc(m[0]) + "</span>");
          i += m[0].length;
          plainStart = i;
          matched = true;
          break;
        }
      }
      if (!matched) {
        // skip to the next character that could start a token
        i += 1;
        while (i < n && /[A-Za-z0-9_]/.test(text[i]) && /[A-Za-z0-9_]/.test(text[i - 1])) i += 1;
      }
    }
    if (plainStart < n) out.push(esc(text.slice(plainStart)));
    return out.join("");
  }

  // ---------- splitting output into labeled functions ----------

  function chunkC(text) {
    var lines = text.split("\n");
    var chunks = [];
    for (var i = 0; i < lines.length; i++) {
      var m = /^\/\* @pyret (\S+) :: (.*) \*\/$/.exec(lines[i]);
      if (!m) continue;
      var start = i;
      while (i < lines.length && lines[i] !== "}") i++;
      chunks.push({ unit: m[1], label: m[2], text: lines.slice(start, i + 1).join("\n") });
    }
    return chunks;
  }

  function chunkWat(text) {
    var lines = text.split("\n");
    var chunks = [];
    for (var i = 0; i < lines.length; i++) {
      var m = /^  \(func \$(\S+)/.exec(lines[i]);
      if (!m) continue;
      var start = i;
      i++;
      while (i < lines.length && !/^  \(/.test(lines[i]) && lines[i] !== ")") i++;
      chunks.push({ name: m[1], text: lines.slice(start, i).join("\n") });
      i--;
    }
    return chunks;
  }

  // ---------- compile ----------

  async function ensureWabt() {
    if (!wabt) wabt = await WabtModule();
    return wabt;
  }

  async function compile() {
    var my = ++token;
    var src = srcEl.value;
    statusEl.textContent = "Compiling…";
    statusEl.className = "busy";
    downloadBtn.disabled = true;
    if (runBtn) runBtn.disabled = true;
    await new Promise(function (r) { setTimeout(r, 0); });
    try {
      var t0 = performance.now();
      var res = SP.compileStaticDAG(src, {});
      var t1 = performance.now();
      var result = { leaf: res.dag.leaf.name, frontMs: t1 - t0 };
      if (BACKEND === "c11") {
        result.text = SP.compileDAGToC(res.dag);
        result.backMs = performance.now() - t1;
        result.chunks = chunkC(result.text);
      } else {
        var artifact = SP.compileDAGToWasm(res.dag);
        result.backMs = performance.now() - t1;
        result.artifact = artifact;
        // wasmBytes is a view into a larger buffer; wabt reads the whole
        // underlying buffer, so hand it an exact copy.
        result.bytes = artifact.wasmBytes.slice();
        var w = await ensureWabt();
        var mod = w.readWasm(result.bytes, { readDebugNames: true, exceptions: true, tail_call: true });
        mod.generateNames();
        mod.applyNames();
        result.text = mod.toText({ foldExprs: false, inlineExport: true });
        mod.destroy();
        result.chunks = chunkWat(result.text);
        var unitOf = {};
        (artifact.funcLabels || []).forEach(function (fl) { unitOf[fl.name] = fl.unit; });
        result.unitOf = unitOf;
      }
      if (my !== token) return;
      last = result;
      statusEl.textContent = "Compiled";
      statusEl.className = "ok";
      downloadBtn.disabled = false;
      if (runBtn) runBtn.disabled = false;
      render();
    } catch (e) {
      if (my !== token) return;
      last = null;
      statusEl.textContent = "Compile error";
      statusEl.className = "err";
      statsEl.textContent = "";
      codeEl.className = "error";
      codeEl.textContent = String(e && e.message ? e.message : e);
    } finally {
      if (my === token) finished();
    }
  }

  // ---------- render ----------

  function kb(n) { return (n / 1024).toFixed(1) + " KB"; }
  function ms(n) { return Math.round(n) + " ms"; }

  function render() {
    if (!last) return;
    var scope = scopeEl.value;
    var shown;
    var stats;
    if (BACKEND === "c11") {
      var mine = last.chunks.filter(function (c) { return c.unit === last.leaf; });
      shown = scope === "mine" ? mine.map(function (c) { return c.text; }).join("\n\n") : last.text;
      stats = [
        "front end " + ms(last.frontMs) + " + C codegen " + ms(last.backMs),
        "C file " + kb(last.text.length) + ", " + last.text.split("\n").length + " lines",
        "functions: " + mine.length + " from this program, " + last.chunks.length + " generated in all",
      ];
    } else {
      var a = last.artifact;
      var labeled = last.chunks.filter(function (c) { return c.name in last.unitOf; });
      var mineW = labeled.filter(function (c) { return last.unitOf[c.name] === last.leaf; });
      if (scope === "mine") shown = mineW.map(function (c) { return c.text; }).join("\n\n");
      else if (scope === "generated") shown = labeled.map(function (c) { return c.text; }).join("\n\n");
      else shown = last.text;
      stats = [
        "front end " + ms(last.frontMs) + " + WASM codegen " + ms(last.backMs),
        "module " + kb(a.wasmBytes.length) + " (C runtime linked in)",
        "functions: " + mineW.length + " from this program, " + labeled.length +
          " generated in all, " + a.firstGeneratedFnIdx + " imports + runtime",
      ];
    }
    statsEl.textContent = stats.join("  ·  ");
    codeEl.className = "";
    if (!shown) {
      codeEl.textContent = "(nothing from this program in the output)";
      return;
    }
    codeEl.innerHTML = highlight(shown, BACKEND === "c11" ? C_RULES : WAT_RULES);
    if (shown.length > HIGHLIGHT_LIMIT) {
      codeEl.insertAdjacentHTML("afterbegin", '<span class="h-com">;; ' + kb(shown.length) + " — shown without highlighting\n\n</span>");
    }
  }

  // ---------- download ----------

  downloadBtn.addEventListener("click", function () {
    if (!last) return;
    var blob = BACKEND === "c11"
      ? new Blob([last.text], { type: "text/x-c" })
      : new Blob([last.bytes], { type: "application/wasm" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = BACKEND === "c11" ? "program.c" : "program.wasm";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });

  // ---------- run (WASM only) ----------

  if (runBtn) {
    var hasJspi = typeof WebAssembly.Suspending === "function" && typeof WebAssembly.promising === "function";
    $("jspi").textContent = hasJspi ? "JSPI available" : "no JSPI in this browser: running without async host calls";
    runBtn.addEventListener("click", async function () {
      if (!last) return;
      runBtn.disabled = true;
      runOut.className = "";
      runOut.textContent = "Running…";
      var t0 = performance.now();
      try {
        var r = hasJspi
          ? await SP.runCompiledWasmAsync(last.artifact, {})
          : SP.runCompiledWasmSync(last.artifact, {});
        var text = (r.stdout || "").replace(/\s+$/, "") + (r.stderr ? "\n" + r.stderr.replace(/\s+$/, "") : "");
        runOut.textContent = text + "\n\n[exit " + r.exitCode + ", instantiate " + ms(r.instantiateMs || 0) +
          ", run " + ms(r.execMs || 0) + ", wall " + ms(performance.now() - t0) + "]";
        runOut.className = r.exitCode === 0 ? "" : "error";
      } catch (e) {
        runOut.className = "error";
        runOut.textContent = String(e && e.stack ? e.stack : e);
      } finally {
        runBtn.disabled = false;
      }
    });
  }

  // ---------- start ----------

  (async function () {
    statusEl.textContent = "Loading Lean checker…";
    try {
      if (typeof SP.initLeanWasm === "function") await SP.initLeanWasm(window.createStaticPyretChecker);
      $("lean").textContent = "Lean checker loaded";
    } catch (e) {
      $("lean").textContent = "Lean checker unavailable";
    }
    if (BACKEND === "wasm") {
      var resp = await fetch("./pyret_wasm_rt.wasm");
      window.__STATIC_PYRET_WASM_RT_BYTES__ = new Uint8Array(await resp.arrayBuffer());
    }
    compile();
  })();
})();
