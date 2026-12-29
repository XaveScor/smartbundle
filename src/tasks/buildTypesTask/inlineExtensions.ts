import { posix } from "node:path";
import type { Node, SourceFile } from "typescript/ast";
import type { TypeScript } from "./loadTypescript.js";

export type FileExists = (path: string) => boolean;
export type DeclarationExtension = ".d.ts" | ".d.mts";

type Specifier = {
  text: string;
  start: number;
  end: number;
};

export function collectModuleSpecifiers(
  file: SourceFile,
  { ast, syntax }: Pick<TypeScript, "ast" | "syntax">,
) {
  const specifiers: Specifier[] = [];

  function visit(node: Node) {
    let specifier;
    if (syntax.isImportDeclaration(node) || syntax.isExportDeclaration(node)) {
      specifier = node.moduleSpecifier;
    } else if (syntax.isImportTypeNode(node) && syntax.isLiteralTypeNode(node.argument)) {
      specifier = node.argument.literal;
    } else if (
      syntax.isCallExpression(node) &&
      node.expression.kind === ast.SyntaxKind.ImportKeyword
    ) {
      specifier = node.arguments[0];
    }

    if (specifier && syntax.isStringLiteral(specifier)) {
      specifiers.push({
        text: specifier.text,
        start: specifier.getStart(file),
        end: specifier.end,
      });
    }
    node.forEachChild(visit);
  }

  visit(file);
  return specifiers;
}

function updateSpecifier(text: string, extension: DeclarationExtension, fileExists: FileExists) {
  if (!text.startsWith(".")) return text;

  const jsExtension = extension === ".d.mts" ? ".mjs" : ".js";
  const stem = text.replace(/\.[cm]?js$/, "");
  if (fileExists(`${stem}${extension}`)) return `${stem}${jsExtension}`;

  const index = posix.join(stem, "index");
  const relativeIndex = index.startsWith("../") ? index : `./${index}`;
  if (fileExists(`${relativeIndex}${extension}`)) return `${relativeIndex}${jsExtension}`;

  return text;
}

export function inlineExtensions(
  content: string,
  specifiers: readonly Specifier[],
  extension: DeclarationExtension,
  fileExists: FileExists,
  aliases?: ReadonlyMap<string, string>,
) {
  const imports: string[] = [];
  const parts: string[] = [];
  let offset = 0;

  for (const { text, start, end } of specifiers) {
    const target = aliases?.get(text) ?? text;
    const updated = updateSpecifier(target, extension, fileExists);
    imports.push(updated);
    if (updated === text) continue;
    parts.push(content.slice(offset, start), JSON.stringify(updated));
    offset = end;
  }

  parts.push(content.slice(offset));
  return { content: parts.join(""), imports };
}
