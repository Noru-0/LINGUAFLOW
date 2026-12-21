-- ==========================================================
-- LINGUAFLOW Speaking Module PostgreSQL Schema (v1.0)
-- Run against Supabase / PostgreSQL when deploying Speaking
-- ==========================================================

CREATE TABLE IF NOT EXISTS public.speaking_topics (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category_id TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'general',
  level_min TEXT NOT NULL DEFAULT 'B1',
  level_max TEXT NOT NULL DEFAULT 'B2',
  estimated_minutes INTEGER NOT NULL DEFAULT 6,
  objectives_json TEXT NOT NULL DEFAULT '[]',
  content_version TEXT NOT NULL DEFAULT '1.0.0',
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.speaking_topic_prompts (
  id TEXT PRIMARY KEY,
  topic_id TEXT NOT NULL REFERENCES public.speaking_topics(id) ON DELETE CASCADE,
  prompt_text TEXT NOT NULL,
  prompt_type TEXT NOT NULL DEFAULT 'main',
  order_index INTEGER NOT NULL DEFAULT 0,
  expected_response_seconds INTEGER DEFAULT 60,
  metadata_json TEXT DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_speaking_topic_prompts_topic
  ON public.speaking_topic_prompts(topic_id, order_index);

CREATE TABLE IF NOT EXISTS public.speaking_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  topic_id TEXT,
  topic_title TEXT,
  mode TEXT NOT NULL DEFAULT 'general',
  status TEXT NOT NULL DEFAULT 'created',
  persona TEXT NOT NULL DEFAULT 'friendly',
  voice_config_json TEXT NOT NULL DEFAULT '{}',
  started_at TEXT NOT NULL,
  ended_at TEXT,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  provider TEXT NOT NULL DEFAULT 'browser_web_speech',
  provider_session_id TEXT,
  content_version TEXT NOT NULL DEFAULT '1.0.0',
  retry_of_session_id TEXT,
  retry_prompt_text TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_speaking_sessions_user_started
  ON public.speaking_sessions(user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.speaking_turns (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES public.speaking_sessions(id) ON DELETE CASCADE,
  sequence_number INTEGER NOT NULL,
  speaker TEXT NOT NULL,
  transcript_text TEXT NOT NULL,
  transcript_status TEXT NOT NULL DEFAULT 'final',
  started_at TEXT NOT NULL,
  ended_at TEXT,
  audio_asset_id TEXT,
  prompt_id TEXT,
  metadata_json TEXT DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_speaking_turns_session_seq
  ON public.speaking_turns(session_id, sequence_number ASC);

CREATE TABLE IF NOT EXISTS public.speaking_feedback (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE REFERENCES public.speaking_sessions(id) ON DELETE CASCADE,
  rubric_version TEXT NOT NULL,
  overall_estimate DOUBLE PRECISION,
  estimate_label TEXT NOT NULL DEFAULT 'Practice estimate',
  limitations_json TEXT NOT NULL DEFAULT '[]',
  confidence TEXT NOT NULL DEFAULT 'medium',
  summary TEXT NOT NULL,
  strengths_json TEXT NOT NULL DEFAULT '[]',
  improvements_json TEXT NOT NULL DEFAULT '[]',
  criteria_summaries_json TEXT NOT NULL DEFAULT '[]',
  pronunciation_json TEXT NOT NULL DEFAULT '{}',
  evaluation_status TEXT NOT NULL DEFAULT 'completed',
  error_message TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.speaking_feedback_items (
  id TEXT PRIMARY KEY,
  feedback_id TEXT NOT NULL REFERENCES public.speaking_feedback(id) ON DELETE CASCADE,
  criterion TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  observation TEXT NOT NULL,
  evidence_turn_id TEXT NOT NULL,
  quote TEXT NOT NULL,
  evidence_start_offset INTEGER,
  evidence_end_offset INTEGER,
  audio_start_ms INTEGER,
  audio_end_ms INTEGER,
  suggested_correction TEXT NOT NULL,
  explanation TEXT NOT NULL,
  practice_tip TEXT NOT NULL,
  confidence TEXT NOT NULL DEFAULT 'medium'
);

CREATE INDEX IF NOT EXISTS idx_speaking_feedback_items_fb
  ON public.speaking_feedback_items(feedback_id);

CREATE TABLE IF NOT EXISTS public.speaking_session_target_senses (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES public.speaking_sessions(id) ON DELETE CASCADE,
  sense_id TEXT NOT NULL,
  target_word TEXT NOT NULL,
  intended_definition TEXT NOT NULL,
  outcome TEXT NOT NULL DEFAULT 'not_used',
  evidence_turn_id TEXT,
  evidence_text TEXT,
  explanation TEXT,
  confidence TEXT NOT NULL DEFAULT 'low',
  evaluation_version TEXT NOT NULL DEFAULT 'speaking-sense-eval-v1.0.0'
);

CREATE INDEX IF NOT EXISTS idx_speaking_target_senses_session
  ON public.speaking_session_target_senses(session_id);

CREATE TABLE IF NOT EXISTS public.speaking_user_preferences (
  user_id TEXT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  default_persona TEXT NOT NULL DEFAULT 'friendly',
  speaking_speed DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  correction_policy TEXT NOT NULL DEFAULT 'session_end',
  daily_goal_minutes INTEGER NOT NULL DEFAULT 10,
  preferred_level TEXT NOT NULL DEFAULT 'B1',
  audio_storage_consent BOOLEAN NOT NULL DEFAULT FALSE,
  audio_retention_days INTEGER NOT NULL DEFAULT 30,
  show_transcript_default BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.speaking_audio_assets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL REFERENCES public.speaking_sessions(id) ON DELETE CASCADE,
  turn_id TEXT,
  storage_key TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'audio/webm',
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  retention_expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_speaking_audio_user
  ON public.speaking_audio_assets(user_id, session_id);
