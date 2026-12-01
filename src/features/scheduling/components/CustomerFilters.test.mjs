import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { messages } from "../i18n/messages.ts";

const require = createRequire(import.meta.url);
const url = new URL("./CustomerFilters.tsx", import.meta.url);
const loaded = new Module(url.pathname);
loaded.filename = url.pathname;
const fields = {
  "@/features/scheduling/components/CustomerTagBadge": {
    getCustomerTagColorClasses: (tag) => `color-${tag}`,
    CustomerTagInfo: () => createElement("button", { "aria-label": "Tag information" })
  },
  "@/components/ui/Button": { Button: ({ children }) => createElement("button", null, children) },
  "@/components/ui/SelectField": { SelectField: () => null },
  "@/components/ui/TextField": { TextField: () => null }
};
loaded.require = (name) => fields[name] ?? require(name);
loaded._compile(ts.transpileModule(readFileSync(url, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, url.pathname);

for (const locale of ["es", "en"]) {
  test(`customer filters keep explanations hidden behind the information control in ${locale}`, () => {
    const copy = messages[locale];
    const html = renderToStaticMarkup(createElement(loaded.exports.CustomerFilters, { messages: copy, tag: "frequent", sort: "mostBookings" }));
    assert.match(html, /aria-label="Tag information"/);
    assert.doesNotMatch(html, /<details|<li>/);
    for (const text of Object.values(copy.customers.tagDescriptions)) assert.ok(!html.includes(text));
  });

  test(`only the customer tag filter uses the shared tag colors on its rows in ${locale}`, () => {
    const copy = messages[locale];
    const changes = [];
    const filters = loaded.exports.CustomerFilters({ messages: copy, tag: "all", sort: "mostBookings", onTagChange: (value) => changes.push(value) });
    const [sortField, tagGroup] = filters.props.children;
    const [, tagField] = tagGroup.props.children;
    assert.equal(tagField.props.listboxClassName, "space-y-1");
    assert.equal(sortField.props.listboxClassName, undefined);
    assert.equal(tagField.props.useSelectedOptionColors, true);
    assert.equal(sortField.props.useSelectedOptionColors, undefined);
    const [allOption, ...tagOptions] = tagField.props.options;
    assert.deepEqual(allOption, { value: "all", label: copy.customers.allTags });
    assert.deepEqual(tagOptions.map((option) => option.value), ["active", "atRisk", "frequent", "new", "vip"]);
    for (const { value, label, colorClassName } of tagOptions) {
      assert.equal(label, copy.customers.tags[value]);
      assert.equal(colorClassName, `color-${value}`);
    }
    assert.ok(sortField.props.options.every((option) => option.colorClassName === undefined));
    tagField.props.onChange({ target: { value: "atRisk" } });
    assert.deepEqual(changes, ["atRisk"]);
  });
}
