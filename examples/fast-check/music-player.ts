import * as fc from '../../src/index.js'
import type {CheckableScenario} from './checkable-scenario.js'

export const trackNames = ['a', 'b', 'c', 'd'] as const
type Track = typeof trackNames[number]
export const initialPlaylists = [['a'], ['b'], ['a', 'b'], ['b', 'a']] as const
export const maxCommands = 12
export const maxPosition = 7

export type Action =
  | {kind: 'play' | 'pause' | 'next'}
  | {kind: 'insert'; name: Track; position: number}

type Model = {tracks: Track[]; current: Track; playing: boolean}

class Player {
  readonly #tracks: Track[]
  #index = 0
  playing = false

  constructor(tracks: readonly Track[], private readonly forgetIndexOnInsert: boolean) {
    this.#tracks = [...tracks]
  }

  get current(): Track | undefined {
    return this.#tracks[this.#index]
  }

  apply(action: Action, insertPosition: number) {
    switch (action.kind) {
      case 'play':
        this.playing = true
        break
      case 'pause':
        this.playing = false
        break
      case 'next':
        this.#index = (this.#index + 1) % this.#tracks.length
        break
      case 'insert':
        this.#tracks.splice(insertPosition, 0, action.name)
        if (!this.forgetIndexOnInsert && insertPosition <= this.#index) this.#index++
        break
    }
  }
}

export function playerSession(initial: readonly Track[], mutated: boolean) {
  const current = initial[0]
  if (current === undefined) throw new Error('The player needs at least one track')
  const model: Model = {tracks: [...initial], current, playing: false}
  return {model, real: new Player(initial, mutated)}
}

export function canPlayAction(model: Model, action: Action): boolean {
  return action.kind !== 'insert' || !model.tracks.includes(action.name)
}

/** The model remembers the current track by identity. The subject uses a numeric index. */
export function playAction(model: Model, real: Player, action: Action): boolean {
  let position = 0
  switch (action.kind) {
    case 'play':
      model.playing = true
      break
    case 'pause':
      model.playing = false
      break
    case 'next': {
      const next = model.tracks[(model.tracks.indexOf(model.current) + 1) % model.tracks.length]
      if (next === undefined) throw new Error('The model lost the current track')
      model.current = next
      break
    }
    case 'insert':
      position = action.position % (model.tracks.length + 1)
      model.tracks.splice(position, 0, action.name)
      break
  }
  real.apply(action, position)
  return real.current === model.current && real.playing === model.playing
}

export function checkPlayerTrace({model, real}: ReturnType<typeof playerSession>, actions: readonly Action[]) {
  const executed: Action[] = []
  for (const action of actions) {
    if (!canPlayAction(model, action)) continue
    executed.push(action)
    if (!playAction(model, real, action)) return {passed: false, executed}
  }
  return {passed: true, executed}
}

const command = fc.record({
  kind: fc.oneof(['play', 'pause', 'next', 'insert']),
  name: fc.oneof(trackNames),
  position: fc.integer(0, maxPosition)
}).map<Action>(action => action.kind === 'insert'
  ? {kind: action.kind, name: action.name, position: action.position}
  : {kind: action.kind})

type PlayerInputs = {initial: typeof initialPlaylists[number]; actions: readonly Action[]}
type PlayerContext = PlayerInputs & {session: ReturnType<typeof playerSession>}

export function musicPlayerProperty(
  mutated = false,
  strategy = fc.strategies.default,
  traces: fc.Arbitrary<readonly Action[]> = fc.array(command, 0, maxCommands)
): CheckableScenario<PlayerContext, PlayerInputs> {
  return fc.scenario()
    .config(strategy)
    .forall('initial', fc.oneof(initialPlaylists))
    .forall('actions', traces)
    .given('session', ({initial}) => playerSession(initial, mutated))
    .then(({session, actions}) => checkPlayerTrace(session, actions).passed)
}
