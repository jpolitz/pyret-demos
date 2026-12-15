// Example programs shown in the C11 and WASM demo pages. Shared by both pages
// (and by the Node check that every example compiles under both backends).
var PYRET_DEMO_EXAMPLES = [
  {
    name: "Factorial",
    src: `use context starter2024

fun fact(n :: Number) -> Number:
  if n <= 1: 1 else: n * fact(n - 1) end
end

print(fact(20))

check:
  fact(5) is 120
end
`,
  },
  {
    name: "Lists and lambdas",
    src: `use context starter2024

nums = range(1, 11)
squares = map(lam(x): x * x end, nums)
evens = filter(lam(x): num-modulo(x, 2) == 0 end, squares)
total = fold(lam(acc, x): acc + x end, 0, evens)

print(squares)
print(evens)
print(total)
`,
  },
  {
    name: "Data and cases",
    src: `use context starter2024

data Shape:
  | disc(r :: Number)
  | box(w :: Number, h :: Number)
end

fun area(s :: Shape) -> Number:
  cases (Shape) s:
    | disc(r) => 3 * r * r
    | box(w, h) => w * h
  end
end

shapes = [list: disc(2), box(3, 4), disc(1)]
print(map(area, shapes))

check:
  area(box(2, 5)) is 10
end
`,
  },
  {
    name: "Tail-recursive loop",
    src: `use context starter2024

fun sum-to(n :: Number, acc :: Number) -> Number:
  if n == 0: acc else: sum-to(n - 1, acc + n) end
end

print(sum-to(1000000, 0))
`,
  },
  {
    name: "Exact and rough numbers",
    src: `use context starter2024

print(1/3 + 1/6)
print(num-sqrt(2))
print(2 * 10000000000000000000000)
print(~0.1 + ~0.2)
`,
  },
  {
    name: "Strings",
    src: `use context starter2024

fun shout(s :: String) -> String:
  string-to-upper(s) + "!"
end

words = [list: "pyret", "compiles", "to", "here"]
print(map(shout, words))
print(string-length(words.join-str(" ")))
`,
  },
];
if (typeof module !== "undefined") { module.exports = PYRET_DEMO_EXAMPLES; }
