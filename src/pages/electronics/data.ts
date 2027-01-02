import type { CableKind } from '../../lib/wiring'

// What the Fix and Learn pages say, from the team's wiring planner. Lights after the CTRE and WPILib references.

export interface Check {
  q: string
  /** The answer that means it's found. */
  hit: 'yes' | 'no'
  fix: string
  /** Which parts of the robot it's about, by the planner's type. */
  on: string[]
  /** Which cables between them, when only some matter. */
  by?: CableKind[]
  /** What a meter should show. */
  meter?: string
}
export interface Fault {
  key: string
  name: string
  about: string
  pic: string
  checks: Check[]
}
const MOTORS = ['krakenx60', 'krakenx44', 'falcon500', 'vortex', 'neo', 'neo550', 'sparkmax']
const BRAIN = ['systemcore', 'roborio']
const CAN: CableKind[] = ['can', 'can4']
const POWER: CableKind[] = ['power', 'main']

export const FAULTS: Fault[] = [
  {
    key: 'dead',
    name: 'Nothing turns on',
    about: 'Battery, plug, main breaker',
    pic: 'battery',
    checks: [
      { q: 'Is the main breaker pushed in?', hit: 'no', fix: 'Push the lever in until it clicks.', on: ['breaker'] },
      { q: 'Does the battery show 12 V or more on a meter?', hit: 'no', fix: 'Swap the battery.', on: ['battery'], meter: '12 V' },
      { q: 'Is the battery plug pushed fully together?', hit: 'no', fix: 'Push it in until both halves are flush, then add the zip tie.', on: ['sb50'] },
      { q: 'Does a lug on the battery, breaker or PDH turn when you pull it?', hit: 'yes', fix: 'Breaker out first. Then tighten that nut.', on: ['battery', 'breaker', 'pdh'], by: ['main'] },
      { q: 'Do the PDH main levers hold the thick cables when you pull?', hit: 'no', fix: 'Strip 20 mm, push the copper fully in, close the lever.', on: ['pdh'], by: ['main'] },
    ],
  },
  {
    key: 'motor',
    name: 'One motor is dead',
    about: 'Its fuse, wires and CAN plug',
    pic: 'krakenx60',
    checks: [
      { q: 'Is any light on at the motor?', hit: 'no', fix: 'No power. Check its fuse on the PDH, then the two ring terminals.', on: [...MOTORS, 'pdh'], by: POWER },
      { q: 'Do the lights on the motor blink red, one after the other?', hit: 'yes', fix: 'No CAN. Push in its plug on the CAN hub, then check the small CAN screws.', on: [...MOTORS, 'canhub'], by: CAN },
      { q: 'Do the lights on the motor blink orange together while the robot is enabled?', hit: 'yes', fix: 'The wiring is fine. The code sends this motor nothing: check its CAN ID.', on: [...MOTORS, ...BRAIN], by: CAN },
      { q: 'Does another motor work on the same hub plug?', hit: 'no', fix: 'That plug or the hub is bad. Use a free plug.', on: ['canhub'], by: CAN },
      { q: 'Does the motor work with a spare CAN cable?', hit: 'yes', fix: 'Replace the cable.', on: ['canhub', ...MOTORS], by: CAN },
    ],
  },
  {
    key: 'can',
    name: 'CAN devices drop out',
    about: 'The hub, its cables and CAN IDs',
    pic: 'canhub',
    checks: [
      { q: 'Is more than one device gone?', hit: 'no', fix: 'It is that one branch. Swap its cable, then its plug.', on: ['canhub'], by: CAN },
      { q: 'Do all of them sit behind the same card or hub?', hit: 'yes', fix: 'Check the main cable into that card, on both ends.', on: ['canhub', 'modcard', ...BRAIN], by: CAN },
      { q: 'With the robot off, do you measure about 60 Ω between CAN high and low?', hit: 'no', fix: 'About 120 Ω: one end resistor is missing. Close to 0: a short. Unplug branches until it is gone.', on: ['canhub', ...BRAIN], by: CAN, meter: '60 Ω' },
      { q: 'Do two devices of the same type share a CAN ID?', hit: 'yes', fix: 'Give one of them a new ID in Tuner X.', on: [...MOTORS, 'canhub', 'cancoder', 'pigeon'], by: CAN },
      { q: 'Does it drop out when you shake one cable?', hit: 'yes', fix: 'Make that cable new. Do not repair it.', on: ['canhub'], by: CAN },
    ],
  },
  {
    key: 'restart',
    name: 'The robot restarts',
    about: 'A weak battery or a loose joint',
    pic: 'breaker',
    checks: [
      { q: 'Does the battery fall below 7 V when you drive hard?', hit: 'yes', fix: 'Change the battery. If it stays, lower the current limits.', on: ['battery'], meter: '7 V' },
      { q: 'Is a battery lug, plug or breaker hot after a match?', hit: 'yes', fix: 'That joint is loose or worn. Make it new.', on: ['battery', 'sb50', 'breaker'], by: ['main'] },
      { q: 'Does the controller reset when you shake its power cable?', hit: 'yes', fix: 'Make the ferrules new and push the plug in.', on: [...BRAIN, 'pdh'], by: POWER },
      { q: 'Do you read less than 120 Ω from a battery post to the frame?', hit: 'yes', fix: 'Something touches the frame. Unplug one part at a time until the reading jumps up.', on: ['battery', 'pdh'], meter: '120 Ω' },
    ],
  },
  {
    key: 'radio',
    name: 'No connection',
    about: 'The radio and its cable',
    pic: 'radio',
    checks: [
      { q: 'Is the radio power light green?', hit: 'no', fix: 'Check its 10 A fuse and its plug.', on: ['radio', 'pdh'], by: POWER },
      { q: 'Is the controller plugged into the RIO port of the radio?', hit: 'no', fix: 'Move the cable to the RIO port.', on: ['radio', ...BRAIN], by: ['eth'] },
      { q: 'Does the Ethernet port blink on both ends?', hit: 'no', fix: 'Swap the Ethernet cable.', on: ['radio', ...BRAIN], by: ['eth'] },
      { q: 'Does it work with a cable from the laptop to the controller?', hit: 'yes', fix: 'The radio is the problem. Program it again for your team number.', on: ['radio'] },
      { q: 'Is there metal or a motor right next to the radio?', hit: 'yes', fix: 'Move it higher and into the open.', on: ['radio'] },
    ],
  },
  {
    key: 'camera',
    name: 'A camera is offline',
    about: 'Power, network and address',
    pic: 'limelight',
    checks: [
      { q: 'Are its lights on?', hit: 'no', fix: 'Check its fuse and power plug.', on: ['limelight', 'thriftiest', 'luma', 'usbcam'], by: POWER },
      { q: 'Does its port on the switch blink?', hit: 'no', fix: 'Swap the Ethernet cable, then try another port.', on: ['lumaswitch', 'netswitch', 'limelight', 'radio'], by: ['eth'] },
      { q: 'Can the laptop open its page over the robot network?', hit: 'no', fix: 'Its address is wrong. Set it to your team number.', on: ['limelight', 'rubikpi', 'minipc', 'radio'], by: ['eth'] },
      { q: 'Does it drop out only when the robot hits something?', hit: 'yes', fix: 'The plug has no slack. Add a small loop and a tie behind it.', on: ['limelight', 'thriftiest', 'luma', 'usbcam'] },
    ],
  },
  {
    key: 'swerve',
    name: 'Swerve drives crooked',
    about: 'CANcoders and offsets',
    pic: 'swerve',
    checks: [
      { q: 'Does the CANcoder blink green?', hit: 'no', fix: 'Red or orange: the magnet is too far or off centre. Seat it again.', on: ['cancoder'] },
      { q: 'Is one module turned the wrong way after you switch on?', hit: 'yes', fix: 'Set the zero offset of that CANcoder again.', on: ['cancoder'] },
      { q: 'Does the heading jump only while the motors pull?', hit: 'yes', fix: 'Move the power cables away from the Pigeon.', on: ['pigeon'] },
      { q: 'Can you wiggle the Pigeon by hand?', hit: 'yes', fix: 'Screw it down hard, near the middle of the robot.', on: ['pigeon'] },
    ],
  },
  {
    key: 'fuse',
    name: 'A fuse keeps opening',
    about: 'A short, or the wrong size',
    pic: 'ato40',
    checks: [
      { q: 'Does the mechanism turn freely by hand?', hit: 'no', fix: 'It is jammed. Fix the mechanics first.', on: MOTORS, by: POWER },
      { q: 'Do the two ring terminals of the motor touch each other?', hit: 'yes', fix: 'Turn them apart, tighten, and add heat shrink.', on: MOTORS, by: POWER },
      { q: 'Is there a cut or a flat spot in the cable?', hit: 'yes', fix: 'Replace the whole cable.', on: [...MOTORS, 'pdh'], by: POWER },
      { q: 'Does it stay in with the motor unplugged?', hit: 'yes', fix: 'Swap the motor.', on: MOTORS, by: POWER },
      { q: 'Is the fuse old or loose in its slot?', hit: 'yes', fix: 'Put in a new one of the same size.', on: ['pdh'] },
    ],
  },
]

// ---------- Status lights ----------

const O = '#ff9d0a'
const R = '#ff3b30'
const G = '#3ddc68'
const B = '#3f8cff'
const X = ''
export interface Light {
  /** One lamp each: its colours over a second, '' is off. */
  lamps: string[][]
  /** Seconds the whole pattern takes, when it isn't one. */
  slow?: number
  look: string
  means: string
  todo?: string
}
export interface Device {
  key: string
  name: string
  from: [string, string]
  lights: Light[]
}
const WPI: [string, string] = ['WPILib status lights', 'https://docs.wpilib.org/en/latest/docs/hardware/hardware-basics/status-lights-ref.html']
export const DEVICES: Device[] = [
  {
    key: 'krakenx60',
    name: 'Kraken',
    from: ['CTRE Talon FX', 'https://v6.docs.ctr-electronics.com/en/stable/docs/hardware-reference/talonfx/'],
    lights: [
      { lamps: [[X], [X]], look: 'Both off', means: 'No power', todo: 'Check the fuse, then the ring terminals.' },
      { lamps: [[R, X], [X, R]], look: 'Red, taking turns', means: 'No CAN', todo: 'Check the CAN plug and screws. Is the controller on?' },
      { lamps: [[O, X], [X, O]], look: 'Orange, taking turns', means: 'CAN found, no robot code', todo: 'Deploy the code.' },
      { lamps: [[O, X], [O, X]], look: 'Orange, together', means: 'Good, and disabled' },
      { lamps: [[O], [O]], look: 'Orange, steady', means: 'Enabled, standing still' },
      { lamps: [[G, X], [G, X]], look: 'Green, together', means: 'Driving forward' },
      { lamps: [[R, X], [R, X]], look: 'Red, together', means: 'Driving in reverse' },
      { lamps: [[R, O], [O, R]], look: 'Red and orange', means: 'Damaged', todo: 'Run the Tuner X self test. Swap the motor.' },
    ],
  },
  {
    key: 'cancoder',
    name: 'CANcoder',
    from: ['CTRE CANcoder', 'https://phoenix-6-testing.readthedocs.io/en/latest/docs/hardware-reference/cancoder/index.html'],
    lights: [
      { lamps: [[X]], look: 'Off', means: 'No power', todo: 'Check its 12 V plug on the module card.' },
      { lamps: [[R, X]], slow: 2, look: 'Slow red', means: 'CAN lost', todo: 'Check its CAN plugs on the module card, yellow and green.' },
      { lamps: [[G, X, G, X, G, X, G, X]], look: 'Fast green', means: 'Magnet perfect' },
      { lamps: [[O, X, O, X, O, X, O, X]], look: 'Fast orange', means: 'Magnet a bit off', todo: 'Bring the magnet closer to the centre.' },
      { lamps: [[R, X, R, X, R, X, R, X]], look: 'Fast red', means: 'Magnet out of range', todo: 'Seat the magnet again.' },
    ],
  },
  {
    key: 'radio',
    name: 'Radio',
    from: WPI,
    lights: [
      { lamps: [[X]], look: 'Power off', means: 'No power', todo: 'Check its 10 A fuse, then the plug.' },
      { lamps: [[G]], look: 'SYS steady', means: 'Reaches the field' },
      { lamps: [[G, X]], look: 'SYS blinks once a second', means: 'Cannot reach the field', todo: 'Normal in the pit.' },
      { lamps: [[G, X, G, X, G, X, G, X]], look: 'SYS blinks fast', means: 'Starting or updating', todo: 'Do not switch it off.' },
      { lamps: [[B]], look: '6 GHz steady blue', means: 'Connected' },
    ],
  },
  {
    key: 'roborio',
    name: 'roboRIO',
    from: WPI,
    lights: [
      { lamps: [[G]], look: 'POWER green', means: 'Good' },
      { lamps: [[O]], look: 'POWER amber', means: 'Voltage too low, outputs off', todo: 'Put in a fresh battery.' },
      { lamps: [[R]], look: 'POWER red', means: 'Short on a 3.3, 5 or 6 V pin', todo: 'Unplug the sensors one by one.' },
      { lamps: [[X]], look: 'COMM off', means: 'No driver station', todo: 'Check the radio and Ethernet.' },
      { lamps: [[R]], look: 'COMM red', means: 'No robot code', todo: 'Deploy the code.' },
      { lamps: [[R, X]], look: 'COMM blinks red', means: 'Emergency stop', todo: 'Restart the robot.' },
      { lamps: [[G]], look: 'COMM green', means: 'Good' },
    ],
  },
  {
    key: 'pdh',
    name: 'PDH',
    from: WPI,
    lights: [
      { lamps: [[G]], look: 'STATUS green', means: 'Talks to the controller' },
      { lamps: [[B]], look: 'STATUS blue', means: 'On, but no CAN yet', todo: 'Check the CAN cable from the controller.' },
      { lamps: [[X]], look: 'Channel off', means: 'Channel is fine' },
      { lamps: [[R]], look: 'Channel red', means: 'No voltage here now', todo: 'Push the fuse in, or replace it.' },
      { lamps: [[R, X]], look: 'Channel blinks red', means: 'It opened earlier', todo: 'Look for a loose fuse or a jam.' },
    ],
  },
]

// ---------- Wire and fuse ----------

/** Fuse, thinnest wire, how thick the copper is (mm), picture. Rule R622, 2026. */
export const GAUGE: [number, number, number, string][] = [
  [40, 12, 2.05, 'ato40'],
  [30, 14, 1.63, 'ato30'],
  [20, 18, 1.02, 'ato20'],
  [10, 22, 0.64, 'atm10'],
]
/** What each part needs: type, name, fuse, wire, where it plugs in. */
export const NEEDS: [string, string, number, number, 'big' | 'small' | 'mpm'][] = [
  ['krakenx60', 'Kraken X60', 40, 12, 'big'],
  ['krakenx44', 'Kraken X44', 40, 12, 'big'],
  ['falcon500', 'Falcon 500', 40, 12, 'big'],
  ['vortex', 'NEO Vortex and SPARK Flex', 40, 12, 'big'],
  ['sparkmax', 'SPARK MAX', 40, 12, 'big'],
  ['mpm', 'MPM', 40, 12, 'big'],
  ['pneuhub', 'Pneumatic Hub', 20, 18, 'big'],
  ['systemcore', 'Systemcore', 10, 18, 'small'],
  ['roborio', 'roboRIO 2', 10, 18, 'small'],
  ['radio', 'Radio VH-109', 10, 18, 'small'],
  ['limelight', 'Limelight 3G or 4', 10, 18, 'mpm'],
  ['rubikpi', 'Rubik Pi 3', 10, 18, 'mpm'],
  ['lumaswitch', 'LumaSwitch', 10, 18, 'mpm'],
  ['netswitch', 'Ethernet switch', 10, 18, 'mpm'],
  ['minipc', 'Mac mini or mini PC', 20, 18, 'mpm'],
  ['pigeon', 'Pigeon', 5, 22, 'mpm'],
  ['cancoder', 'CANcoder', 5, 22, 'mpm'],
  ['canivore', 'CANivore', 5, 22, 'mpm'],
  ['candle', 'CANdle light controller', 5, 22, 'mpm'],
  ['canrange', 'CANrange', 5, 22, 'mpm'],
]

// ---------- Lessons ----------

export interface Lesson {
  kind: '3d' | '2d'
  /** The planner's own number, or the one that breaks something new every time. */
  n: number | 'hunt'
  name: string
  about: string
}
export const CHAPTERS: { name: string; pic: string; lessons: Lesson[] }[] = [
  {
    name: 'Power',
    pic: 'battery',
    lessons: [
      { kind: '3d', n: 0, name: 'Switch the robot on', about: 'Plug, main breaker, controller, RSL' },
      { kind: '2d', n: 0, name: 'Battery power', about: 'Get 12 V safely into the robot' },
      { kind: '3d', n: 3, name: 'The right fuse', about: 'A red light on the PDH, and which size goes in' },
    ],
  },
  {
    name: 'Motors',
    pic: 'krakenx60',
    lessons: [
      { kind: '3d', n: 1, name: 'Read the lights of a motor', about: 'Dark, red, orange, green: what they tell you' },
      { kind: '3d', n: 2, name: 'Wire a motor yourself', about: 'Power, then CAN, and see it wake up' },
      { kind: '2d', n: 2, name: 'One motor', about: 'A motor needs power and a voice' },
      { kind: '2d', n: 6, name: 'A NEO and its SPARK MAX', about: 'Motors without a controller inside' },
    ],
  },
  {
    name: 'CAN',
    pic: 'canhub',
    lessons: [
      { kind: '2d', n: 3, name: 'A daisy chain', about: 'Many motors on one bus' },
      { kind: '2d', n: 4, name: 'A star with the 1577 hub', about: 'One bad cable takes out one device' },
      { kind: '3d', n: 5, name: 'Star or chain', about: 'Cut a CAN cable and see who goes silent' },
      { kind: '2d', n: 8, name: 'CAN IDs', about: 'Every device needs its own name' },
      { kind: '2d', n: 9, name: 'The two end resistors', about: 'Stop signals from bouncing back' },
    ],
  },
  {
    name: 'Swerve',
    pic: 'swerve',
    lessons: [
      { kind: '2d', n: 5, name: 'A swerve module', about: 'Two motors, one encoder, one card' },
      { kind: '3d', n: 4, name: 'One swerve module', about: 'The same module, on the real parts' },
    ],
  },
  {
    name: 'Controller and cameras',
    pic: 'systemcore',
    lessons: [
      { kind: '2d', n: 1, name: 'Controller, radio and RSL', about: 'The first things that must work' },
      { kind: '2d', n: 7, name: 'Camera and vision computer', about: 'Data over Ethernet and USB' },
    ],
  },
  {
    name: 'Tidy up and repair',
    pic: 'clip',
    lessons: [
      { kind: '3d', n: 6, name: 'Tie it down', about: 'Zip ties near the plug, bundles, and a sleeve' },
      { kind: '3d', n: 7, name: 'Find the broken part', about: 'One thing is broken. Find it and repair it' },
      { kind: '2d', n: 10, name: 'Repair a robot', about: 'Three mistakes from real pits' },
      { kind: '2d', n: 'hunt', name: 'Find the broken cable', about: 'One cable is broken inside' },
      { kind: '2d', n: 11, name: 'All on your own', about: 'A whole small robot, no steps' },
    ],
  },
]
/** What the planner calls a finished lesson. */
export const doneKey = (l: Lesson) => (l.kind === '3d' ? (l.n === 7 ? 'hunt' : String(l.n)) : l.n === 'hunt' ? 'fault' : String(l.n))
export const lessonId = (l: Lesson) => `${l.kind}-${l.n}`

// ---------- New in 2027 ----------

const B1 = 'https://www.firstinspires.org/community-blog/2026-event-robot-rule-preview-for-2027-season-part-1'
const B2 = 'https://www.firstinspires.org/community-blog/2026-event-robot-rule-preview-for-2027-season-part-2'
const SC = 'https://www.firstinspires.org/community-blog/2026-systemcore-pricing-and-availability'
export type Sure = 'decided' | 'preview' | 'guess'
/** A picture (a part) or a big number, what changes, one line, how sure, where it says so. */
export const NEXT: { pic?: string; big?: string; name: string; about?: string; sure: Sure; url: string }[] = [
  { pic: 'systemcore', name: 'Systemcore replaces the roboRIO', about: 'Every team must use it in 2027. One comes free in the Kickoff Kit.', sure: 'decided', url: SC },
  { big: '5', name: 'Five CAN buses instead of one', about: 'Its CAN plugs are 2-pin Molex SL, and the cables come in the kit.', sure: 'decided', url: SC },
  { big: '18', name: 'At most 18 motors', sure: 'preview', url: B1 },
  { pic: 'canivore', name: 'CANivore is still allowed', about: 'It can add a CAN bus in 2027. From 2028 it can not.', sure: 'preview', url: B1 },
  { pic: 'modcard', name: 'No custom boards on motor power', about: 'Motor cables need connectors from a shop.', sure: 'preview', url: B2 },
  { pic: 'radio', name: 'A new radio, V2', about: 'The older ones stay legal, except at events in China.', sure: 'preview', url: B2 },
  { big: '0', name: 'Relays are out', about: 'Use a motor controller or a pneumatics controller.', sure: 'preview', url: B2 },
  { big: '6 V', name: 'Servos need their own power part', about: 'Systemcore does not power them. A REV Servo Hub does.', sure: 'preview', url: B2 },
  { big: '2', name: 'Two old controllers are out', about: 'The first Talon and the Victor SP.', sure: 'preview', url: B1 },
  { pic: 'battery', name: 'No cooling or heating of parts', about: 'Also not the battery or the main breaker.', sure: 'preview', url: B1 },
  { big: '100', name: 'Any USB battery from a shop', about: 'Up to 100 Wh.', sure: 'preview', url: B1 },
  { big: '10 A', name: 'Systemcore on 10 A and 18 AWG', about: 'No rule yet. The planner works with it, and keeps the other 2026 wire sizes.', sure: 'guess', url: 'https://learnfrc.com/blog/frc-systemcore' },
]
