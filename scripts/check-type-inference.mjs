import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import ts from 'typescript'

// check-package.sh runs this against the installed declarations in its clean consumer.
const file = resolve('completion-probe.ts')
const source = `
import {integer, oneof, prop, scenario} from 'fluent-check'

const check = scenario()
  .forall('request', oneof([null, {cost: 1}]).filter(value => value !== null))
  .givenValue('format', (n: number) => n.toFixed())
  .and('label', ({request, format}) => format(request.cost))
  .exists('capacity', integer())
  .collect(values => {
    values./*classification*/;
    return values.capacity
  })
  .then(values => {
    values./*context*/;
    values.request./*filtered*/;
    return true
  })

const evidence = check.check().evidence
if (evidence.kind === 'proven-fail') {
  evidence.bindings./*prefix*/;
}

const positional = prop(integer(), oneof(['job']), (n, s) => n >= s.length).check().evidence
if (positional.kind === 'counterexample') {
  positional.bindings./*positional*/;
}

prop(2, 'a', integer(), (limit, label, n) => {
  limit./*numberLiteral*/;
  label./*stringLiteral*/;
  return n > limit + label.length
})
`

const options = {
  strict: true,
  target: ts.ScriptTarget.ES2024,
  module: ts.ModuleKind.NodeNext,
  types: []
}
const readFile = path => path === file ? source : ts.sys.readFile(path)
const service = ts.createLanguageService({
  getScriptFileNames: () => [file],
  getScriptVersion: () => '0',
  getScriptSnapshot: path => {
    const content = readFile(path)
    return content === undefined ? undefined : ts.ScriptSnapshot.fromString(content)
  },
  getCurrentDirectory: ts.sys.getCurrentDirectory,
  getCompilationSettings: () => options,
  getDefaultLibFileName: ts.getDefaultLibFilePath,
  fileExists: path => path === file || ts.sys.fileExists(path),
  readFile,
  directoryExists: ts.sys.directoryExists,
  getDirectories: ts.sys.getDirectories
})

for (const [marker, expected] of [
  ['context', ['capacity', 'format', 'label', 'request']],
  ['filtered', ['cost']],
  ['classification', ['capacity', 'request']],
  ['prefix', ['capacity', 'request']],
  ['positional', ['arg0', 'arg1']]
]) {
  const position = source.indexOf(`/*${marker}*/`)
  assert.notEqual(position, -1)
  const accepts = service.getCompletionsAtPosition(file, position, {})?.entries.map(entry => entry.name).sort()
  assert.deepEqual(accepts, expected, `Completions for ${marker}`)
}

for (const [marker, name, type, method] of [
  ['numberLiteral', 'limit', '2', 'toFixed'],
  ['stringLiteral', 'label', '"a"', 'toUpperCase']
]) {
  const position = source.indexOf(`/*${marker}*/`)
  const quickInfo = service.getQuickInfoAtPosition(file, position - name.length - 1)
  assert.equal(ts.displayPartsToString(quickInfo?.displayParts), `(parameter) ${name}: ${type}`)
  assert.ok(service.getCompletionsAtPosition(file, position, {})?.entries.some(entry => entry.name === method))
}
service.dispose()
console.log('Verified editor completions for property context, narrowing, classification, proofs, and fixed inputs')
