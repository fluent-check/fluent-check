import * as fc from '../src/index'
import {it} from 'mocha'
import {expect} from 'chai'
import {assertSatisfiableWithExample} from './test-utils.js'

describe('FluentResult assertion methods', () => {
  describe('check outcomes', () => {
    const smallSearch = () => fc.scenario()
      .config(fc.strategy().withSampleSize(5).withRandomGenerator(() => () => 0, 42))

    it('reports a missed existential witness as exhaustion', () => {
      const result = fc.scenario()
        .config(fc.strategy().withSampleSize(1).withRandomGenerator(() => () => 0, 42))
        .exists('x', fc.integer(0, 1))
        .then(({x}) => x === 1)
        .check()

      expect(result).to.include({outcome: 'exhausted', reason: 'no-witness', satisfiable: false})
      expect(result.completion).to.equal('exhausted')
      expect(result.example).to.deep.equal({})
      expect(() => result.assertComplete()).to.throw(/without finding a witness/)
      expect(() => result.assertNotSatisfiable()).to.throw(/without finding a witness/)
      expect(() => result.assertCounterExample({})).to.throw(/without finding a witness/)
      expect(() => result.assertSatisfiable('Example search')).to.throw(/Example search:.*witness.*seed: 42/)
      expect(() => fc.expect(result)).to.throw(fc.FluentReporter, /without finding a witness/)
    })

    it('keeps an unfinished inner existential search inconclusive', () => {
      const result = smallSearch()
        .forall('x', fc.constant(0))
        .exists('y', fc.integer(0, 1))
        .then(({x, y}) => x + y === 1)
        .check()

      expect(result.statistics.testsRun).to.equal(4)
      expect(result.outcome).to.equal('exhausted')
      expect(result.example).to.deep.equal({})
    })

    it('distinguishes sampled passes, witnesses and actual counterexamples', () => {
      const universal = smallSearch().forall('x', fc.constant(0))
      const pass = universal.then(() => true).check()
      pass.assertComplete()
      expect(pass.outcome).to.equal('sampled-pass')
      expect(smallSearch().exists('x', fc.constant(1)).check().outcome).to.equal('witness')
      const fail = universal.then(() => false).check()
      expect(fail.outcome).to.equal('counterexample')
      expect(fail.reason).to.equal('counterexample')
      fail.assertCounterExample({x: 0})
    })

    it('records a universal run with only discarded cases as incomplete', () => {
      const result = smallSearch().forall('x', fc.constant(0)).then(() => {
        fc.pre(false)
        return true
      }).check()

      expect(result).to.include({outcome: 'exhausted', reason: 'no-valid-tests', satisfiable: true})
      expect(result.skipped).to.equal(5)
      expect(() => result.assertComplete()).to.throw(/without evaluating a valid test case/)
    })

    it('distinguishes early budget exhaustion from a completed universal run', () => {
      const result = fc.scenario()
        .config(fc.strategy().withSampleSize(10).withMaxIterations(2))
        .forall('x', fc.constant(0))
        .check()

      expect(result).to.include({outcome: 'exhausted', reason: 'budget-exhausted', satisfiable: true})
      expect(result.statistics.testsRun).to.equal(2)
      fc.expect(result)
      expect(() => result.assertComplete()).to.throw(/budget exhausted/)
    })

    it('preserves completion when reporting coverage', () => {
      const result = smallSearch().exists('x', fc.constant(0))
        .cover(10, () => true, 'attempted')
        .then(() => false)
        .checkCoverage()
      expect(result).to.include({outcome: 'exhausted', reason: 'no-witness'})
      expect(result.statistics.coverageResults).to.have.length(1)
    })

    it('returns a prototype-named binding as an own property', () => {
      const result = smallSearch().forall('__proto__', fc.constant(42))
        .then(values => values.__proto__ !== 42)
        .check()
      expect(result.outcome).to.equal('counterexample')
      expect(Object.hasOwn(result.example, '__proto__')).to.equal(true)
      expect(result.example.__proto__).to.equal(42)
      expect(Object.getPrototypeOf(result.example)).to.equal(Object.prototype)
    })
  })

  describe('assertSatisfiable', () => {
    it('should not throw when result is satisfiable', () => {
      fc.scenario()
        .forall('x', fc.integer(-10, 10))
        .then(({x}) => x + 0 === x)
        .check()
        .assertSatisfiable()
    })

    it('should throw when result is not satisfiable', () => {
      expect(() => {
        fc.scenario()
          .forall('x', fc.integer(1, 10))
          .then(({x}) => x < 0) // Always false for positive integers
          .check()
          .assertSatisfiable()
      }).to.throw(Error, /Expected property to be satisfiable/)
    })

    it('should include counterexample in error message', () => {
      expect(() => {
        fc.scenario()
          .forall('x', fc.integer(1, 10))
          .then(({x}) => x < 0)
          .check()
          .assertSatisfiable()
      }).to.throw(Error, /"x":/)
    })

    it('should include seed in error message', () => {
      expect(() => {
        fc.scenario()
          .forall('x', fc.integer(1, 10))
          .then(({x}) => x < 0)
          .check()
          .assertSatisfiable()
      }).to.throw(Error, /seed:/)
    })

    it('should include custom message when provided', () => {
      expect(() => {
        fc.scenario()
          .forall('x', fc.integer(1, 10))
          .then(({x}) => x < 0)
          .check()
          .assertSatisfiable('Addition identity check')
      }).to.throw(Error, /Addition identity check:/)
    })
  })

  describe('assertNotSatisfiable', () => {
    it('should not throw when result is not satisfiable', () => {
      fc.scenario()
        .forall('x', fc.integer(-10, 10))
        .then(({x}) => x !== x) // Always false
        .check()
        .assertNotSatisfiable()
    })

    it('should throw when result is satisfiable', () => {
      expect(() => {
        fc.scenario()
          .forall('x', fc.integer(-10, 10))
          .then(({x}) => x === x) // Always true
          .check()
          .assertNotSatisfiable()
      }).to.throw(Error, /Expected property to NOT be satisfiable/)
    })

    it('should include example in error message', () => {
      expect(() => {
        fc.scenario()
          .forall('x', fc.integer(0, 10))
          .then(({x}) => x >= 0)
          .check()
          .assertNotSatisfiable()
      }).to.throw(Error, /found example:/)
    })

    it('should include seed in error message', () => {
      expect(() => {
        fc.scenario()
          .forall('x', fc.integer(0, 10))
          .then(({x}) => x >= 0)
          .check()
          .assertNotSatisfiable()
      }).to.throw(Error, /seed:/)
    })

    it('should include custom message when provided', () => {
      expect(() => {
        fc.scenario()
          .forall('x', fc.integer(0, 10))
          .then(({x}) => x >= 0)
          .check()
          .assertNotSatisfiable('Expected no solution')
      }).to.throw(Error, /Expected no solution:/)
    })
  })

  describe('assertExample', () => {
    it('should not throw when example matches expected', () => {
      fc.scenario()
        .exists('a', fc.integer())
        .forall('b', fc.integer(-10, 10))
        .then(({a, b}) => a + b === b)
        .check()
        .assertExample({a: 0})
    })

    it('should throw when example does not match expected', () => {
      expect(() => {
        fc.scenario()
          .exists('a', fc.integer())
          .forall('b', fc.integer(-10, 10))
          .then(({a, b}) => a + b === b)
          .check()
          .assertExample({a: 5})
      }).to.throw(Error, /Example mismatch/)
    })

    it('should indicate which properties differ in error message', () => {
      expect(() => {
        fc.scenario()
          .exists('a', fc.integer())
          .forall('b', fc.integer(-10, 10))
          .then(({a, b}) => a + b === b)
          .check()
          .assertExample({a: 5})
      }).to.throw(Error, /a: expected 5, got 0/)
    })

    it('should support partial matching', () => {
      // Only check 'a', don't care about 'b'
      fc.scenario()
        .exists('a', fc.integer())
        .forall('b', fc.integer(-10, 10))
        .then(({a, b}) => a + b === b)
        .check()
        .assertExample({a: 0}) // Partial match - only checks 'a'
    })

    it('should support matching multiple properties', () => {
      fc.scenario()
        .exists('a', fc.integer(-10, 10))
        .forall('b', fc.integer(-10, 10))
        .then(({a, b}) => a * b === 0)
        .check()
        .assertExample({a: 0})
    })

    it('should include seed in error message', () => {
      expect(() => {
        fc.scenario()
          .exists('a', fc.integer())
          .forall('b', fc.integer(-10, 10))
          .then(({a, b}) => a + b === b)
          .check()
          .assertExample({a: 999})
      }).to.throw(Error, /seed:/)
    })

    it('should include custom message when provided', () => {
      expect(() => {
        fc.scenario()
          .exists('a', fc.integer())
          .forall('b', fc.integer(-10, 10))
          .then(({a, b}) => a + b === b)
          .check()
          .assertExample({a: 999}, 'Neutral element check')
      }).to.throw(Error, /Neutral element check:/)
    })

    it('should match arrays deeply', () => {
      fc.scenario()
        .exists('es', fc.array(fc.integer()))
        .then(({es}) => es.length === 0)
        .check()
        .assertExample({es: []})
    })

    it('should detect array mismatches', () => {
      expect(() => {
        fc.scenario()
          .exists('es', fc.array(fc.integer()))
          .then(({es}) => es.length === 0)
          .check()
          .assertExample({es: [1, 2, 3]})
      }).to.throw(Error, /Example mismatch/)
    })
  })

  describe('fluent API usage', () => {
    it('should support chaining assertSatisfiable with assertExample', () => {
      const result = fc.scenario()
        .exists('a', fc.integer())
        .forall('b', fc.integer(-10, 10))
        .then(({a, b}) => a + b === b)
        .check()

      assertSatisfiableWithExample(result, {a: 0})
    })

    it('should replace verbose Chai pattern', () => {
      // Old pattern (commented for reference):
      // expect(fc.scenario()
      //   .forall('a', fc.integer(-10, 10))
      //   .forall('b', fc.integer(-10, 10))
      //   .then(({a, b}) => a + b === b + a)
      //   .check()
      // ).to.have.property('satisfiable', true)

      // New fluent pattern:
      fc.scenario()
        .forall('a', fc.integer(-10, 10))
        .forall('b', fc.integer(-10, 10))
        .then(({a, b}) => a + b === b + a)
        .check()
        .assertSatisfiable()
    })
  })
})
