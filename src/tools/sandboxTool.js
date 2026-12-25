import { registerTool } from './ToolRegistry.js';
import { executeSandboxed } from './sandbox.js';

export function registerSandboxTool(registry) {
  registerTool(registry, 'execute', {
    description: 'Execute JavaScript in an isolated child process. Network access is blocked unless allowNetwork is true.',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'JavaScript source code to execute.' },
        timeoutMs: { type: 'integer', description: 'Timeout in milliseconds (default 10000).' },
        memoryMb: { type: 'integer', description: 'Optional V8 heap limit in megabytes.' },
        allowNetwork: { type: 'boolean', description: 'Explicitly allow network access for this execution.' },
      },
      required: ['code'],
    },
  }, async ({ code, timeoutMs, memoryMb, allowNetwork }) => executeSandboxed(code, { timeoutMs, memoryMb, allowNetwork }));
}
