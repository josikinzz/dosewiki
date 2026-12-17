const WINDOW_OBJECTS = new Set(['window', 'globalThis', 'self']);

function staticPropertyName(node) {
  if (!node.computed && node.property?.type === 'Identifier') return node.property.name;
  if (node.computed && node.property?.type === 'Literal' && typeof node.property.value === 'string') {
    return node.property.value;
  }
  return null;
}

function staticString(node) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked;
  return null;
}

function isGlobalReference(context, node) {
  const sourceCode = context.sourceCode ?? context.getSourceCode();
  let scope = sourceCode.getScope ? sourceCode.getScope(node) : context.getScope();
  while (scope) {
    const variable = scope.set.get(node.name);
    if (variable) return variable.defs.length === 0;
    scope = scope.upper;
  }
  return true;
}

const useSharedGuardAndConfirm = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Use the shared unsaved-work guard and ConfirmDialog in editors',
      category: 'Best Practices',
    },
    messages: {
      beforeUnload:
        'Do not add a tool-local beforeunload handler. Report the work with useUnsavedWork (inside /dev) or useDirtyGuard (in-page editors); the shared guard owns unload.',
      nativeConfirm:
        'Do not use the native confirm(). Ask with useConfirm() or <ConfirmDialog> from @/features/dev/components.',
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee;
        if (callee.type === 'MemberExpression') {
          const method = staticPropertyName(callee);
          if (method === 'addEventListener' && staticString(node.arguments[0]) === 'beforeunload') {
            context.report({ node, messageId: 'beforeUnload' });
            return;
          }
          if (
            method === 'confirm' &&
            callee.object.type === 'Identifier' &&
            WINDOW_OBJECTS.has(callee.object.name) &&
            isGlobalReference(context, callee.object)
          ) {
            context.report({ node, messageId: 'nativeConfirm' });
          }
          return;
        }
        if (callee.type === 'Identifier' && callee.name === 'confirm' && isGlobalReference(context, callee)) {
          context.report({ node, messageId: 'nativeConfirm' });
        }
      },

      AssignmentExpression(node) {
        if (node.left.type === 'MemberExpression' && staticPropertyName(node.left) === 'onbeforeunload') {
          context.report({ node, messageId: 'beforeUnload' });
        }
      },
    };
  },
};

module.exports = {
  meta: {
    name: 'eslint-plugin-editor-guardrails',
    version: '1.0.0',
  },
  rules: {
    'use-shared-guard-and-confirm': useSharedGuardAndConfirm,
  },
};
