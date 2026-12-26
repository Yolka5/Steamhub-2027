// What's in the Handbook, and the words of its own pages. The Handbook has its own language,
// apart from Steamhub's, so these don't go through src/i18n. Article texts live in the database.

export type Lang = 'en' | 'he'

/** Hebrew is hidden for now (Yoni, 26 Dec 2026). Its texts are all kept: true brings it and the switch back. */
export const HEBREW: boolean = false
export type DrawingId = 'elevator' | 'gearbox' | 'belt' | 'apart' | 'arm' | 'book' | 'cabinet' | 'claw' | 'conveyor' | 'plate' | 'proto' | 'seasons' | 'shooter' | 'slapdown' | 'winch'
export type Group = 'start' | 'parts' | 'others'

export interface Entry {
  slug: string
  drawing: DrawingId
  group: Group
  name: Record<Lang, string>
  what: Record<Lang, string>
  /** Who wrote it, when that isn't Claude. */
  by?: 'team'
}

/** In the order you'd read them. */
export const ENTRIES: Entry[] = [
  { slug: 'how-we-design', drawing: 'plate', group: 'start', name: { en: 'How we design at 1577', he: 'איך מתכננים ב-1577' }, what: { en: 'From the first idea to an approved part', he: 'מהרעיון הראשון ועד חלק מאושר' } },
  { slug: 'motors', drawing: 'gearbox', group: 'start', name: { en: 'Motors and gear ratios', he: 'מנועים ויחסי העברה' }, what: { en: 'Choosing a ratio that is fast enough and still strong', he: 'בוחרים יחס שמספיק מהיר ועדיין חזק' } },
  { slug: 'failures', drawing: 'belt', group: 'start', name: { en: 'What breaks, and how to find out why', he: 'מה נשבר, ואיך מגלים למה' }, what: { en: 'The same failures every season, and where to look first', he: 'אותן תקלות בכל עונה, ואיפה להסתכל קודם' } },
  { slug: 'prototype-to-part', drawing: 'proto', group: 'start', name: { en: 'From prototype to finished part', he: 'מאב טיפוס לחלק מוכן' }, what: { en: 'What to test, and when to stop testing', he: 'מה לבדוק, ומתי להפסיק לבדוק' } },
  { slug: 'design', drawing: 'book', group: 'start', by: 'team', name: { en: 'Design book', he: 'ספר התכן' }, what: { en: 'What our designers wrote down for the next ones, and the list before approval', he: 'מה שהמתכננים שלנו כתבו לבאים אחריהם, והרשימה שלפני אישור' } },
  { slug: 'elevators', drawing: 'elevator', group: 'parts', name: { en: 'Elevators', he: 'מעליות' }, what: { en: 'Cascade or continuous, and how to keep it stiff', he: 'קסקדה או continuous, ואיך שומרים עליה קשיחה' } },
  { slug: 'arms', drawing: 'arm', group: 'parts', name: { en: 'Arms', he: 'זרועות' }, what: { en: 'Pivots, weight and stopping without a bang', he: 'צירים, משקל ועצירה בלי מכה' } },
  { slug: 'intakes', drawing: 'slapdown', group: 'parts', name: { en: 'Intakes', he: 'איסופים' }, what: { en: 'Grabbing the piece on the first try', he: 'לתפוס את החפץ בפעם הראשונה' } },
  { slug: 'end-effectors', drawing: 'claw', group: 'parts', name: { en: 'End effectors', he: 'יחידות קצה' }, what: { en: 'Holding on, and letting go on time', he: 'להחזיק חזק ולשחרר בזמן' } },
  { slug: 'shooters', drawing: 'shooter', group: 'parts', name: { en: 'Shooters', he: 'תותחים' }, what: { en: 'The same shot, every time', he: 'אותה ירייה, כל פעם' } },
  { slug: 'conveyors', drawing: 'conveyor', group: 'parts', name: { en: 'Conveyors', he: 'מסועים' }, what: { en: 'Moving pieces through without a jam', he: 'להעביר חפצים בלי שייתקעו' } },
  { slug: 'climbers', drawing: 'winch', group: 'parts', name: { en: 'Climbers', he: 'טיפוס' }, what: { en: 'Up, and staying up with the power off', he: 'לעלות, ולהישאר למעלה בלי חשמל' } },
  { slug: 'robots', drawing: 'apart', group: 'others', name: { en: '30 robots worth learning from', he: '30 רובוטים ששווה ללמוד מהם' }, what: { en: 'What each one did best', he: 'מה כל אחד עשה הכי טוב' } },
  { slug: 'comparing-games', drawing: 'seasons', group: 'others', name: { en: 'Comparing games', he: 'להשוות בין משחקים' }, what: { en: 'Finding old robots that fit a new game', he: 'למצוא רובוטים ישנים שמתאימים למשחק חדש' } },
  { slug: 'sources', drawing: 'cabinet', group: 'others', by: 'team', name: { en: 'Sources', he: 'מקורות' }, what: { en: 'Every site, list and calculator we keep going back to', he: 'כל האתרים, הרשימות והמחשבונים שאנחנו חוזרים אליהם' } },
]

export const WORDS = {
  en: {
    dir: 'ltr' as const,
    title: 'Handbook',
    intro: 'What we know about building robots, written to be read. Hover a drawing to see it move.',
    introTouch: 'What we know about building robots, written to be read.',
    start: 'Start here',
    parts: 'Mechanisms',
    others: 'Learning from others',
    minutes: (n: number) => `${n} min read`,
    all: 'All articles',
    contents: 'In this article',
    then: 'Read next',
    draft: 'Written by Claude from our notes, CAD and other teams’ videos and build logs. Nobody on the mechanical team has approved it yet, so ask before you trust a number.',
    team: 'Written by our team. Claude put it in order and translated it to English.',
    ticked: 'Ready to show a mentor.',
    clear: 'Clear',
    loading: 'Opening the article',
    gone: 'This article could not be opened. Check that you are signed in and online, then reload.',
    soon: 'There is no article here.',
    lang: 'Language',
    bigger: 'Bigger picture',
    no3d: 'This browser can’t show the 3D drawing.',
    rig: 'How the belt runs',
    cascade: 'Cascade',
    continuous: 'Continuous',
    cascadeLine: 'Both parts rise together. The motors move 700 mm of belt but pull hard: the carriage counts twice.',
    continuousLine: 'The light carriage goes first, then takes the stage along. Less pull, but 1400 mm of belt to move.',
    dragLift: 'Drag the carriage up and down. Drag beside it to turn the drawing.',
    lift: 'Carriage height',
    pull: 'Motors pull',
    liftNote: 'Example: carriage 5 kg, stage 4 kg, no friction.',
    ratio: 'Gear ratio',
    run: 'Run',
    time: 'Time',
    push: 'Push',
    runNote: 'Our 2026 intake: 5.9 kg, 318 mm, one X60 at 40 A.',
    load: 'Load on the arm',
    oneSide: 'Held on one side',
    bothSides: 'Held on both sides',
    support: 'How the motor pulley is held',
    skipped: 'teeth skipped',
    skipped1: 'tooth skipped',
    skipLine: 'Add load. The shaft bends towards the arm, the lower side of the belt goes loose, and it starts jumping teeth.',
    holdLine: 'Same belt, same load. The shaft can’t bend, so the belt stays tight.',
    skipNote: 'This shows the idea. It is not a calculation, and the bend is drawn bigger than real.',
    kg: 'kg',
    mm: 'mm',
    n: 'N',
    s: 's',
  },
  he: {
    dir: 'rtl' as const,
    title: 'המדריך',
    intro: 'מה שאנחנו יודעים על בניית רובוטים, כתוב כדי שיקראו אותו. עוברים עם העכבר על ציור כדי לראות אותו זז.',
    introTouch: 'מה שאנחנו יודעים על בניית רובוטים, כתוב כדי שיקראו אותו.',
    start: 'מתחילים כאן',
    parts: 'מכלולים',
    others: 'ללמוד מאחרים',
    minutes: (n: number) => `${n} דקות קריאה`,
    all: 'כל הכתבות',
    contents: 'בכתבה הזאת',
    then: 'הכתבה הבאה',
    draft: 'נכתב על ידי Claude מתוך הסיכומים וה-CAD שלנו, ומסרטונים ויומני בנייה של קבוצות אחרות. אף אחד מהצוות המכני עוד לא אישר את זה, אז שואלים לפני שסומכים על מספר.',
    team: 'נכתב על ידי הצוות שלנו. Claude סידר את הטקסט ותרגם אותו לאנגלית.',
    ticked: 'אפשר להראות למנטור.',
    clear: 'ניקוי',
    loading: 'פותחים את הכתבה',
    gone: 'אי אפשר לפתוח את הכתבה. בודקים שמחוברים לחשבון ולאינטרנט, וטוענים מחדש.',
    soon: 'אין כאן כתבה.',
    lang: 'שפה',
    bigger: 'תמונה מוגדלת',
    no3d: 'הדפדפן הזה לא יכול להציג את הציור.',
    rig: 'איך הרצועה עוברת',
    cascade: 'קסקדה',
    continuous: 'Continuous',
    cascadeLine: 'שני החלקים עולים ביחד. המנועים מזיזים 700 מ"מ של רצועה אבל מושכים חזק: הגררה נחשבת פעמיים.',
    continuousLine: 'הגררה הקלה עולה ראשונה, ואז לוקחת איתה את השלב. פחות כוח, אבל 1400 מ"מ של רצועה.',
    dragLift: 'גוררים את הגררה למעלה ולמטה. גוררים לידה כדי לסובב את הציור.',
    lift: 'גובה הגררה',
    pull: 'המנועים מושכים',
    liftNote: 'דוגמה: גררה 5 ק"ג, שלב 4 ק"ג, בלי חיכוך.',
    ratio: 'יחס העברה',
    run: 'הפעלה',
    time: 'זמן',
    push: 'דחיפה',
    runNote: 'האיסוף שלנו מ-2026: 5.9 ק"ג, 318 מ"מ, X60 אחד ב-40 אמפר.',
    load: 'עומס על הזרוע',
    oneSide: 'מוחזק מצד אחד',
    bothSides: 'מוחזק משני הצדדים',
    support: 'איך גלגלת המנוע מוחזקת',
    skipped: 'שיניים דולגו',
    skipped1: 'שן דולגה',
    skipLine: 'מוסיפים עומס. הציר מתכופף לכיוון הזרוע, הצד התחתון של הרצועה נהיה רפוי, והיא מתחילה לקפוץ שיניים.',
    holdLine: 'אותה רצועה, אותו עומס. הציר לא יכול להתכופף, אז הרצועה נשארת מתוחה.',
    skipNote: 'זה מראה את הרעיון. זה לא חישוב, והכיפוף מצויר גדול מהמציאות.',
    kg: 'ק"ג',
    mm: 'מ"מ',
    n: 'ניוטון',
    s: 'שנ\'',
  },
}
export type Words = (typeof WORDS)['en'] | (typeof WORDS)['he']
