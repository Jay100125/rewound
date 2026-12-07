import { defineConfig } from 'vite'

// Bundles the CLI (and the shared parser) into one dependency-free file for `npx rewound-cli`.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist-cli',
    emptyOutDir: true,
    target: 'node18',
    ssr: 'cli/rewound.ts',
    rollupOptions: { output: { entryFileNames: 'rewound.mjs', banner: '#!/usr/bin/env node' } },
  },
  ssr: { noExternal: true },
})
