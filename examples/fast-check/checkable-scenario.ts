import type {CheckOptions, FluentReplayEvidence, FluentResult, ReplayOptions} from '../../src/index.js'

export interface CheckableScenario<Context extends object, Inputs extends object = Context> {
  check(options?: CheckOptions): FluentResult<Context, Inputs>
  replay(evidence: FluentReplayEvidence<Inputs>, options?: ReplayOptions): FluentResult<Context, Inputs>
}
