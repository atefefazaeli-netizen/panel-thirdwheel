// The owner's Release 1 content guide (PRD v0.15): 16 templates, by its names and in its order,
// each pointing at the API's template key(s). Only names, order, the one-line "what" and which
// variant a choice opens live here; every field, count and rule still comes from
// GET admin/content/limits.

export type GuideGroup = 'quiz' | 'game' | 'play' | 'do';

export interface GuideVariant {
  /** The button: "Light", "Spicy", "Swipe to choose"… */
  label: string;
  /** The API template key (`TemplateLimits.template`). */
  template: string;
  skin?: 'light' | 'spicy';
  /** A template with more than one way to play (owner, 2 Dec): the name of this one. */
  variant?: string;
}

export interface GuideTemplate {
  n: number;
  name: string;
  group: GuideGroup;
  what: string;
  variants: GuideVariant[];
  /** Variants that only existing items play, or why there is nothing to enter. */
  note?: string;
}

const skins = (template: string): GuideVariant[] => [
  { label: 'Light', template, skin: 'light' },
  { label: 'Spicy', template, skin: 'spicy' },
];

export const GUIDE_TEMPLATES: readonly GuideTemplate[] = [
  {
    n: 1,
    name: 'Pick one',
    group: 'quiz',
    what: 'A question with numbered written options. “Something else” lets the player type their own.',
    variants: skins('pick-one'),
  },
  {
    n: 2,
    name: 'Fill the blank',
    group: 'quiz',
    what: 'A sentence with one blank: Always, Usually, Sometimes, Rarely or Never drops in.',
    variants: [{ label: 'Use this template', template: 'fill-the-blank' }],
  },
  {
    n: 3,
    name: 'Hold the heart',
    group: 'quiz',
    what: 'A statement you react to from No to Absolutely. Not for sensitive questions.',
    variants: skins('hold-the-heart'),
  },
  {
    n: 4,
    name: 'You or Me',
    group: 'quiz',
    what: 'The answer is one of you: Sara, Alex, Both or Neither.',
    variants: [
      { label: 'Light (Swipe to choose)', template: 'swipe-to-choose' },
      { label: 'Spicy (Spin the bottle)', template: 'spin-the-bottle' },
    ],
  },
  {
    n: 5,
    name: 'Never have I ever',
    group: 'quiz',
    what: 'A statement answered I have or Never.',
    variants: skins('never-have-i-ever'),
  },
  {
    n: 6,
    name: 'Open answer',
    group: 'quiz',
    what: 'A question answered in your own words, typed or by voice. Side by side, or Partner picks: each writes their answers and the partner picks one.',
    variants: [
      ...skins('open-answer').map((v) => ({ ...v, variant: 'Side by side' })),
      { label: 'Light', template: 'partner-picks', skin: 'light', variant: 'Partner picks' },
      { label: 'Spicy', template: 'partner-picks', skin: 'spicy', variant: 'Partner picks' },
    ],
  },
  {
    n: 7,
    name: 'Card deck',
    group: 'game',
    what: 'Pick a Card: rounds of face-down cards, pick one and both answer it out loud. Act It Out: act the word, your partner guesses.',
    // Owner, 3 Dec: both ways to play have a Spicy look (app f87def33); only the look changes.
    variants: [
      ...skins('pick-a-card').map((v) => ({ ...v, variant: 'Pick a Card' })),
      ...skins('act-it-out').map((v) => ({ ...v, variant: 'Act It Out' })),
    ],
  },
  {
    n: 8,
    name: 'Scratch',
    group: 'game',
    what: 'Scratch the foil to reveal one small dare you both do now.',
    variants: [{ label: 'Use this template', template: 'scratch-and-do' }],
  },
  {
    n: 9,
    name: 'Spin wheel',
    group: 'game',
    what: 'Spin and do what the slice says: 3 to 8 slices.',
    variants: [{ label: 'Use this template', template: 'spin-and-play' }],
  },
  {
    n: 10,
    name: 'Slots',
    group: 'game',
    what: 'Three reels combine a move, a place and a duration.',
    // Owner, 3 Dec: a Spicy look (app f87def33); only the look changes.
    variants: skins('date-slots'),
  },
  {
    n: 11,
    name: 'Timer challenge',
    group: 'game',
    what: 'Beat the Clock: one challenge a round, each with its own rule, target and seconds.',
    variants: [{ label: 'Use this template', template: 'beat-the-clock' }],
  },
  {
    n: 12,
    name: 'Draw & guess',
    group: 'game',
    what: 'One draws a word in 60 seconds, the other guesses it.',
    variants: [{ label: 'Use this template', template: 'draw-it' }],
  },
  {
    n: 13,
    name: 'Rock paper scissors',
    group: 'game',
    what: 'Pick in secret, reveal; the round winner writes the loser’s dare. No dare list.',
    variants: [{ label: 'Use this template', template: 'rock-paper-scissors' }],
  },
  {
    n: 14,
    name: 'Shelf log',
    group: 'play',
    what: 'A real board game played off the phone; the app keeps the score.',
    variants: [],
    note: 'Nothing to enter: couples add their own games, and the defaults (Backgammon, Chess) are built into the app.',
  },
  {
    n: 15,
    name: 'Cook together',
    group: 'do',
    what: 'A recipe the app walks you through step by step.',
    variants: [{ label: 'Use this template', template: 'cook-together' }],
  },
  {
    n: 16,
    name: 'Outdoor',
    group: 'do',
    what: 'Something you go and do once outside the app: a venue or a free place.',
    variants: [{ label: 'Use this template', template: 'outdoor' }],
  },
];

export const GUIDE_GROUP_LABEL: Record<GuideGroup, string> = { quiz: 'Quiz', game: 'Games', play: 'Play', do: 'Do' };
