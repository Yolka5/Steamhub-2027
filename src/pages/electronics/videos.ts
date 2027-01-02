// Behind the Bumpers and Pit Stop, 2026: what other teams' robots show about electronics. The notes are written in our
// own words after watching, and stay in English like the Handbook.

export interface Video {
  id: string
  team: string
  name: string
  /** Under a minute: it has no useful time to jump to. */
  short: boolean
  about: string
  /** Seconds into the video, and what you see there. */
  notes: [number, string][]
}
export const VIDEOS: Video[] = [
  {
    id: 'n5HWLSWU4eg',
    team: '1690',
    name: 'Orbit',
    short: false,
    about: 'Israeli team, robot tour',
    notes: [
      [877, 'The roller hood lifts like the hood of a car. Under it all the electronics are in reach.'],
      [713, 'They run 14 AWG wire to these motors instead of 12. Check the rule before you copy it: 14 AWG is only legal behind a 30 A breaker or smaller.'],
      [934, 'A camera sits on the turret and plugs into an Orange Pi.'],
      [950, 'The camera has dropped out in matches, so other cameras in the back keep the robot’s position known.'],
    ],
  },
  {
    id: '8WyrDVajhXY',
    team: '316',
    name: 'LUNATECS',
    short: false,
    about: 'Wide drum shooter, wiring and power management',
    notes: [
      [264, 'From below: the battery has its own bay between two swerve modules, held by a plate. The PDH is right beside it with its input end toward the battery, and one short, thick cable loop joins them.'],
      [256, 'New “brain pan”: the electronics got their own pan, because last year a tower made them hard to reach.'],
      [270, 'A second CAN line. If a mechanism cable is cut, the swerve still drives and the robot can defend.'],
      [300, 'SB120 battery plugs, so they can use 2 and 4 AWG. Most teams use SB50.'],
      [315, 'The main breaker kept tripping. Current limits in the code fixed it. They run 18 motors at once.'],
      [241, 'Motors sit low, for balance and because they are easier to wire there.'],
    ],
  },
  {
    id: 'PWc_q8lHFTc',
    team: '3472',
    name: 'Buluk',
    short: true,
    about: 'Easy access electronics',
    notes: [
      [14, 'The rollers lift like a lid. Under them the battery lies flat behind the bumper with a strap, the battery plug sits at its terminal end on very short leads, and the PDH is right next to it.'],
    ],
  },
  {
    id: 'zdkBymCk3qY',
    team: '2582',
    name: 'PantherBots',
    short: true,
    about: 'Hinged hood for electronics access',
    notes: [
      [0, 'A battery being lifted out: the red plug is pulled first and is reachable from above. The robot half hangs on a short cable next to the PDH input.'],
      [12, 'The whole hood swings up out of the way on hinges to reach battery and electronics.'],
    ],
  },
  {
    id: 'OUtME5AVA_s',
    team: '4786',
    name: 'Nicolet FEAR',
    short: true,
    about: 'Electronics board under the robot, 4-bar intake',
    notes: [
      [13, 'About 90% of the electronics hang under the robot behind a clear plate. Tip the robot and everything is in reach. The battery tray is between two swerve modules, with the input end of the PDH pointing at it.'],
    ],
  },
  {
    id: 'FSPAHB7QVnI',
    team: '3100',
    name: 'The Lightning Turtles',
    short: true,
    about: 'Wire management chassis plate',
    notes: [
      [12, 'A lattice plate under the chassis gives a tie point every few centimetres. The thick battery cable runs along the frame tube, tied all the way.'],
      [16, 'Every wire has a white label at both ends, the bundles pass the plate through grommets, and a clear cover protects the PDH.'],
    ],
  },
  {
    id: 'uACvodkGm8o',
    team: '6017',
    name: 'Cyberius',
    short: false,
    about: '60 ball hopper, electronics under the bumper',
    notes: [
      [124, 'They moved a motor away from a swerve encoder. The encoder reads a magnet, and a motor makes its own magnetic field.'],
      [378, 'Battery, PDH and everything electric sit below the top of the bumper, so the space above is free for game pieces.'],
      [411, 'An inductive sensor sets the zero point of the hood.'],
      [475, 'Lights tell the drivers what the robot is doing: feeding, getting ready, ready.'],
    ],
  },
  {
    id: 'GNwCrsJ_aPE',
    team: '8817',
    name: 'Buccaneer Robotics',
    short: false,
    about: 'Swerve, wiring, automated shooting',
    notes: [
      [38, 'Only motors with a controller inside, so there are no controller boxes to place and wire.'],
      [55, 'All electronics sit under the mechanisms, protected from game pieces and moving parts.'],
      [72, 'The indexer belts slide off, which opens the electronics for repair.'],
    ],
  },
  {
    id: 'p2YJckfYyy8',
    team: '5584',
    name: 'ICRobotics',
    short: false,
    about: 'Precision turret, cabling, software',
    notes: [
      [410, 'Turret cables: springs and a pulley take up the slack, and the bundle runs in a soft sleeve instead of a cable chain. It turns 270° each way.'],
      [395, 'Two encoders on different gears give the turret angle right after power on.'],
    ],
  },
  {
    id: '-mxl5Mrm7RQ',
    team: '6328',
    name: 'Mechanical Advantage',
    short: false,
    about: 'Energy management, systems check',
    notes: [
      [1288, 'The code predicts battery voltage through the match and limits drive energy, so one battery lasts without a brownout.'],
      [749, 'A systems check moves every mechanism before every match and shows what does not answer.'],
    ],
  },
  {
    id: 'bKGNrEKoP6E',
    team: '5907',
    name: 'CC Shambots',
    short: true,
    about: 'Buck-boost board',
    notes: [
      [7, 'A small voltage regulator board sits in a printed holder behind a plate, between two cameras. I saw only the pictures, so ask them which voltage it makes.'],
    ],
  },
  {
    id: 'p5yQmpajIkc',
    team: '5940',
    name: 'BREAD',
    short: false,
    about: 'Dual turret, cable chain, five cameras',
    notes: [
      [352, 'No bought cable chain fitted under two turrets, so they designed their own.'],
      [372, 'It lets the wires bend much tighter than usual.'],
      [397, 'Packing the chain with the two turrets was the hardest part. Plan cable room before the mechanism is final.'],
      [436, 'The chain is 3D printed on multi jet fusion printers.'],
      [661, 'Five cameras: two at the front, the others around the robot.'],
    ],
  },
]
