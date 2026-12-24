import js from '@eslint/js'
import globals from 'globals'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import reactHooks from 'eslint-plugin-react-hooks'
import prettier from 'eslint-config-prettier'
import tseslint from 'typescript-eslint'

const tauri = {
    group: ['@tauri-apps/*'],
    message: 'Only apps/desktop (shared/tauri-transport) may import @tauri-apps/*.',
}
const appCode = {
    group: ['@saya/desktop', '@saya/desktop/*', '**/apps/**'],
    message: 'Packages never import app code. Dependencies point down.',
}
const uiFromClient = {
    group: ['@saya/ui', '@saya/ui/*'],
    message: '@saya/acp-client must not depend on @saya/ui.',
}
const nodeOnly = {
    group: ['node:*', 'fs', 'path', 'child_process', 'os', 'stream', 'buffer'],
    message: 'The acp-client core is runtime-neutral. Node APIs live in src/node only.',
}

export default tseslint.config(
    {
        ignores: [
            '**/dist/**',
            '**/node_modules/**',
            '**/coverage/**',
            'apps/desktop/src-tauri/**',
            'contracts/transcripts/**',
        ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        files: ['**/*.{ts,tsx}'],
        rules: {
            '@typescript-eslint/no-explicit-any': 'error',
            '@typescript-eslint/ban-ts-comment': [
                'error',
                { 'ts-expect-error': 'allow-with-description', 'ts-ignore': true },
            ],
            '@typescript-eslint/no-unused-vars': [
                'error',
                { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
            ],
            'no-console': ['error', { allow: ['warn', 'error'] }],
            'no-debugger': 'error',
            'prefer-const': 'error',
            'no-var': 'error',
            eqeqeq: ['error', 'always'],
        },
    },
    {
        files: ['**/*.{js,mjs}'],
        languageOptions: { globals: globals.node },
    },
    {
        files: ['packages/**/*.{ts,tsx}'],
        rules: { 'no-restricted-imports': ['error', { patterns: [tauri, appCode] }] },
    },
    {
        files: ['packages/ui/**/*.{ts,tsx}'],
        languageOptions: { globals: globals.browser },
        plugins: { 'react-hooks': reactHooks, 'jsx-a11y': jsxA11y },
        rules: {
            ...reactHooks.configs.recommended.rules,
            ...jsxA11y.flatConfigs.recommended.rules,
            'no-restricted-syntax': [
                'error',
                {
                    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
                    message:
                        'Untrusted text is rendered as text or sanitised markdown, never as HTML.',
                },
            ],
        },
    },
    {
        files: ['packages/acp-client/src/**/*.ts'],
        ignores: ['packages/acp-client/src/node/**', 'packages/acp-client/src/**/*.test.ts'],
        languageOptions: { globals: {} },
        rules: {
            'no-restricted-imports': [
                'error',
                { patterns: [tauri, appCode, uiFromClient, nodeOnly] },
            ],
            'no-restricted-globals': [
                'error',
                { name: 'process', message: 'No Node-only globals in the core.' },
                { name: 'Buffer', message: 'No Node-only globals in the core.' },
                { name: 'document', message: 'No DOM access in the core.' },
                { name: 'window', message: 'No DOM access in the core.' },
                { name: 'localStorage', message: 'No DOM access in the core.' },
            ],
        },
    },
    prettier
)
