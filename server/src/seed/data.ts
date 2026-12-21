export interface SeedTeam {
  id: string;
  name: string;
  short: string;
  color: string;
  city: string;
  players: [name: string, role: 'bat' | 'wk' | 'ar' | 'bowl', style?: string][];
}

export const TEAMS: SeedTeam[] = [
  {
    id: 'mum', name: 'Mumbai Monsoons', short: 'MUM', color: '#2F7BFF', city: 'Mumbai',
    players: [
      ['Aarav Deshmukh', 'bat'], ['Rohan Kulkarni', 'bat'], ['Siddharth Pawar', 'bat'],
      ['Kabir Naik', 'wk'], ['Vihaan Joshi', 'ar', 'Right-arm medium'], ['Arjun Mhatre', 'bat'],
      ['Tanmay Shinde', 'ar', 'Left-arm orthodox'], ['Omkar Rane', 'bowl', 'Right-arm fast'],
      ['Yash Patil', 'bowl', 'Right-arm fast-medium'], ['Ishaan Chavan', 'bowl', 'Off-spin'],
      ['Neil Fernandes', 'bowl', 'Left-arm fast'],
    ],
  },
  {
    id: 'che', name: 'Chennai Cyclones', short: 'CHE', color: '#F5A623', city: 'Chennai',
    players: [
      ['Karthik Subramani', 'bat'], ['Surya Narayanan', 'bat'], ['Dhruv Iyer', 'bat'],
      ['Hari Prakash', 'wk'], ['Vikram Rajan', 'ar', 'Right-arm medium'], ['Aditya Murali', 'bat'],
      ['Ganesh Pillai', 'ar', 'Leg-spin'], ['Rishi Balaji', 'bowl', 'Right-arm fast'],
      ['Naveen Chandran', 'bowl', 'Left-arm fast-medium'], ['Pranav Raghavan', 'bowl', 'Off-spin'],
      ['Sai Krishnan', 'bowl', 'Right-arm fast-medium'],
    ],
  },
  {
    id: 'jai', name: 'Jaipur Jaguars', short: 'JAI', color: '#E8478B', city: 'Jaipur',
    players: [
      ['Devansh Rathore', 'bat'], ['Kunal Shekhawat', 'bat'], ['Mohit Chauhan', 'bat'],
      ['Lakshya Bhati', 'wk'], ['Ayaan Khandelwal', 'ar', 'Right-arm medium'], ['Pratham Meena', 'bat'],
      ['Harsh Solanki', 'ar', 'Left-arm orthodox'], ['Veer Rawat', 'bowl', 'Right-arm fast'],
      ['Aman Gurjar', 'bowl', 'Right-arm fast-medium'], ['Rudra Singhania', 'bowl', 'Leg-spin'],
      ['Chirag Tanwar', 'bowl', 'Left-arm fast'],
    ],
  },
  {
    id: 'kol', name: 'Kolkata Kestrels', short: 'KOL', color: '#8B5CF6', city: 'Kolkata',
    players: [
      ['Abhik Banerjee', 'bat'], ['Soumya Chatterjee', 'bat'], ['Debjit Mukherjee', 'bat'],
      ['Rittik Sen', 'wk'], ['Arnab Dutta', 'ar', 'Right-arm medium'], ['Subho Ghosh', 'bat'],
      ['Tirtha Bose', 'ar', 'Off-spin'], ['Anirban Das', 'bowl', 'Right-arm fast'],
      ['Joy Mondal', 'bowl', 'Left-arm fast-medium'], ['Sayan Roy', 'bowl', 'Right-arm fast-medium'],
      ['Prasun Haldar', 'bowl', 'Left-arm orthodox'],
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
  { id: 'demo', teamA: 'mum', teamB: 'che', status: 'live', title: 'Krikbuzz Premier League · Match 7', venue: 'Monsoon Arena, Mumbai', startsInHours: 0 },
  { id: 'kpl-5', teamA: 'jai', teamB: 'kol', status: 'completed', title: 'Krikbuzz Premier League · Match 5', venue: 'Pink City Ground, Jaipur', startsInHours: -26 },
  { id: 'kpl-6', teamA: 'che', teamB: 'jai', status: 'completed', title: 'Krikbuzz Premier League · Match 6', venue: 'Marina Park, Chennai', startsInHours: -50 },
  { id: 'kpl-8', teamA: 'mum', teamB: 'kol', status: 'upcoming', title: 'Krikbuzz Premier League · Match 8', venue: 'Monsoon Arena, Mumbai', startsInHours: 3 },
  { id: 'kpl-9', teamA: 'kol', teamB: 'che', status: 'upcoming', title: 'Krikbuzz Premier League · Match 9', venue: 'Riverside Oval, Kolkata', startsInHours: 27 },
];
