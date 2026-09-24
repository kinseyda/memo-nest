import pluginVue from "eslint-plugin-vue";

export default [
	{
		ignores: [
			"android/**",
			"ios/**",
			"dist/**",
			"node_modules/**",
			"public/**",
		],
	},
	...pluginVue.configs["flat/base"],
	{
		name: "memo-nest/typescript-parser-for-sfc-scripts",
		files: ["**/*.vue"],
		languageOptions: {
			parserOptions: {
				parser: "@typescript-eslint/parser",
			},
		},
	},
	{
		name: "memo-nest/pascalcase-component-tags",
		files: ["**/*.vue"],
		rules: {
			"vue/component-name-in-template-casing": ["error", "PascalCase"],
		},
	},
];
