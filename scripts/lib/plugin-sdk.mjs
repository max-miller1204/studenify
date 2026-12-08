import * as path from "node:path";
import ts from "typescript";

export const PLUGIN_SDK_ENTRIES = [
	"src/core/plugins.ts",
	"src/core/plugin-agents.ts",
	"src/core/plugin-ui.ts",
	"src/core/plugin-tree.ts",
	"src/core/plugin-questions.ts",
	"src/core/plugin-submissions.ts",
	"src/core/plugin-problems.ts",
	"src/core/plugin-view-context.ts",
];

export const PLUGIN_SDK_COMPILER_OPTIONS = {
	declaration: true, emitDeclarationOnly: true, noEmit: false, incremental: false,
	target: "ES2022", lib: ["ES2023", "DOM", "DOM.Iterable"], module: "ESNext", moduleResolution: "bundler",
	strict: true, noUncheckedIndexedAccess: true, verbatimModuleSyntax: true, skipLibCheck: true, allowImportingTsExtensions: true,
	esModuleInterop: true, resolveJsonModule: true, types: ["node"],
};

export function pluginSdkIndex(entries = PLUGIN_SDK_ENTRIES) {
	return entries.map(entry => `export type * from "./${entry}";\n`).join("");
}

export const declarationKind = node => ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node) || ts.isEnumDeclaration(node);
export const memberName = member => member.name?.getText() ?? (ts.isIndexSignatureDeclaration(member) ? "[index]" : "[call]");
export const memberSignature = node => ts.isMethodSignature(node) || ts.isCallSignatureDeclaration(node) ? node : node.type && ts.isFunctionTypeNode(node.type) ? node.type : undefined;
export const docText = doc => typeof doc.comment === "string" ? doc.comment : doc.comment?.map(part => part.text ?? "").join("") ?? "";

export function comments(node) {
	return (node.jsDoc ?? []).map(docText).filter(Boolean).join("\n\n");
}

export function members(node, prefix = "") {
	const result = [];
	function visit(type, current) {
		if (!type) return;
		if (ts.isParenthesizedTypeNode(type)) return visit(type.type, current);
		if (ts.isUnionTypeNode(type) || ts.isIntersectionTypeNode(type)) return type.types.forEach(child => visit(child, current));
		if (!ts.isInterfaceDeclaration(type) && !ts.isTypeLiteralNode(type)) return;
		for (const member of type.members) {
			const name = memberName(member);
			const key = current ? current + "." + name : name;
			result.push({ key, node: member });
			visit(member.type, key);
		}
	}
	visit(ts.isTypeAliasDeclaration(node) ? node.type : node, prefix);
	return result;
}

export function pluginApiDeclarations(sdk, sources) {
	const index = path.join(sdk, "index.d.ts");
	if (!sources.has(index)) throw Error("API reference requires the portable SDK index.d.ts");
	const options = { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, noLib: true, types: [], noEmit: true };
	const host = ts.createCompilerHost(options);
	host.readFile = filename => sources.get(path.resolve(filename));
	host.fileExists = filename => sources.has(path.resolve(filename));
	host.directoryExists = directory => [...sources.keys()].some(filename => filename.startsWith(path.resolve(directory) + path.sep));
	host.getSourceFile = (filename, languageVersion) => {
		const text = host.readFile(filename);
		return text === undefined ? undefined : ts.createSourceFile(filename, text, languageVersion, true);
	};
	const program = ts.createProgram([index], options, host), checker = program.getTypeChecker();
	for (const file of program.getSourceFiles()) {
		function checkImport(node) {
			const specifier = ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? node.moduleSpecifier : ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined;
			if (specifier && ts.isStringLiteral(specifier) && specifier.text.startsWith(".")) {
				const resolved = ts.resolveModuleName(specifier.text, file.fileName, options, host).resolvedModule;
				if (!resolved || !sources.has(path.resolve(resolved.resolvedFileName))) throw Error(`Refusing API reference import outside or missing SDK: ${specifier.text}`);
			}
			ts.forEachChild(node, checkImport);
		}
		checkImport(file);
	}
	const source = program.getSourceFile(index), symbol = source && checker.getSymbolAtLocation(source);
	if (!symbol) throw Error("Cannot resolve portable SDK exports");
	const resolve = symbol => symbol && (symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol);
	const named = symbol => resolve(symbol)?.declarations?.filter(declarationKind) ?? [];
	const publicNames = new Map();
	for (const exported of checker.getExportsOfModule(symbol)) for (const node of named(exported)) if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
		const names = publicNames.get(node) ?? []; names.push(exported.name); publicNames.set(node, names);
	}
	if (!publicNames.size) throw Error("API reference requires public type declarations");
	const entries = new Map(), queue = [...publicNames.keys()], origins = new Map();
	while (queue.length) {
		const node = queue.shift();
		if (entries.has(node)) continue;
		const filename = path.resolve(node.getSourceFile().fileName);
		if (!sources.has(filename)) continue;
		const module = path.relative(sdk, filename).replaceAll(path.sep, "/").replace(/^src\/core\//, "").replace(/\.d\.ts$/, "").replaceAll("/", "-");
		if (origins.has(module) && origins.get(module) !== filename) throw Error(`Ambiguous API reference module: ${module}`);
		origins.set(module, filename);
		const entry = { node, name: node.name.getText(), module, public: publicNames.has(node), exports: publicNames.get(node) ?? [], members: members(node) };
		entries.set(node, entry);
		function visit(child) {
			if (ts.isIdentifier(child)) for (const declaration of named(checker.getSymbolAtLocation(child))) if (sources.has(path.resolve(declaration.getSourceFile().fileName)) && !entries.has(declaration)) queue.push(declaration);
			ts.forEachChild(child, visit);
		}
		ts.forEachChild(node, visit);
	}
	return { checker, named, entries };
}

export function printedDocs(entry) {
	const printed = [];
	const own = node => { for (const doc of node.jsDoc ?? []) if (docText(doc)) printed.push({ host: node, doc }); };
	const inside = type => {
		const visit = node => { for (const doc of node.jsDoc ?? []) printed.push({ host: node, doc }); ts.forEachChild(node, visit); };
		if (type) visit(type);
	};
	own(entry.node);
	for (const { node } of entry.members) {
		own(node);
		const signature = memberSignature(node);
		if (!signature) continue;
		for (const parameter of signature.parameters) inside(parameter.type);
		inside(signature.type);
	}
	return printed;
}
