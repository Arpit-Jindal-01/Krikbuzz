export interface Migration {
  id: string;
  sql: string;
}

export const migrations: Migration[] = [
  {
    id: '001_init',
    sql: `
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE teams (
  id text PRIMARY KEY,
  name text NOT NULL,
  short text NOT NULL,
  color text NOT NULL,
  city text NOT NULL
);

CREATE TABLE players (
  id serial PRIMARY KEY,
  team_id text NOT NULL REFERENCES teams(id),
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('bat','wk','ar','bowl')),
  batting_order int NOT NULL,
  bowling_style text,
  UNIQUE (team_id, batting_order)
);

CREATE TABLE matches (
  id text PRIMARY KEY,
  team_a text NOT NULL REFERENCES teams(id),
  team_b text NOT NULL REFERENCES teams(id),
  status text NOT NULL CHECK (status IN ('upcoming','live','completed')),
  title text NOT NULL,
  venue text NOT NULL,
  starts_at timestamptz,
  last_seq int NOT NULL DEFAULT 0,
  cycle int NOT NULL DEFAULT 0,
  config jsonb NOT NULL DEFAULT '{"maxOvers":10,"maxWickets":10}'
);

CREATE TABLE balls (
  match_id text NOT NULL REFERENCES matches(id),
  seq int NOT NULL,
  cycle int NOT NULL DEFAULT 0,
  innings smallint NOT NULL,
  over smallint NOT NULL,
  ball_in_over smallint NOT NULL,
  legal boolean NOT NULL,
  batter text NOT NULL,
  non_striker text NOT NULL,
  bowler text NOT NULL,
  runs_bat smallint NOT NULL DEFAULT 0,
  extras smallint NOT NULL DEFAULT 0,
  extra_type text CHECK (extra_type IN ('wide','noball','bye','legbye')),
  wicket_kind text,
  player_out text,
  wicket_fielder text,
  commentary jsonb,
  ts timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq)
);
CREATE INDEX balls_innings_idx ON balls (match_id, cycle, innings, seq);

CREATE TABLE predictions (
  id bigserial PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches(id),
  user_id uuid NOT NULL REFERENCES users(id),
  cycle int NOT NULL DEFAULT 0,
  innings smallint NOT NULL,
  over smallint NOT NULL,
  bucket text NOT NULL CHECK (bucket IN ('0-5','6-10','11+')),
  points int,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, user_id, cycle, innings, over)
);

CREATE TABLE chat_messages (
  id bigserial PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches(id),
  user_id uuid NOT NULL REFERENCES users(id),
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_match_idx ON chat_messages (match_id, id);

CREATE TABLE summaries (
  match_id text NOT NULL REFERENCES matches(id),
  cycle int NOT NULL DEFAULT 0,
  innings smallint NOT NULL,
  highlights jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, cycle, innings)
);
`,
  },
  {
    id: '002_ball_score',
    sql: `ALTER TABLE balls ADD COLUMN score jsonb;`,
  },
  {
    id: '003_push_subscriptions',
    sql: `
CREATE TABLE push_subscriptions (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_user_idx ON push_subscriptions (user_id);
`,
  },
  {
    id: '004_kv',
    sql: `
CREATE TABLE kv (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
  {
    id: '005_fanzone',
    sql: `
ALTER TABLE users ADD COLUMN fav_team text REFERENCES teams(id);
ALTER TABLE chat_messages ADD COLUMN reply_to bigint REFERENCES chat_messages(id);
CREATE INDEX chat_reply_idx ON chat_messages (reply_to);
CREATE TABLE chat_reactions (
  message_id bigint NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('like','fire','wow')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, kind)
);
CREATE INDEX chat_reactions_user_idx ON chat_reactions (user_id);
`,
  },
];
