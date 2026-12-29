const assert = require("node:assert/strict");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

module.exports = function assertRuntime(library, jsxLibrary) {
  assert.equal(React.version, process.argv[2]);
  assert.equal(require("react-dom/package.json").version, process.argv[2]);
  assert.equal(library.default, library.Greeting);
  // A bundled React copy has a different hook and dispatcher. Check identity
  // and actually render a hook-using component through the consumer's renderer.
  assert.equal(library.useLibraryState, React.useState);
  const element = React.createElement(
    library.Greeting,
    { name: "Ada", mood: "excited", ref: React.createRef() },
    React.createElement("span", null, "child"),
  );
  assert.equal(React.isValidElement(element), true);
  assert.equal(
    renderToStaticMarkup(element),
    '<div data-mood="excited"><strong>Hello Ada!</strong><span>child</span></div>',
  );
  assert.equal(
    renderToStaticMarkup(React.createElement(library.default, { name: "Grace" })),
    '<div data-mood="calm"><strong>Hello Grace.</strong></div>',
  );
  assert.equal(
    renderToStaticMarkup(React.createElement(jsxLibrary.Plain, { label: "plain JSX" })),
    '<aside data-kind="jsx">plain JSX</aside>',
  );
  console.log(`React ${React.version}: rendered TSX and JSX`);
};
