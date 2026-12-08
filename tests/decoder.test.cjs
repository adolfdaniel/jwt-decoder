const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const html = readFileSync(path.join(__dirname, "../index.html"), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = (payload = {}, header = { alg: "HS256" }, signature = "c2ln") =>
  `${encode(header)}.${encode(payload)}.${signature}`;

function setup() {
  const elements = new Map();
  function element() {
    return {
      value: "",
      textContent: "",
      hidden: false,
      dataset: {},
      children: [],
      events: {},
      addEventListener(name, callback) { this.events[name] = callback; },
      append(...children) { this.children.push(...children); },
      replaceChildren() { this.children = []; },
      focus() { this.focused = true; }
    };
  }
  const window = element();
  const context = vm.createContext({
    atob, btoa, TextDecoder, window,
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
      },
      createElement: element
    }
  });
  vm.runInContext(script, context);
  return {
    elements, window,
    decode(input) {
      context.input = input;
      return JSON.parse(JSON.stringify(vm.runInContext("decodeToken(input)", context)));
    },
    enter(input) {
      elements.get("token").value = input;
      elements.get("token").events.input();
    }
  };
}

test("decodes Unicode claims and a case-insensitive Bearer prefix", () => {
  const payload = { name: "\u00e9\u96ea\ud83d\udd10", aud: ["one", "two"] };
  const result = setup().decode(` \n bEaReR ${token(payload)} \n`);
  assert.deepEqual(result, { header: { alg: "HS256" }, payload });
});

test("accepts unsigned tokens and warns that authenticity is not protected", () => {
  const app = setup();
  app.enter(token({ sub: "example" }, { alg: "none" }, ""));
  assert.equal(app.elements.get("status").dataset.state, "decoded");
  assert.match(app.elements.get("status").textContent, /unsigned.*No signature/);
});

test("rejects malformed or unsupported token structures", () => {
  const app = setup();
  const cases = [
    ["abc", /three segments/],
    ["a.b.c.d.e", /encrypted token/],
    [`!.${encode({})}.c2ln`, /Header.*Base64URL/],
    [`a.${encode({})}.c2ln`, /Header.*Base64URL/],
    [`${encode({ alg: "HS256" })}.!.c2ln`, /Payload.*Base64URL/],
    [`${encode({ alg: "HS256" })}.eA.c2ln`, /Payload.*UTF-8 JSON/],
    [`${encode({ alg: "HS256" })}._w.c2ln`, /Payload.*UTF-8 JSON/],
    [token(null), /Payload.*JSON object/],
    [token([]), /Payload.*JSON object/],
    [token({}, []), /Header.*JSON object/],
    [token({}, {}), /alg string/],
    [token({}, { alg: 42 }), /alg string/],
    [token({}, { alg: " " }), /alg string/],
    [token({}, { alg: "HS256", b64: false }), /Unencoded JWS/],
    [token({}, { alg: "HS256" }, ""), /no signature/],
    [token({}, { alg: "none" }), /empty signature/],
    [token({}, { alg: "HS256" }, "!"), /Signature.*Base64URL/],
    [token({}, { alg: "HS256" }, "a"), /Signature.*Base64URL/],
    ["a".repeat(100001), /too large/]
  ];
  for (const [input, message] of cases) {
    assert.throws(() => app.decode(input), message);
  }
});

test("renders untrusted claim strings literally and interprets NumericDates", () => {
  const app = setup();
  const payload = {
    exp: 0,
    nbf: 8640000000000,
    iat: "not-a-number",
    iss: "<img src=https://example.invalid onerror=alert(1)>",
    sub: "__proto__",
    aud: ["one", "two"]
  };
  app.enter(token(payload));
  assert.equal(app.elements.get("payload-output").textContent, JSON.stringify(payload, null, 2));
  const claims = app.elements.get("claims").children.map(child => child.textContent).join("\n");
  assert.match(claims, /1970-01-01T00:00:00.000Z \/ Expired/);
  assert.match(claims, /Not yet active/);
  assert.match(claims, /Invalid NumericDate/);
  assert.ok(claims.includes(payload.iss));
  assert.equal(app.elements.get("claims-panel").hidden, false);
  assert.match(app.elements.get("status").textContent, /Signature NOT verified/);
});

test("handles NumericDates outside the supported date range", () => {
  const app = setup();
  app.enter(token({ exp: 1e100 }));
  assert.equal(app.elements.get("status").dataset.state, "decoded");
  assert.match(app.elements.get("claims").children[1].textContent, /Invalid NumericDate/);
});

test("clears stale results on errors and hides absent claim details", () => {
  const app = setup();
  app.enter(token({ exp: 0 }));
  app.enter("invalid");
  assert.equal(app.elements.get("status").dataset.state, "error");
  assert.equal(app.elements.get("payload-output").textContent, "Waiting for a token...");
  assert.equal(app.elements.get("claims").children.length, 0);
  assert.equal(app.elements.get("claims-panel").hidden, true);
  app.enter(token({ custom: true }));
  assert.equal(app.elements.get("status").dataset.state, "decoded");
  assert.equal(app.elements.get("claims-panel").hidden, true);
});

test("example, clear, and page lifecycle handlers keep input and output consistent", () => {
  const app = setup();
  app.elements.get("sample").events.click();
  assert.match(app.elements.get("payload-output").textContent, /Local example/);
  app.elements.get("clear").events.click();
  assert.equal(app.elements.get("token").value, "");
  assert.equal(app.elements.get("token").focused, true);
  for (const event of ["pagehide", "pageshow"]) {
    app.enter(token({ sub: "sensitive-example" }));
    app.window.events[event]();
    assert.equal(app.elements.get("token").value, "");
    assert.equal(app.elements.get("payload-output").textContent, "Waiting for a token...");
    assert.equal(app.elements.get("claims").children.length, 0);
  }
});
