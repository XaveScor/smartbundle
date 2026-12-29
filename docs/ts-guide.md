# SmartBundle TypeScript Integration Guide

<!-- Table of Contents -->

- [Requirements & Setup](#requirements--setup)
- [Compatibility Matrix](#compatibility-matrix)
- [TypeScript Configuration: verbatimModuleSyntax](#typescript-configuration-verbatimmodulesyntax)
- [Path Aliases](#path-aliases)
- [Example Package.json Configuration for TypeScript Projects](#example-packagejson-configuration-for-typescript-projects)
  - [Bin Field Example](#bin-field-example)
  - [Exports Field Example](#exports-field-example)

SmartBundle uses TypeScript 7.1 to build library declarations. The resulting packages can still be consumed by TypeScript 5, 6, and 7.

For detailed information on how SmartBundle extends package.json semantics, refer to our [package.json guide](./package-json.md).

## Requirements & Setup

Install TypeScript locally in the project you are building:

```bash
npm install --save-dev "typescript@~7.1.2"
```

When upgrading an existing build, remove the `@typescript/typescript6` bridge. For old build configurations using `moduleResolution: "node"` or `"node10"`, use `"bundler"` with `"module": "ESNext"` or use `"NodeNext"` for both options. See Microsoft's [TypeScript 7 breaking changes](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#updates-since-5-x-and-new-behaviors-from-6-0) for other removed options.

## Compatibility Matrix

| Built with | Consumed with | bundler | node10 | node16 ESM | node16 CommonJS |
| ---------- | ------------- | :-----: | :----: | :--------: | :-------------: |
| TS 7.1.2   | TS 5.0.4      |    ✔    |   ✔    |     ✔      |        ✔        |
| TS 7.1.2   | TS 5.9.3      |    ✔    |   ✔    |     ✔      |        ✔        |
| TS 7.1.2   | TS 6.0.3      |    ✔    |   ✔    |     ✔      |        ✔        |
| TS 7.1.2   | TS 7.0.2      |    ✔    |   -    |     ✔      |        ✔        |
| TS 7.1.2   | TS 7.1.2      |    ✔    |   -    |     ✔      |        ✔        |

Each consumer type-checks the same built package in an isolated project with `skipLibCheck: false`. TypeScript 5 and 6 consumers can still use `node10`.

## TypeScript Configuration: verbatimModuleSyntax

SmartBundle requires that the TypeScript compilation option **"verbatimModuleSyntax": true** be enabled. This setting ensures that the module syntax (ESM import/export statements) is preserved verbatim in the output. Preserving the original module structure is essential because SmartBundle relies on these exact syntaxes to correctly generate package exports and process bin entries for your project.

### Rationale

Enabling `"verbatimModuleSyntax": true` ensures that the original ES module import/export syntax is maintained throughout the build process. This is essential because SmartBundle analyzes the source code to correctly generate package exports and executable scripts, avoiding any side effects caused by module system transformations.

> [!TIP]  
> If you haven't already, update your tsconfig.json to include `"verbatimModuleSyntax": true` to preserve ESM import/export syntax for proper export generation.

To enable this option, update your tsconfig.json:

```json
{
  "compilerOptions": {
    "verbatimModuleSyntax": true
    // ...other options
  }
}
```

## Path Aliases

SmartBundle resolves `compilerOptions.paths` during bundling and rewrites aliases to local emitted files in both ESM and CommonJS declarations. Consumers can import the package without copying your `tsconfig.json`.

```json
{
  "compilerOptions": {
    "paths": {
      "@internal/*": ["./src/internal/*.ts"]
    }
  }
}
```

For private aliases shared by JavaScript and TypeScript, you can use [`package.json#imports`](./package-json.md#internal-imports) with `moduleResolution: "NodeNext"` or `"Bundler"`.

## Example Package.json Configuration for TypeScript Projects

Note: The configurations shown below are analogous to those used in JavaScript projects. The only differences are that entry files are in TypeScript (e.g. `bin.ts` or `index.ts`).

### Bin Field Example

If your package defines command-line scripts:

```json
{
  "bin": {
    "my-command": "./src/bin.ts"
  }
}
```

For more details on how to configure the bin field, see the [Bin Field](./package-json.md#bin-field) section in our package.json guide.

### Exports Field Example

The exports field defines your package's entry points:

```json
{
  "exports": "./src/index.ts"
}
```

For more details on how the exports field is processed, refer to the [Exports](./package-json.md#exports) section in our package.json guide.

These configurations work similarly to JavaScript setups, allowing SmartBundle to process and bundle your TypeScript sources correctly.

### Mixing TS and JS Entry Points

It is possible to mix both TypeScript and JavaScript entrypoints within your package.json. This allows you to maintain TS-based entry points (which include type definitions) alongside legacy or selectively provided JavaScript entry points. Note that JavaScript entrypoints do not have associated type definitions, so consumers will not benefit from TypeScript type checking when importing them.

#### Example Combining Both Entry Types

```json
{
  "exports": {
    ".": "./dist/index.ts",
    "./legacy": "./src/legacy-entry.js"
  },
  "bin": {
    "my-command": "./src/bin.ts",
    "old-command": "./scripts/old-command.js"
  }
}
```

This configuration demonstrates:

- Main entry point (`"."`) uses TypeScript:
  - SmartBundle compiles the TypeScript file
  - Type definitions are automatically generated
- Legacy entry (`./legacy`) uses JavaScript only:
  - No type definitions are generated for this entry
  - Consumers won't get TypeScript support when importing this path
- Bin commands support both formats:
  - TypeScript-based command (`my-command`)
  - JavaScript-based command (`old-command`)
