export const BROWSER_IMPORT_MESSAGE =
	"Browser code and the plugin SDK sources can't import server, agent or store modules, or react-dom/client. Move the shared part into src/core or go through an API route: these files ship to the browser and the SDK, so a server import leaks Node code or data into them.";

export const EXACT_ASSERTIONS_MESSAGE =
	"Assert the exact value (assert.equal, deepEqual or match) instead of assert.ok(x.includes(...)). A substring check still passes on wrong output, so it guards no behavior.";

export const NO_JSON_CAST_MESSAGE =
	"Don't cast await res.json() or JSON.parse(...) to a type. Read it as unknown and parse it with a reader or schema: the data comes from outside, and a cast hides malformed input.";

const ASSERT_MODULES = new Set(["assert", "node:assert", "assert/strict", "node:assert/strict"]);
const MEMBERSHIP_METHODS = new Set(["includes", "some", "startsWith", "endsWith"]);
const INDEX_METHODS = new Set(["indexOf", "lastIndexOf"]);
const EQUALITY_METHODS = new Set(["equal", "strictEqual", "deepEqual", "deepStrictEqual"]);
const MODULE_KEYS = new Set(["default", "strict"]);
const GLOBAL_OBJECTS = new Set(["globalThis", "window", "self", "global"]);
const INDEX_FOUND = new Map([["!==", -1], ["!=", -1], [">", -1], [">=", 0]]);
const FLIPPED = new Map([["!==", "!=="], ["!=", "!="], ["<", ">"], ["<=", ">="]]);
const ASSERT_MODULE = Symbol("assert module");
const MAX_BINDING_DEPTH = 8;

function propertyName(member) {
	if (member.type !== "MemberExpression") return null;
	if (!member.computed && member.property.type === "Identifier") return member.property.name;
	if (member.computed && member.property.type === "Literal" && typeof member.property.value === "string") return member.property.value;
	return null;
}

function unwrapChain(node) {
	let current = node;
	while (current.type === "ChainExpression" || current.type === "TSNonNullExpression") current = current.expression;
	return current;
}

function stringValue(node) {
	if (node?.type === "Literal" && typeof node.value === "string") return node.value;
	if (node?.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked;
	return null;
}

function numberValue(node) {
	if (node.type === "Literal" && typeof node.value === "number") return node.value;
	if (node.type === "UnaryExpression" && node.operator === "-" && node.argument.type === "Literal" && typeof node.argument.value === "number") return -node.argument.value;
	return null;
}

function isBoolean(node, value) {
	return node.type === "Literal" && node.value === value;
}

function isConstantElement(node) {
	if (node === null) return false;
	if (node.type === "TemplateLiteral") return node.expressions.length === 0;
	if (node.type !== "Literal") return numberValue(node) !== null;
	return node.value === null ? node.raw === "null" : ["string", "number", "boolean"].includes(typeof node.value);
}

function isMethodCall(node, methods) {
	const call = unwrapChain(node);
	if (call.type !== "CallExpression") return false;
	const callee = unwrapChain(call.callee);
	if (!methods.has(propertyName(callee) ?? "")) return false;
	const receiver = unwrapChain(callee.object);
	return receiver.type !== "ArrayExpression" || !receiver.elements.every(isConstantElement);
}

function isMembershipCall(node) {
	return isMethodCall(node, MEMBERSHIP_METHODS);
}

function isFoundIndex(node) {
	if (isMethodCall(node.left, INDEX_METHODS)) return INDEX_FOUND.get(node.operator) === numberValue(node.right);
	if (isMethodCall(node.right, INDEX_METHODS)) return INDEX_FOUND.get(FLIPPED.get(node.operator) ?? "") === numberValue(node.left);
	return false;
}

function comparesMembershipTo(node, value) {
	return (isMembershipCall(node.left) && isBoolean(node.right, value)) || (isMembershipCall(node.right) && isBoolean(node.left, value));
}

function isPositiveMembership(node) {
	const current = unwrapChain(node);
	if (current.type === "LogicalExpression") return current.operator !== "??" && (isPositiveMembership(current.left) || isPositiveMembership(current.right));
	if (current.type !== "BinaryExpression") return isMembershipCall(current);
	if (current.operator === "===" || current.operator === "==") return comparesMembershipTo(current, true);
	if (current.operator === "!==" || current.operator === "!=") return comparesMembershipTo(current, false) || isFoundIndex(current);
	return isFoundIndex(current);
}

function isAssertSource(node) {
	const value = stringValue(node);
	return value !== null && ASSERT_MODULES.has(value);
}

function isRequireOf(node, isSource) {
	return node?.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === "require" && isSource(node.arguments[0]);
}

function importedName(specifier) {
	return specifier.imported.type === "Identifier" ? specifier.imported.name : String(specifier.imported.value);
}

function propertyKey(property) {
	if (property.computed) return null;
	return property.key.type === "Identifier" ? property.key.name : String(property.key.value);
}

function bindingName(pattern) {
	if (pattern.type === "Identifier") return pattern.name;
	if (pattern.type === "AssignmentPattern" && pattern.left.type === "Identifier") return pattern.left.name;
	return null;
}

function memberOf(target, key) {
	return target === ASSERT_MODULE ? (MODULE_KEYS.has(key) ? ASSERT_MODULE : key) : null;
}

function findVariable(scope, name) {
	for (let current = scope; current; current = current.upper) {
		const variable = current.set.get(name);
		if (variable) return variable;
	}
	return null;
}

function resolveBinding(sourceCode, identifier, depth) {
	const variable = findVariable(sourceCode.getScope(identifier), identifier.name);
	const definition = variable?.defs.length === 1 ? variable.defs[0] : null;
	if (!definition) return null;
	if (definition.type === "ImportBinding") {
		if (!isAssertSource(definition.parent?.source)) return null;
		return definition.node.type === "ImportSpecifier" ? memberOf(ASSERT_MODULE, importedName(definition.node)) : ASSERT_MODULE;
	}
	if (definition.type !== "Variable" || !definition.node.init) return null;
	const init = resolveAssert(sourceCode, definition.node.init, depth + 1);
	const id = definition.node.id;
	if (init === null || id.type === "Identifier") return init;
	if (id.type !== "ObjectPattern") return null;
	const property = id.properties.find(entry => entry.type === "Property" && bindingName(entry.value) === identifier.name);
	const key = property ? propertyKey(property) : null;
	return key === null ? null : memberOf(init, key);
}

function resolveAssert(sourceCode, node, depth = 0) {
	if (depth > MAX_BINDING_DEPTH) return null;
	const current = unwrapChain(node);
	if (current.type === "Identifier") return resolveBinding(sourceCode, current, depth);
	if (isRequireOf(current, isAssertSource)) return ASSERT_MODULE;
	const key = propertyName(current);
	if (key === null) return null;
	return memberOf(resolveAssert(sourceCode, current.object, depth), key);
}

/** @type {import("eslint").Rule.RuleModule} */
const exactAssertions = {
	meta: {
		type: "problem",
		docs: { description: "Disallow assert.ok on a membership check such as x.includes(...)" },
		schema: [],
		messages: { exact: EXACT_ASSERTIONS_MESSAGE },
	},
	create(context) {
		return {
			CallExpression(node) {
				const target = resolveAssert(context.sourceCode, node.callee);
				if (target === null) return;
				const [first, second] = node.arguments;
				if (!first || first.type === "SpreadElement") return;
				if (target === ASSERT_MODULE || target === "ok") {
					if (isPositiveMembership(first)) context.report({ node, messageId: "exact" });
					return;
				}
				if (!EQUALITY_METHODS.has(target) || !second || second.type === "SpreadElement") return;
				if ((isMembershipCall(first) && isBoolean(second, true)) || (isBoolean(first, true) && isMembershipCall(second))) context.report({ node, messageId: "exact" });
			},
		};
	},
};

function isJsonParse(node) {
	const callee = unwrapChain(node);
	if (propertyName(callee) !== "parse") return false;
	const object = unwrapChain(callee.object);
	if (object.type === "Identifier") return object.name === "JSON";
	return propertyName(object) === "JSON" && object.object.type === "Identifier" && GLOBAL_OBJECTS.has(object.object.name);
}

function returnsJsonRead(callback) {
	if (callback.type !== "ArrowFunctionExpression" && callback.type !== "FunctionExpression") return false;
	if (callback.body.type !== "BlockStatement") return isJsonRead(unwrapJsonSource(callback.body));
	return callback.body.body.some(statement => statement.type === "ReturnStatement" && statement.argument !== null && isJsonRead(unwrapJsonSource(statement.argument)));
}

function unwrapJsonSource(node) {
	let current = node;
	for (;;) {
		if (current.type === "AwaitExpression") current = current.argument;
		else if (current.type === "ChainExpression" || current.type === "TSNonNullExpression") current = current.expression;
		else if ((current.type === "TSAsExpression" || current.type === "TSTypeAssertion") && current.typeAnnotation.type === "TSUnknownKeyword") current = current.expression;
		else if (current.type === "CallExpression" && propertyName(unwrapChain(current.callee)) === "catch") current = unwrapChain(current.callee).object;
		else if (current.type === "MemberExpression") current = current.object;
		else return current;
	}
}

function isJsonRead(node) {
	if (node.type !== "CallExpression") return false;
	const callee = unwrapChain(node.callee);
	const name = propertyName(callee);
	if (name === "json") return node.arguments.length === 0;
	if (name === "then") {
		const [callback] = node.arguments;
		return callback !== undefined && (isJsonParse(callback) || returnsJsonRead(callback));
	}
	return isJsonParse(callee);
}

/** @type {import("eslint").Rule.RuleModule} */
const noJsonCast = {
	meta: {
		type: "problem",
		docs: { description: "Disallow casting res.json() or JSON.parse(...) to a type" },
		schema: [],
		messages: { cast: NO_JSON_CAST_MESSAGE },
	},
	create(context) {
		const check = node => {
			if (node.typeAnnotation.type === "TSUnknownKeyword") return;
			if (isJsonRead(unwrapJsonSource(node.expression))) context.report({ node, messageId: "cast" });
		};
		return {
			TSAsExpression: check,
			TSTypeAssertion: check,
			VariableDeclarator(node) {
				const annotation = node.id.typeAnnotation?.typeAnnotation;
				if (!annotation || annotation.type === "TSUnknownKeyword" || !node.init) return;
				if (isJsonRead(unwrapJsonSource(node.init))) context.report({ node, messageId: "cast" });
			},
		};
	},
};

const isReactDomClient = node => stringValue(node) === "react-dom/client";

/** @type {import("eslint").Rule.RuleModule} */
const noReactDomClient = {
	meta: {
		type: "problem",
		docs: { description: "Disallow react-dom/client in browser code and the plugin SDK sources" },
		schema: [],
		messages: { browser: BROWSER_IMPORT_MESSAGE },
	},
	create(context) {
		const check = (node, source) => {
			if (isReactDomClient(source)) context.report({ node, messageId: "browser" });
		};
		return {
			ImportDeclaration: node => check(node, node.source),
			ExportNamedDeclaration: node => check(node, node.source),
			ExportAllDeclaration: node => check(node, node.source),
			ImportExpression: node => check(node, node.source),
			CallExpression(node) {
				if (isRequireOf(node, isReactDomClient)) context.report({ node, messageId: "browser" });
			},
		};
	},
};

export default {
	meta: { name: "studenify" },
	rules: { "exact-assertions": exactAssertions, "no-json-cast": noJsonCast, "no-react-dom-client": noReactDomClient },
};
