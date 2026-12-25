// Has ReCalc (github.com/tervay/recalc, MIT) changed anything Steamhub's calculator relies on?
//
//   npx tsx scripts/recalc-check.ts                 compare with ReCalc today
//   npx tsx scripts/recalc-check.ts --write         also copy changed motor numbers into calcDefaults.ts
//   npx tsx scripts/recalc-check.ts --mark          also record this ReCalc commit as looked at
//   ... --from <commit>   look at formula changes since this commit, not the recorded one
//   ... --at <commit>     pretend ReCalc is at this commit (for testing on its history)
//   ... --repo <folder>   use a full clone you already have
//
// Motor numbers can be copied over by a script. Formulas can't: calc.ts is our own code and differs
// from ReCalc on purpose in places (PLAN.md, "Calculator checked against ReCalc"), so formula
// changes are only listed, for someone to read and decide.
//
// Exit code: 0 nothing changed, 2 something changed, 1 the check itself broke.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { computeRobot, type Motor } from '../src/lib/calc'
import { DEFAULT_ROBOT, MOTORS } from '../src/lib/calcDefaults'

const REPO = 'https://github.com/tervay/recalc'
const DEFAULTS = new URL('../src/lib/calcDefaults.ts', import.meta.url)
const REVIEWED = new URL('./recalc-reviewed.json', import.meta.url)
const MOTOR_FILE = 'app/lib/models/Motor.ts'

/** Our motor name -> ReCalc's. */
const NAMES: Record<string, string> = {
  'Kraken X60 (non-FOC)': 'Kraken X60',
  'Kraken X60 FOC': 'Kraken X60 (FOC)',
  'Kraken X44': 'Kraken X44',
  'Kraken X44 FOC': 'Kraken X44 (FOC)',
}

/** Our field -> ReCalc's, and the unit it must be in. */
const FIELDS = {
  freeRpm: ['freeSpeed', 'rpm'],
  stallTorque: ['stallTorque', 'N*m'],
  stallCurrent: ['stallCurrent', 'A'],
  freeCurrent: ['freeCurrent', 'A'],
} as const
type Field = keyof typeof FIELDS
const FIELD_NAMES = Object.keys(FIELDS) as Field[]

/** The code behind the arm, elevator, flywheel and motor numbers. Belts, chains and gears aren't here: Steamhub has its own. */
const FORMULA_FILES = [
  MOTOR_FILE,
  'app/lib/rules.ts',
  'app/lib/math/arm.worker.ts',
  'app/lib/math/linear.ts',
  'app/lib/math/linear.worker.ts',
  'app/lib/math/flywheelModel.ts',
  'app/lib/math/flywheel.worker.ts',
  'app/lib/math/motors.ts',
  'app/lib/math/motors.worker.ts',
  ...['dc_motor', 'dc_motor_sim', 'motor_curve_sim', 'arm_sim', 'elevator_sim', 'flywheel_sim', 'sim_util', 'battery_sim'].map(
    (f) => `wpilib/patches/wpilibc/wasm/${f}.h`,
  ),
]

const arg = (name: string) => {
  const i = process.argv.indexOf(name)
  if (i < 0) return undefined
  const v = process.argv[i + 1]
  if (!v || v.startsWith('--')) throw new Error(`${name} needs a value`)
  return v
}
const has = (name: string) => process.argv.includes(name)

/** Every motor in ReCalc's list, by name. Throws rather than guess when the file no longer looks as expected. */
function readMotors(source: string): Map<string, Record<Field, number>> {
  const start = source.indexOf('ALL_MOTORS')
  const blocks = source.slice(source.indexOf('ALL_MOTORS: MotorSpecs[]', start)).split(/\n {2}\{\n/).slice(1)
  if (start < 0 || !blocks.length) throw new Error(`Can't find the motor list in ${MOTOR_FILE}: ReCalc moved or rewrote it.`)
  const measure = (block: string, key: string, unit: string, motor: string) => {
    const m = block.match(new RegExp(`\\b${key}: new Measurement\\(\\s*([\\d.]+),\\s*'([^']+)'`))
    if (!m || m[2] !== unit || !(Number(m[1]) > 0)) throw new Error(`Can't read ${key} (${unit}) of ${motor} in ReCalc: ${m?.[0] ?? 'missing'}`)
    return Number(m[1])
  }
  return new Map(
    blocks.map((block) => {
      const name = block.match(/\bname: '([^']+)'/)?.[1]
      if (!name) throw new Error(`A motor without a readable name in ${MOTOR_FILE}`)
      const volts = measure(block, 'voltage', 'V', name)
      if (volts !== 12) throw new Error(`${name} is specified at ${volts} V in ReCalc; the calculator takes 12 V figures.`)
      return [name, Object.fromEntries(FIELD_NAMES.map((f) => [f, measure(block, FIELDS[f][0], FIELDS[f][1], name)])) as Record<Field, number>]
    }),
  )
}

/** What new motor numbers do to the starting robot. */
function effect(motors: Motor[]) {
  const line = (r: ReturnType<typeof computeRobot>, id: string) => {
    const m = r.mechs.get(id)!
    return `${m.op ? `${m.op.ratio.toFixed(1)}:1` : 'no ratio'}, ${m.batteryAll?.toFixed(1) ?? '-'} A, ${m.status}`
  }
  const was = computeRobot(DEFAULT_ROBOT)
  const now = computeRobot({ ...DEFAULT_ROBOT, motors })
  console.log('\nOn the starting robot (ratio, battery current, status):')
  for (const x of DEFAULT_ROBOT.mechanisms) console.log(`  ${x.name}: ${line(was, x.id)} -> ${line(now, x.id)}`)
  console.log(`  Biggest set: ${was.biggestSet.toFixed(1)} A -> ${now.biggestSet.toFixed(1)} A`)
}

function run(repo: string): boolean {
  const git = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 1e8 }).trim()
  const at = git('rev-parse', '--verify', `${arg('--at') ?? 'origin/HEAD'}^{commit}`)
  const reviewed = JSON.parse(readFileSync(REVIEWED, 'utf8')) as { commit: string; date: string }
  const from = git('rev-parse', '--verify', `${arg('--from') ?? reviewed.commit}^{commit}`)
  console.log(`ReCalc at ${at.slice(0, 8)} (${git('show', '-s', '--format=%cs', at)}), formulas last looked at ${from.slice(0, 8)}.`)

  // Motors: always the full comparison, whatever was looked at before.
  const theirs = readMotors(git('show', `${at}:${MOTOR_FILE}`))
  let source = readFileSync(DEFAULTS, 'utf8')
  const motors = MOTORS.map((m) => {
    const t = theirs.get(NAMES[m.name])
    if (!t) throw new Error(`ReCalc has no "${NAMES[m.name] ?? m.name}" any more (ours: ${m.name}).`)
    return { ...m, ...t }
  })
  let motorChanges = 0
  MOTORS.forEach((m, i) => {
    for (const f of FIELD_NAMES) {
      if (m[f] === motors[i][f]) continue
      motorChanges++
      console.log(`MOTOR ${m.name} ${f}: ${m[f]} -> ${motors[i][f]} (${((motors[i][f] / m[f] - 1) * 100).toFixed(1)}%)`)
      const row = source.split('\n').find((l) => l.includes(`name: '${m.name}', freeRpm:`))
      if (!row?.includes(`${f}: ${m[f]},`)) throw new Error(`Can't find ${f} of ${m.name} in calcDefaults.ts`)
      source = source.replace(row, row.replace(`${f}: ${m[f]},`, `${f}: ${motors[i][f]},`))
    }
  })
  if (motorChanges) effect(motors)
  else console.log(`Motors: all ${MOTORS.length} match.`)

  // The team is Kraken only, so only a new Kraken is news.
  const known = new Set(Object.values(NAMES))
  const fresh = [...theirs.keys()].filter((n) => /kraken/i.test(n) && !known.has(n))
  for (const n of fresh) console.log(`NEW KRAKEN ${n}: ${JSON.stringify(theirs.get(n))}`)

  // Formulas: what changed in the files we follow since someone last looked.
  const gone = FORMULA_FILES.filter((f) => !git('ls-tree', '--name-only', at, '--', f))
  for (const f of gone) console.log(`GONE ${f}: moved or deleted in ReCalc, update FORMULA_FILES`)
  const files = git('diff', '--stat', from, at, '--', ...FORMULA_FILES)
  if (files) {
    console.log(`\nFORMULA FILES changed. Read the diff and decide if calc.ts should follow:\n${files}`)
    console.log(git('log', '--no-merges', '--format=  %h %cs %s', `${from}..${at}`, '--', ...FORMULA_FILES))
    console.log(`  ${REPO}/compare/${from.slice(0, 12)}...${at.slice(0, 12)}`)
  } else console.log('Formulas: no changes in the files we follow.')

  if (has('--write') && motorChanges) {
    writeFileSync(DEFAULTS, source)
    console.log('\nWrote the new motor numbers to src/lib/calcDefaults.ts. Now run scripts/verify-calc.ts.')
  }
  if (has('--mark')) writeFileSync(REVIEWED, `${JSON.stringify({ commit: at, date: git('show', '-s', '--format=%cs', at) }, null, 2)}\n`)
  return motorChanges > 0 || fresh.length > 0 || gone.length > 0 || !!files
}

let temp: string | undefined
try {
  let repo = arg('--repo')
  if (repo && !existsSync(repo)) throw new Error(`No folder at ${repo}`)
  if (!repo) {
    temp = mkdtempSync(join(tmpdir(), 'recalc-'))
    repo = temp
    // History without file contents, no checkout: git fetches only the few files it reads.
    execFileSync('git', ['clone', '--quiet', '--filter=blob:none', '--no-checkout', REPO, repo], { stdio: 'inherit' })
  }
  process.exitCode = run(repo) ? 2 : 0
} catch (e) {
  console.error(`CHECK BROKE: ${e instanceof Error ? e.message : e}`)
  process.exitCode = 1
} finally {
  if (temp) rmSync(temp, { recursive: true, force: true })
}
