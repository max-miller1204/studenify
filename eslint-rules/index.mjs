export const EXACT_ASSERTIONS_MESSAGE =
	"Assert the exact value (assert.equal, deepEqual or match) instead of assert.ok(x.includes(...)). A substring check still passes on wrong output, so it guards no behavior.";

export const NO_JSON_CAST_MESSAGE =
	"Don't cast await res.json() or JSON.parse(...) to a type. Read it as unknown and parse it with a reader or schema: the data comes from outside, and a cast hides malformed input.";

const ASSERT_MODULES = new Set(["assert", "node:assert", "assert/strict", "node:assert/strict"]);
const MEMBERSHIP_METHODS = new Set(["includes", "some", "has", "startsWith", "endsWith"]);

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

function isMembershipCall(node) {
	const call = unwrapChain(node);
	if (call.type !== "CallExpression") return false;
	return MEMBERSHIP_METHODS.has(propertyName(unwrapChain(call.callee)) ?? "");
}

function isAssertSource(node) {
	return node?.type === "Literal" && typeof node.value === "string" && ASSERT_MODULES.has(node.value);
}

function isAssertRequire(node) {
	return node?.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === "require" && isAssertSource(node.arguments[0]);
}

function importedName(specifier) {
	return specifier.imported.type === "Identifier" ? specifier.imported.name : String(specifier.imported.value);
}

function propertyKey(property) {
	if (property.computed) return null;
	return property.key.type === "Identifier" ? property.key.name : String(property.key.value);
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
		const assertNames = new Set();
		const okNames = new Set();
		const bind = (key, local) => {
			if (key === "ok") okNames.add(local);
			if (key === "strict" || key === "default") assertNames.add(local);
		};
		const isAssertCallee = callee => {
			if (callee.type === "Identifier") return assertNames.has(callee.name) || okNames.has(callee.name);
			if (propertyName(callee) !== "ok") return false;
			const object = callee.object;
			if (object.type === "Identifier") return assertNames.has(object.name);
			return propertyName(object) === "strict" && object.object.type === "Identifier" && assertNames.has(object.object.name);
		};
		return {
			ImportDeclaration(node) {
				if (!isAssertSource(node.source)) return;
				for (const specifier of node.specifiers) {
					if (specifier.type === "ImportSpecifier") bind(importedName(specifier), specifier.local.name);
					else assertNames.add(specifier.local.name);
				}
			},
			VariableDeclarator(node) {
				if (!isAssertRequire(node.init)) return;
				if (node.id.type === "Identifier") assertNames.add(node.id.name);
				if (node.id.type !== "ObjectPattern") return;
				for (const property of node.id.properties) {
					if (property.type === "Property" && property.value.type === "Identifier") bind(propertyKey(property), property.value.name);
				}
			},
			CallExpression(node) {
				if (!isAssertCallee(node.callee)) return;
				const [first] = node.arguments;
				if (first && first.type !== "SpreadElement" && isMembershipCall(first)) context.report({ node, messageId: "exact" });
			},
		};
	},
};

function unwrapJsonSource(node) {
	let current = node;
	for (;;) {
		if (current.type === "AwaitExpression") current = current.argument;
		else if (current.type === "ChainExpression" || current.type === "TSNonNullExpression") current = current.expression;
		else if ((current.type === "TSAsExpression" || current.type === "TSTypeAssertion") && current.typeAnnotation.type === "TSUnknownKeyword") current = current.expression;
		else if (current.type === "CallExpression" && propertyName(unwrapChain(current.callee)) === "catch") current = unwrapChain(current.callee).object;
		else return current;
	}
}

function isJsonRead(node) {
	if (node.type !== "CallExpression") return false;
	const callee = unwrapChain(node.callee);
	if (callee.type !== "MemberExpression") return false;
	const name = propertyName(callee);
	if (name === "json") return node.arguments.length === 0;
	return name === "parse" && callee.object.type === "Identifier" && callee.object.name === "JSON";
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
		return { TSAsExpression: check, TSTypeAssertion: check };
	},
};

export default {
	meta: { name: "studenify" },
	rules: { "exact-assertions": exactAssertions, "no-json-cast": noJsonCast },
};
