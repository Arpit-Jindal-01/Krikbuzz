export interface SeedTeam {
  id: string;
  name: string;
  short: string;
  color: string;
  city: string;
  players: [name: string, role: 'bat' | 'wk' | 'ar' | 'bowl', style?: string][];
}

/**
 * Teams and players are real names and national colours. The match itself is a SIMULATION, labelled DEMO DATA in the app:
 * every ball, score and commentary line is generated and none of it is a real event. Ids are internal and stable.
 */
export const TEAMS: SeedTeam[] = [
  {
    id: 'mum', name: 'India', short: 'IND', color: '#1E6BFF', city: 'India',
    players: [
      ['Rohit Sharma', 'bat'], ['Shubman Gill', 'bat'], ['Virat Kohli', 'bat'],
      ['Rishabh Pant', 'wk'], ['Hardik Pandya', 'ar', 'Right-arm fast-medium'], ['Suryakumar Yadav', 'bat'],
      ['Ravindra Jadeja', 'ar', 'Left-arm orthodox'], ['Kuldeep Yadav', 'bowl', 'Left-arm wrist-spin'],
      ['Mohammed Shami', 'bowl', 'Right-arm fast'], ['Jasprit Bumrah', 'bowl', 'Right-arm fast'],
      ['Mohammed Siraj', 'bowl', 'Right-arm fast-medium'],
    ],
  },
  {
    id: 'che', name: 'Australia', short: 'AUS', color: '#F2B705', city: 'Australia',
    players: [
      ['David Warner', 'bat'], ['Travis Head', 'bat'], ['Mitchell Marsh', 'ar', 'Right-arm medium'],
      ['Steve Smith', 'bat'], ['Marnus Labuschagne', 'bat'], ['Glenn Maxwell', 'ar', 'Off-spin'],
      ['Alex Carey', 'wk'], ['Pat Cummins', 'bowl', 'Right-arm fast'],
      ['Mitchell Starc', 'bowl', 'Left-arm fast'], ['Adam Zampa', 'bowl', 'Leg-spin'],
      ['Josh Hazlewood', 'bowl', 'Right-arm fast-medium'],
    ],
  },
  {
    id: 'jai', name: 'England', short: 'ENG', color: '#D7263D', city: 'England',
    players: [
      ['Jos Buttler', 'wk'], ['Phil Salt', 'bat'], ['Joe Root', 'bat'],
      ['Harry Brook', 'bat'], ['Ben Stokes', 'ar', 'Right-arm fast-medium'], ['Moeen Ali', 'ar', 'Off-spin'],
      ['Liam Livingstone', 'bat'], ['Sam Curran', 'ar', 'Left-arm fast-medium'],
      ['Jofra Archer', 'bowl', 'Right-arm fast'], ['Adil Rashid', 'bowl', 'Leg-spin'],
      ['Mark Wood', 'bowl', 'Right-arm fast'],
    ],
  },
  {
    id: 'kol', name: 'New Zealand', short: 'NZL', color: '#1B1B1F', city: 'New Zealand',
    players: [
      ['Devon Conway', 'wk'], ['Kane Williamson', 'bat'], ['Rachin Ravindra', 'bat'],
      ['Daryl Mitchell', 'bat'], ['Glenn Phillips', 'bat'], ['Jimmy Neesham', 'ar', 'Right-arm medium'],
      ['Mitchell Santner', 'ar', 'Left-arm orthodox'], ['Tim Southee', 'bowl', 'Right-arm fast-medium'],
      ['Trent Boult', 'bowl', 'Left-arm fast'], ['Lockie Ferguson', 'bowl', 'Right-arm fast'],
      ['Matt Henry', 'bowl', 'Right-arm fast-medium'],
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
