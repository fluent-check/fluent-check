import {cp, readFile, writeFile} from 'node:fs/promises'
import {basename, join} from 'node:path'
import {fileURLToPath} from 'node:url'

const [profilePath, outputDirectory] = process.argv.slice(2)
const packageUrl = import.meta.resolve('speedscope/package.json')
const viewerDirectory = fileURLToPath(new URL('./dist/release/', packageUrl))

await cp(viewerDirectory, outputDirectory, {recursive: true})

const htmlPath = join(outputDirectory, 'index.html')
const html = await readFile(htmlPath, 'utf8')
const profile = await readFile(profilePath)
// Use the same profile loader as the Speedscope CLI without opening a browser.
const loadProfile = `speedscope.loadFileFromBase64(${JSON.stringify(basename(profilePath))}, ${JSON.stringify(profile.toString('base64'))})\n`
const setupProfile = `<script>
    const profilePath = new URL('profile.js', location.href).pathname
    location.hash = 'localProfilePath=' + encodeURIComponent(profilePath)
  </script>`

await writeFile(join(outputDirectory, 'profile.js'), loadProfile)
await writeFile(htmlPath, html.replace('</head>', `${setupProfile}\n  </head>`))
