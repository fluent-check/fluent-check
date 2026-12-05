import {ArbitraryConstant} from '../arbitraries/ArbitraryConstant.js'
import type {FluentReplayEvidence} from '../FluentResult.js'
import {createScenario, type Scenario} from '../Scenario.js'

/** Restrict the scenario to the saved branch, keeping the original quantifier order. */
export function fixReplayBindings<Rec extends {}, Inputs extends {}>(
  scenario: Scenario<Rec>,
  evidence: FluentReplayEvidence<Inputs>
): Scenario<Rec> {
  const {kind} = evidence
  switch (kind) {
    case 'counterexample':
    case 'proven-pass':
    case 'proven-fail':
      break
    default:
      throw new Error('Replay requires a counterexample or exact decision')
  }
  const values: unknown = evidence.bindings
  if (typeof values !== 'object' || values === null || Array.isArray(values)) {
    throw new Error('Replay bindings must be an object')
  }
  const bindings = values as Readonly<Record<string, unknown>>
  const keys = Object.keys(bindings)
  const {quantifiers} = scenario
  const names = new Set(quantifiers.map(binding => binding.name))
  if (names.size !== quantifiers.length) throw new Error('Replay requires distinct quantified names')

  const prefix = quantifiers.slice(0, keys.length)
  if (kind === 'counterexample' && keys.length !== quantifiers.length) {
    throw new Error('A concrete replay requires all quantified bindings')
  }
  if (prefix.length !== keys.length || !prefix.every(({name}) => Object.hasOwn(bindings, name))) {
    throw new Error('Replay bindings must form a leading prefix of the quantified names')
  }
  if (kind !== 'counterexample') {
    const type = kind === 'proven-pass' ? 'exists' : 'forall'
    if (prefix.some(binding => binding.type !== type)) {
      throw new Error(`Replay of ${kind} evidence requires a leading ${type} prefix`)
    }
  }

  const fixed = new Set(prefix)
  const nodes = scenario.nodes.map(node => {
    if ((node.type === 'forall' || node.type === 'exists') && fixed.has(node)) {
      return {...node, arbitrary: new ArbitraryConstant(bindings[node.name])}
    }
    return node
  })
  return createScenario(nodes)
}
