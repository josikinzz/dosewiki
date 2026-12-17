import assert from 'node:assert/strict';
import test from 'node:test';
import { Linter } from 'eslint';
import guardrails from '../eslint-plugins/vercel-guardrails/index.js';

function lint(code, filename, rule) {
  const linter = new Linter({ cwd: '/repo' });
  return linter.verify(
    code,
    {
      files: ['**/*.{js,ts,tsx}'],
      languageOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
      plugins: {
        'vercel-guardrails': guardrails,
      },
      rules: {
        [`vercel-guardrails/${rule}`]: 'error',
      },
    },
    { filename },
  );
}

test('Next environment access distinguishes public values from private and dynamic values', () => {
  const messages = lint(
    `
      process.env.NEXT_PUBLIC_SITE_FLAVOR;
      process.env["NEXT_PUBLIC_TURNSTILE_SITE_KEY"];
      process.env.NODE_ENV;
      process.env.AUTH_SECRET;
      process.env[envName];
      import.meta.env.NEXT_PUBLIC_SITE_FLAVOR;
    `,
    '/repo/src/config/runtime.ts',
    'enforce-env-prefix',
  );

  assert.deepEqual(messages.map(message => message.messageId), [
    'nextPrivateEnv',
    'nextDynamicEnv',
    'nextImportMetaEnv',
  ]);
});

test('Next server boundaries allow private environment access while client pages do not', () => {
  const serverCases = [
    ['/repo/src/app/api/example/route.ts', 'process.env.AUTH_SECRET;'],
    ['/repo/src/middleware.ts', 'process.env.AUTH_SECRET;'],
    ['/repo/src/app/example/page.tsx', 'process.env.AUTH_SECRET;'],
    ['/repo/src/lib/example.ts', `import 'server-only'; process.env.AUTH_SECRET;`],
    ['/repo/src/lib/example.test.ts', 'process.env.AUTH_SECRET;'],
  ];

  for (const [filename, code] of serverCases) {
    assert.equal(lint(code, filename, 'enforce-env-prefix').length, 0);
  }

  const clientPage = lint(
    `'use client'; process.env.AUTH_SECRET;`,
    '/repo/src/app/example/page.tsx',
    'enforce-env-prefix',
  );
  assert.deepEqual(clientPage.map(message => message.messageId), ['nextPrivateEnv']);
});

test('API route checks flag eval and interpolated SQL strings but not tagged templates or redirects', () => {
  const messages = lint(
    `
      eval(input);
      db.query(\`SELECT * FROM users WHERE id = \${id}\`);
      db.execute(sql\`SELECT * FROM users WHERE id = \${id}\`);
      NextResponse.redirect(new URL(next, request.url));
    `,
    '/repo/src/app/api/example/route.ts',
    'no-unsafe-api-patterns',
  );

  assert.deepEqual(messages.map(message => message.messageId), ['noEval', 'sqlInjection']);
});

test('Secret detection flags provider tokens but not commit hashes or credential-named help text', () => {
  const token = `ghp_${'a1'.repeat(18)}`;
  const messages = lint(
    `
      const commit = '${'0123456789abcdef'.repeat(2)}01234567';
      const passwordHelp = 'Use at least twelve characters.';
      const token = '${token}';
    `,
    '/repo/src/lib/example.ts',
    'no-hardcoded-secrets',
  );

  assert.deepEqual(messages.map(message => message.messageId), ['hardcodedSecret']);
});
