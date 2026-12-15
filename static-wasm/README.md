# Static Pyret → WebAssembly, compiled and run in the browser

Live: **https://jpolitz.github.io/pyret-demos/static-wasm/**

Needs to be served (it `fetch`es `pyret_wasm_rt.wasm` and `checker.wasm`):

```sh
python3 -m http.server 8091
# then http://127.0.0.1:8091/
```

Every edit is compiled in the page: the Static Pyret front end
(`compileStaticDAG`, Lean checker loaded) and then the WASM backend
(`compileDAGToWasm`), which links the generated code against the precompiled C
runtime (`pyret_wasm_rt.wasm`) in TypeScript. No clang at compile time. The
module is disassembled to WAT with `wabt.js` for display. **Run** executes it in
the page.

- **Show → this program's functions** keeps only functions from the program
  being edited, using the labels the codegen now returns (`funcLabels`).
- **all generated functions** adds the compiled stdlib modules.
- **whole module** is the full WAT, runtime included (about 3 MB, shown without
  highlighting).
- **Download .wasm** saves the module; `lang/bin/pyret-wasm emit-wasm` writes
  the same kind of file.

## Provenance

Built 2026-12-14 on `liquid-pyret.exe.xyz`, worktree `~/work/demo-wasm`, branch
`static-wasm-demo` (`9d8a29f89`) = `static-wasm` (`3473470b4`) plus one demo
commit:

- `parseRuntimeWasm` reads the runtime bytes from
  `globalThis.__STATIC_PYRET_WASM_RT_BYTES__` when set (it only read from disk
  before).
- Generated functions get labels (`<module>.<def>`, `.$main`, `.lam`), written
  to a standard `name` section and returned on the artifact.

`wabt.js` is `wabt@1.0.39` from npm (`index.js`, Apache-2.0, see
`wabt-LICENSE`). `pyret_wasm_rt.wasm` is `lang/build/wasm-rt/` from the
`static-wasm` worktree.

Both branches were pushed to `jpolitz/pyret-lang` on 2026-12-14; see
[`../../2026-12-static-wasm.md`](../../2026-12-static-wasm.md).

## Verified

Headless Chromium on the VM (`../../2026-12-static-backends/page-test.js`):
all six examples compile and Run prints the same output as the native C11
binary for the same program; JSPI was available; a type error is shown as a
message; no console errors. With the demo commit, `wasm-backend-test.js` still
reports `WASM_BACKEND_OK: 3way_programs=243`.

## Caveats

- `artifact.wasmBytes` is a view into a larger buffer, and `wabt` reads the
  whole underlying buffer (it failed with `unable to read u32 leb128` past the
  end). The page passes an exact copy.
- Run uses JSPI (`WebAssembly.Suspending`) when the browser has it and the
  synchronous runner otherwise. Only Chromium was tried.
- The WASM report notes browser main threads have a much smaller WASM stack
  than the CLI's 64 MB setting, so deep non-tail recursion may fail here. Not
  tried.
