/// <reference types="vitest/config" />
import { defineConfig, runnerImport, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) };

/**
 * GitHub Pages 는 SPA 경로를 모르므로 index.html 을 404.html 로 복사해 어떤 경로로 들어와도 앱이 열리게 한다.
 * 404.html 로 열린 화면은 응답 코드가 404 라서 src/staticPages.ts 가 고른 주소마다 같은 내용의 html 을 만들어 200 으로 받게 한다.
 * GitHub Pages 는 /trips 요청에 trips.html 을 준다. 아래에 다른 주소가 있는 주소는 폴더와 겹쳐도 열리게 그 폴더의 index.html 도 만든다
 * 마지막으로 200 이어야 하는 주소 목록을 dist/routes.json 에 적는다(주간 링크 점검용). 목록의 주소마다 dist 에 파일이 있는지 확인한다
 */
function spaPages(): Plugin {
  return {
    name: 'spa-pages',
    apply: 'build',
    async closeBundle() {
      const index = resolve('dist/index.html');
      if (!existsSync(index)) return;
      copyFileSync(index, resolve('dist/404.html'));
      const { module } = await runnerImport<{ staticPages: () => string[]; routeList: () => string[]; routeFile: (r: string) => string; APP_NAME: string }>(resolve(root, 'src/staticPages.ts'), { configFile: false, root, resolve: { alias }, logLevel: 'error' });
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
      // 주간 링크 점검(pauly-api)이 읽는 주소 목록. 바뀌는 값(생성 시각 등)은 넣지 않습니다
      const routes = module.routeList();
      const missing = routes.filter((r) => !existsSync(resolve('dist', module.routeFile(r))));
      if (missing.length) throw new Error(`routes.json 의 주소에 맞는 파일이 dist 에 없습니다: ${missing.join(', ')}`);
      writeFileSync(resolve('dist/routes.json'), JSON.stringify({ app: module.APP_NAME, routes }, null, 2) + '\n');
      console.log(`routes.json 에 주소 ${routes.length}개를 적었습니다`);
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
