# Static Pyret → C11, compiled in the browser

Live: **https://jpolitz.github.io/pyret-demos/static-c11/**

Needs to be served (it `fetch`es `checker.wasm`):

```sh
python3 -m http.server 8092
# then http://127.0.0.1:8092/
```

Every edit is compiled in the page: the Static Pyret front end
(`compileStaticDAG`, Lean checker loaded) and then the C11 backend
(`compileDAGToC`). The right pane is the C that `pyret-native emit-c` would
write. Nothing runs: building it needs `clang` and the native runtime
(`pyret_native_rt.c` with GMP, GLib, Cairo, Pango), which aren't in the page.

- **Show → this program's functions** keeps only functions whose module is the
  program being edited. Each generated function starts with a
  `/* @pyret <module> :: <label> */` comment; nested lambdas are `<label>.lam`.
- **Show → whole C file** is the full output, including the compiled stdlib
  modules the program reaches (tree-shaken). The runtime itself is not part of
  it.
- **Download .c** saves the whole file.

## Provenance

Built 2026-12-14 on `liquid-pyret.exe.xyz`, worktree `~/work/demo-c11`, branch
`static-native-c11-demo` (`1b4200f41`) = `static-native-c11` (`4295f5588`) plus
one demo commit that adds the `@pyret` label comments. `static-pyret-browser.js`
and `checker.*` come from `lang/build/static-browser/`. `index.html`,
`compiled-view.js`, `style.css` and `examples.js` were written for this demo; the
same `compiled-view.js` and `examples.js` drive `../static-wasm/`.

Both branches were pushed to `jpolitz/pyret-lang` on 2026-12-14; see
[`../../2026-12-static-native-c11.md`](../../2026-12-static-native-c11.md).

## Verified

Headless Chromium on the VM (`../../2026-12-static-backends/page-test.js`):
all six examples compile, "this program" view starts at the program's own
first function, a type error is shown as a message, no console errors. With
the label commit, `native-c11-test.js` still reports
`NATIVE_C11_OK: 3way_programs=243`.
