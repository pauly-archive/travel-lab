/// <reference types="vitest/config" />
import { defineConfig, runnerImport, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) };

/**
 * GitHub Pages 는 SPA 경로를 모르므로 index.html 을 404.html 로 복사해 어떤 경로로 들어와도 앱이 열리게 한다.
 * 404.html 로 열린 화면은 응답 코드가 404 라서 src/staticPages.ts 가 고른 주소마다 같은 내용의 html 을 만들어 200 으로 받게 한다.
 * GitHub Pages 는 /trips 요청에 trips.html 을 준다. 아래에 다른 주소가 있는 주소는 폴더와 겹쳐도 열리게 그 폴더의 index.html 도 만든다
 */
function spaPages(): Plugin {
  return {
    name: 'spa-pages',
    apply: 'build',
    async closeBundle() {
      const index = resolve('dist/index.html');
      if (!existsSync(index)) return;
      copyFileSync(index, resolve('dist/404.html'));
      const { module } = await runnerImport<{ staticPages: () => string[] }>(resolve(root, 'src/staticPages.ts'), { configFile: false, root, resolve: { alias }, logLevel: 'error' });
      const pages = module.staticPages();
      const files = new Set(pages.map((p) => `${p}.html`));
      for (const p of pages) if (pages.some((q) => q.startsWith(`${p}/`))) files.add(`${p}/index.html`);
      for (const f of files) {
        const out = resolve('dist', f);
        if (existsSync(out)) throw new Error(`dist/${f} 가 이미 있어 덮어쓰지 않습니다`);
        mkdirSync(dirname(out), { recursive: true });
        copyFileSync(index, out);
      }
      console.log(`주소별 html ${files.size}개를 만들었습니다`);
    },
  };
}

// GitHub Pages 프로젝트 사이트 경로 https://pauly-archive.github.io/travel-lab/
export default defineConfig({
  base: '/travel-lab/',
  plugins: [react(), tailwindcss(), spaPages()],
  resolve: { alias },
  test: { environment: 'jsdom', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'] },
});
