/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
// Many tests play whole matches. On a slow machine the default of 5 seconds is too short for them.
export default defineConfig({ base: './', build: { target: 'es2022' }, test: { testTimeout: 60000 } });
