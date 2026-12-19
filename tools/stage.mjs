import { copyFile, mkdir } from 'node:fs/promises'

// Ship only browser assets, including licenses. No local tooling or test data.
const files = [
  'index.html', 'style.css', 'script.js', 'weather.js', 'scene.js',
  'assets/skycast.svg', 'assets/icons.svg', 'assets/dm-sans.woff2',
  'assets/lucide-LICENSE.txt', 'assets/dm-sans-LICENSE.txt'
]
await mkdir('dist/assets', { recursive: true })
await Promise.all(files.map(path => copyFile(path, 'dist/' + path)))
