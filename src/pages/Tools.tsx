import { Link } from 'react-router-dom'
import { copyText } from '../lib/copy'
import { Icon, type IconName } from '../components/Icon'
import { useToast } from '../components/ui'

// Every tool the team designs with, in one place: ours first, then the outside ones people
// already use. Outside tools are links, not copies, so they stay as their authors keep them.

interface Tool {
  name: string
  what: string
  icon: IconName
  to?: string
  href?: string
  /** Extra words Ctrl K should match, English and Hebrew. */
  keywords?: string
}

export const OUR_TOOLS: Tool[] = [
  { name: 'Motor and gearbox', what: 'Gear ratio, current and battery budget for every mechanism on the robot.', icon: 'calc', to: '/calculators', keywords: 'ratio gearbox current amps kraken מנוע תמסורת' },
  { name: 'Tap drills and cheat sheet', what: 'Tap drill, clearance hole and thread depth for any screw, plus the full tables: metric and imperial screws, bearings with flanges, gear and pinion diameters, hex shaft.', icon: 'screw', to: '/tools/tap-drills', keywords: 'tap tapping drill clearance thread cheat sheet bearing flange hex gear pinion dp pitch outer diameter הברזה הברזות קידוח מיסב גלגל שיניים פיניון' },
  { name: 'Center distance', what: 'Belt, chain and gear center distances: the belts or gears that fit your spacing, or the spacing for a belt you already have.', icon: 'ruler', to: '/tools/center-distance', keywords: 'belt chain gear pulley sprocket timing מרחק רצועה שרשרת' },
  { name: 'Swerve ratios', what: 'Compare the three drive ratios: top speed, acceleration and current.', icon: 'wheel', to: '/calculators?tab=swerve', keywords: 'drive drivetrain sds mk5n סוורב' },
  // Calendar has its own way in from Home and the menu, so the calculators come first.
  { name: 'Calendar', what: 'Tasks for every team and subsystem, phases, the Gantt and the daily updates.', icon: 'calendar', to: '/calendar', keywords: 'tasks gantt monday schedule update לוח משימות גאנט עדכון' },
  { name: 'Motor curves', what: 'Torque, current, power and efficiency at every speed, for one mechanism or one motor.', icon: 'chart', to: '/calculators?tab=curves', keywords: 'dyno torque power efficiency voltage' },
  { name: 'Cut list', what: 'Every length a mechanism needs, matched to the fewest pieces of stock.', icon: 'cut', to: '/stock/cut', keywords: 'stock cut lengths saw מלאי חיתוך' },
  { name: 'Weight per mechanism', what: 'Each subsystem’s CAD weight from Onshape, plus the raw stock it reserved.', icon: 'scale', to: '/stock/mechanisms', keywords: 'weight mass onshape cad משקל' },
]

export const OUTSIDE_TOOLS: Tool[] = [
  {
    name: 'JVN design calculator',
    what: "John V-Neun's mechanism design spreadsheet. The classic FRC calculator for gearing arms, elevators and drivetrains.",
    icon: 'external',
    href: 'https://docs.google.com/spreadsheets/d/1ElLzEAFQ6bOfMaG-2MHQiVw8LJReAszcMQgOhjoOM1Q/edit?gid=2103172023#gid=2103172023',
    keywords: 'jvn john neun spreadsheet',
  },
  { name: 'AMB calculator', what: 'Transmission calculator the team uses alongside JVN.', icon: 'external', href: 'https://ambcalc.com/', keywords: 'amb transmission' },
  { name: 'ReCalc', what: 'Web calculators for FRC mechanisms: arms, linear mechanisms, flywheels, belts and chains.', icon: 'external', href: 'https://www.reca.lc/', keywords: 'recalc reca.lc flywheel arm linear belt chain' },
]

const host = (url: string) => new URL(url).hostname.replace(/^www\./, '')

function ToolCard({ t }: { t: Tool }) {
  const body = (
    <>
      <span className="tool__icon">
        <Icon name={t.icon} />
      </span>
      <span className="tool__name">{t.name}</span>
      <span className="tool__what">{t.what}</span>
      {t.href && <span className="tool__host">{host(t.href)} ↗</span>}
    </>
  )
  return t.href ? (
    <a className="tool" href={t.href} target="_blank" rel="noopener noreferrer">
      {body}
    </a>
  ) : (
    <Link className="tool" to={t.to!}>
      {body}
    </Link>
  )
}


const CONNECTOR_URL = 'https://pzsxenrkaiolqulgxlcr.supabase.co/functions/v1/mcp'

/** How to add Steamhub to Claude as a connector, so Claude can read and change Steamhub as you. */
function ClaudeConnector() {
  const toast = useToast()
  const copy = async () => {
    toast((await copyText(CONNECTOR_URL)) ? 'Address copied. Paste it in Claude.' : "This device didn't allow copying. Select the address and copy it.")
  }
  return (
    <div className="connector">
      <p className="connector__lead">
        Add Steamhub to your Claude once, and Claude can look things up and make changes for you: tasks, parts, stock, prototypes and test videos from Drive. It acts as you, with exactly your rights, and everything it changes is marked as done through Claude.
      </p>
      <div className="connector__url">
        <input className="field" readOnly value={CONNECTOR_URL} onFocus={(e) => e.currentTarget.select()} aria-label="Connector address" />
        <button className="q-btn" onClick={copy}>
          <Icon name="copy" size={16} /> Copy
        </button>
      </div>
      <ol className="connector__steps">
        <li>Open claude.ai, then Settings, then Connectors.</li>
        <li>Press <b>Add custom connector</b>. Name it Steamhub and paste the address above. Leave the advanced settings empty.</li>
        <li>Press <b>Connect</b>, sign in with Google the way you sign in here, and press <b>Allow</b>.</li>
        <li>In a chat, turn Steamhub on from the tools button under the message box. Try "What are my tasks today?"</li>
      </ol>
      <p className="soft small">
        Needs a paid Claude seat. It works in the Claude apps on the computer and phone too. To stop Claude asking each time, set the Steamhub tools to Always allow in the connector's settings. Claude still asks before things that are hard to undo.
      </p>
    </div>
  )
}

export default function Tools() {
  return (
    <div className="page">
      <div className="page__head">
        <h1 className="page__title">Tools</h1>
      </div>

      <section className="tools-group">
        <h2 className="section__title">Steamhub tools</h2>
        <p className="soft">Built for the team, with the team's stock and robot.</p>
        <div className="tools">
          {OUR_TOOLS.map((t) => (
            <ToolCard key={t.name} t={t} />
          ))}
        </div>
      </section>

      <section className="tools-group">
        <h2 className="section__title">Use Steamhub in Claude</h2>
        <ClaudeConnector />
      </section>

      <section className="tools-group">
        <h2 className="section__title">New to Steamhub</h2>
        <div className="tools">
          <ToolCard t={{ name: 'How to use Steamhub', what: 'The everyday things a step at a time, with pictures. Also the wall poster with its QR code.', icon: 'flag', to: '/guide' }} />
        </div>
      </section>

      {/* Phones have no Handbook tab (Make took its place), so it lives here. */}
      <section className="tools-group tools-group--phone">
        <h2 className="section__title">Handbook and prototypes</h2>
        <div className="tools">
          <ToolCard t={{ name: 'Mechanical design handbook', what: 'The mechanical design handbook and the FRC information sources.', icon: 'book', to: '/handbook' }} />
          <ToolCard t={{ name: 'Prototypes', what: 'Every prototype, its test videos and the parameters each ran with.', icon: 'flask', to: '/prototypes' }} />
        </div>
      </section>

      <section className="tools-group">
        <h2 className="section__title">Tools we also use</h2>
        <p className="soft">They open in a new tab.</p>
        <div className="tools">
          {OUTSIDE_TOOLS.map((t) => (
            <ToolCard key={t.name} t={t} />
          ))}
        </div>
      </section>
    </div>
  )
}
