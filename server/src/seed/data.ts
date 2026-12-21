export interface SeedTeam {
  id: string;
  name: string;
  short: string;
  color: string;
  city: string;
  players: [name: string, role: 'bat' | 'wk' | 'ar' | 'bowl', style?: string][];
}

/**
 * Teams use real national colours and flags so fans recognise them at a glance. Player names are playful
 * respellings of well-known stars (never the exact names) and every score here is simulated. Ids are internal and stable.
 */
export const TEAMS: SeedTeam[] = [
  {
    id: 'mum', name: 'India', short: 'IND', color: '#1E6BFF', city: 'India',
    players: [
      ['Rohit Sharman', 'bat'], ['Shubhman Gil', 'bat'], ['Virat Kohlie', 'bat'],
      ['Rishab Punt', 'wk'], ['Hardik Pandey', 'ar', 'Right-arm fast-medium'], ['Suryakumar Yadhav', 'bat'],
      ['Ravindra Jadhav', 'ar', 'Left-arm orthodox'], ['Kuldeep Yadhu', 'bowl', 'Left-arm wrist-spin'],
      ['Mohd. Shamee', 'bowl', 'Right-arm fast'], ['Jaspreet Bumra', 'bowl', 'Right-arm fast'],
      ['Mohd. Sirraj', 'bowl', 'Right-arm fast-medium'],
    ],
  },
  {
    id: 'che', name: 'Australia', short: 'AUS', color: '#F2B705', city: 'Australia',
    players: [
      ['David Warnor', 'bat'], ['Travis Heed', 'bat'], ['Mitch Marsch', 'ar', 'Right-arm medium'],
      ['Steve Smyth', 'bat'], ['Marnus Labushane', 'bat'], ['Glen Maxwel', 'ar', 'Off-spin'],
      ['Alex Carrey', 'wk'], ['Pat Cummings', 'bowl', 'Right-arm fast'],
      ['Mitchel Stark', 'bowl', 'Left-arm fast'], ['Adam Zampah', 'bowl', 'Leg-spin'],
      ['Josh Hazelwood', 'bowl', 'Right-arm fast-medium'],
    ],
  },
  {
    id: 'jai', name: 'England', short: 'ENG', color: '#D7263D', city: 'England',
    players: [
      ['Jos Butlar', 'wk'], ['Phil Saltt', 'bat'], ['Joe Rute', 'bat'],
      ['Harry Brooke', 'bat'], ['Ben Stoakes', 'ar', 'Right-arm fast-medium'], ['Moeen Alee', 'ar', 'Off-spin'],
      ['Liam Livingstoun', 'bat'], ['Sam Curren', 'ar', 'Left-arm fast-medium'],
      ['Jofra Archar', 'bowl', 'Right-arm fast'], ['Adil Rasheed', 'bowl', 'Leg-spin'],
      ['Mark Woodd', 'bowl', 'Right-arm fast'],
    ],
  },
  {
    id: 'kol', name: 'New Zealand', short: 'NZL', color: '#1B1B1F', city: 'New Zealand',
    players: [
      ['Devon Conwai', 'wk'], ['Kane Williamsun', 'bat'], ['Rachin Ravindre', 'bat'],
      ['Daryl Mitchel', 'bat'], ['Glenn Phillipps', 'bat'], ['Jimmy Neeshum', 'ar', 'Right-arm medium'],
      ['Mitchell Santnar', 'ar', 'Left-arm orthodox'], ['Tim Southy', 'bowl', 'Right-arm fast-medium'],
      ['Trent Boalt', 'bowl', 'Left-arm fast'], ['Lockie Fergusen', 'bowl', 'Right-arm fast'],
      ['Matt Henri', 'bowl', 'Right-arm fast-medium'],
    ],
  },
];

export interface SeedMatch {
  id: string;
  teamA: string;
  teamB: string;
  status: 'upcoming' | 'live' | 'completed';
  title: string;
  venue: string;
  /** hours from seed time (negative = past) */
  startsInHours: number;
}

export const MATCHES: SeedMatch[] = [
  { id: 'demo', teamA: 'mum', teamB: 'che', status: 'live', title: 'Krikbuzz Cup · Match 7', venue: 'Wankhade-style Oval, Mumbai', startsInHours: 0 },
  { id: 'kpl-5', teamA: 'jai', teamB: 'kol', status: 'completed', title: 'Krikbuzz Cup · Match 5', venue: 'Lord\'s-style Ground, London', startsInHours: -26 },
  { id: 'kpl-6', teamA: 'che', teamB: 'jai', status: 'completed', title: 'Krikbuzz Cup · Match 6', venue: 'MCG-style Stadium, Melbourne', startsInHours: -50 },
  { id: 'kpl-8', teamA: 'mum', teamB: 'kol', status: 'upcoming', title: 'Krikbuzz Cup · Match 8', venue: 'Eden-style Gardens, Kolkata', startsInHours: 3 },
  { id: 'kpl-9', teamA: 'kol', teamB: 'che', status: 'upcoming', title: 'Krikbuzz Cup · Match 9', venue: 'Hagley-style Oval, Christchurch', startsInHours: 27 },
];
