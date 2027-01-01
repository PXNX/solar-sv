import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import Icons from 'unplugin-icons/vite';
import { withPwa } from '@vite-pwa/sveltekit';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import vercel from '@sveltejs/adapter-vercel';
import bun from '@sveltejs/adapter-bun';
import { ORTHOPHOTO_HOSTS } from './src/lib/map/imagery.ts';

const DAY = 24 * 60 * 60;
/** Global imagery plus every state orthophoto service (host names only contain dots to escape). */
const IMAGERY_TILES = new RegExp(
	`^https://(${['server.arcgisonline.com', ...ORTHOPHOTO_HOSTS]
		.map((host) => host.replaceAll('.', '\\.'))
		.join('|')})/`
);

export default defineConfig({
	plugins: [
		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			emitTsDeclarations: true,
			// An explicit choice in Settings wins, otherwise follow the browser language.
			strategy: ['custom-choice', 'preferredLanguage', 'baseLocale']
		}),
		// withPwa runs the SvelteKit plugin itself, so sveltekit() is not added separately.
		// The first argument is the SvelteKit config (formerly svelte.config.js).
		withPwa(
			{
				preprocess: [vitePreprocess()],
				compilerOptions: { runes: true },
				// Vercel sets VERCEL=1 during its builds; everywhere else (Docker, local) we build a standalone Bun server.
				adapter: process.env.VERCEL
					? vercel({ runtime: 'bun1.x' })
					: bun({ buildOptions: { compile: { aot: true } } })
			},
			{
				registerType: 'prompt',
				manifest: {
					id: '/',
					name: 'Solar Planner',
					short_name: 'Solar',
					description: 'Plan rooftop PV layouts on aerial imagery and export customer proposals.',
					start_url: '/',
					scope: '/',
					display: 'standalone',
					orientation: 'any',
					theme_color: '#0e1d2f',
					background_color: '#0e1d2f',
					categories: ['business', 'productivity', 'utilities'],
					icons: [
						{ src: '/pwa-64x64.png', sizes: '64x64', type: 'image/png' },
						{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
						{ src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
						{
							src: '/maskable-icon-512x512.png',
							sizes: '512x512',
							type: 'image/png',
							purpose: 'maskable'
						}
					],
					shortcuts: [{ name: 'Settings', short_name: 'Settings', url: '/settings' }]
				},
				maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
				generateSW: {
					globPatterns: [
						'client/**/*.{js,css,ico,png,svg,webp,woff2,webmanifest}',
						'prerendered/**/*.html'
					],
					runtimeCaching: [
						{
							// Aerial imagery changes rarely; keep what was viewed so sites open offline.
							urlPattern: IMAGERY_TILES,
							handler: 'CacheFirst',
							options: {
								cacheName: 'imagery-tiles',
								expiration: { maxEntries: 3000, maxAgeSeconds: 30 * DAY },
								cacheableResponse: { statuses: [0, 200] }
							}
						},
						{
							// Yields for a roof never change; answer offline from the last response.
							urlPattern: ({ url }) => url.pathname === '/api/yield',
							handler: 'StaleWhileRevalidate',
							options: { cacheName: 'pvgis-yield', expiration: { maxEntries: 500 } }
						},
						{
							urlPattern: /^https:\/\/tile\.openstreetmap\.org\/.*/,
							handler: 'StaleWhileRevalidate',
							options: {
								cacheName: 'street-tiles',
								expiration: { maxEntries: 1500, maxAgeSeconds: 7 * DAY },
								cacheableResponse: { statuses: [0, 200] }
							}
						}
					]
				}
			}
		),
		tailwindcss(),
		Icons({
			compiler: 'svelte',
			autoInstall: true
		})
	],

	server: {
		allowedHosts: true,
		port: 3021,
		watch: {
			ignored: (path) =>
				/[\\/](node_modules|\.git|build|dist|\.vercel)[\\/]/.test(path) ||
				(path.includes('.svelte-kit') && !path.includes('paraglide'))
		}
	},

	build: {
		// Native browsers only (PWA used on current Chrome/Safari/Firefox): no downleveling.
		target: 'esnext'
	}
});
