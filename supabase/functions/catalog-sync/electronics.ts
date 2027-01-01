// What the catalog's Electronics section keeps (Yoni, 2 Jan 2027: "keep only what the zip file code
// has in its stock, only that is relevant"). The zip is the team's wiring planner: the devices it can
// place on a robot (parts.js), its breakers and fuses, and its "New parts and stock" list (news.js).
// A new device in the planner needs a line here too.
//
// Electronics used to catch anything with a word like "battery" or "breaker" in its name, chain
// breakers included. Cables, mounts, shafts and tools move to their own section; the devices the
// planner doesn't have are hidden. The admin can still show one by hand, and the sync keeps that.

/** Name (and variant) of every device the planner has, as the stores write it. */
const PLANNER: [string, RegExp][] = [
  ['Kraken X60 and X44', /^kraken x(60|44) powered by talonfx$/],
  ['Falcon 500', /^falcon 500\b/],
  ['SPARK MAX', /^(rev )?spark max (motor controller|brushless and brushed)/],
  ['SPARK Flex', /^spark flex motor controller/],
  ['SPARK Lite', /^spark lite/],
  ['Koors40', /^koors40/],
  ['PDH', /^power distribution hub$/],
  ['PDP 2.0', /^(ctr )?pdp 2\.0(?! hardware)/],
  ['Thrifty PowerHub', /^thrifty powerhub/],
  ['MPM', /^mini power module/],
  ['VRM', /^voltage regulator module/],
  ['Thriftiest Voltage Regulator', /^thriftiest voltage regulator/],
  ['Systemcore', /^(limelight )?systemcore\b/],
  ['roboRIO 2', /^ni roborio 2/],
  ['Radio', /^vivid-hosting vh-109|^robot radio v2$|^vh-109 robot radio/],
  ['CANivore', /^(ctr )?canivore$|^canivore- can fd/],
  ['CANdle', /^(ctr )?candle\b/],
  ['LumaSwitch', /^lumaswitch/],
  ['Robot signal light', /^robot signal light/],
  ['Battery', /^energizer en18-12|^(mk |mk battery )?(battery )?es17-12|^interstate sla1116/],
  ['SB50 plug', /^sb50 (6 awg battery contact|battery connector housing)/],
  ['Main breaker', /^(surface mount )?120 amp (breaker|bussman circuit breaker)/],
  ['Breakers, ATO size', /^ato auto-resetting breakers\b|^snap action breakers\b|^breakers for power distribution panel|^power distribution panel breaker|^ctr pdp breaker/],
  ['Breakers and fuses, ATM size: 5, 10, 15 and 20 A', /^atm-style mini snap action breakers (5|10|15|20) amp|^(5|10|15|20) amp atm-style mini breakers|^mini fuses (5|10|15|20)a\b/],
  ['CAN termination', /can terminat|^120 ohm axial resistors/],
]

/** Planner devices the word rules put in another section ("Limelight Systemcore" went to Vision). */
const BRING = /systemcore$|systemcore [24] gb ram$|^mini power module|can terminat/

/** Things caught by a word in their name that aren't electronics, and where they belong. */
const MOVE: [string, RegExp][] = [
  ['tools', /chain breaker|vise jaw|crimper|(wago|removal) tool/],
  ['shafts', /^vortex shaft/],
  ['swerve', /maxswerve motor/],
  ['structure', /battery (mount|tray|rack|holder|box|strap|access panel)|battery strap|mount strap|breaker mount|mounting bracket/],
  ['hardware', /locking washer|grasshopper nut|battery cable hardware/],
  ['wiring', /\bcables?\b|\bwire\b/],
]
const NOT_WIRING = /bundle|controller|breakout|regulator/

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[®™]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** Where an item goes: its section, and why it's hidden when the planner doesn't have it. */
export function sortElectronics(title: string, variant: string | null, category: string): { category: string; hidden: string | null } {
  const t = plain(`${title} ${variant ?? ''}`)
  if (category !== 'electronics' && !BRING.test(t)) return { category, hidden: null }
  if (PLANNER.some(([, re]) => re.test(t))) return { category: 'electronics', hidden: null }
  // A bracket for a Systemcore that wasn't in Electronics stays where it was.
  if (category !== 'electronics') return { category, hidden: null }
  const to = MOVE.find(([cat, re]) => re.test(t) && !(cat === 'wiring' && NOT_WIRING.test(t)))
  return to ? { category: to[0], hidden: null } : { category, hidden: 'not in the wiring planner' }
}
