export default function replacePlugin(api) {
  return {
    visitor: {
      StringLiteral(path) {
        if (path.node.value === "BABEL_SENTINEL") {
          path.node.value = "transformed by Babel";
        } else if (path.node.value === "BABEL_VERSION") {
          path.node.value = api.version;
        }
      },
    },
  };
}
