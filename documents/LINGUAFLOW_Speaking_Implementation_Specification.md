# LINGUAFLOW --- Speaking Module Implementation Specification

**Version:** 1.0\
**Date:** 2026-12-21\
**Status:** Proposed --- audit the actual repository before
implementation.

## 1. Executive summary

Speaking is a daily English-speaking practice module. Its learning loop
is:

**Learn vocabulary → Speak → Receive feedback → Review mistakes → Speak
again.**

It combines: 1. Daily topic recommendations and goals. 2. Topic library
and topic detail. 3. AI voice conversation. 4. Transcript and audio
replay. 5. Evidence-based feedback. 6. Retry and review. 7. Progress
analytics. 8. Integration with Word Atlas vocabulary senses and
application outcomes.

### Product principles

-   Feedback must be grounded in the learner's actual audio/transcript.
-   IELTS-style scores are practice estimates, never official IELTS
    scores.
-   Pronunciation analysis requires audio or a validated
    speech-assessment service. Transcript-only analysis cannot establish
    pronunciation quality.
-   Vocabulary usage must be checked against the intended `sense_id`;
    surface-word matching is insufficient.
-   Do not modify existing SRS, taxonomy, vocabulary identity, or Garden
    projection semantics without explicit approval.
-   Isolate provider-specific code behind adapters.
-   Define audio consent, retention, deletion, and third-party
    processing clearly.

## 2. Goals and non-goals

### Goals

-   Make it easy to complete a useful daily speaking session.
-   Support general conversation, guided topics, role-play, and IELTS
    practice.
-   Support microphone-based user speech and spoken AI responses.
-   Persist sessions, turns, transcripts, optional audio references, and
    feedback.
-   Provide actionable feedback with evidence from the learner's
    response.
-   Track consistency and skill trends.
-   Reuse existing vocabulary and taxonomy data.

### Non-goals for MVP

-   Official IELTS certification or guaranteed band prediction.
-   Human tutor marketplace or peer-to-peer calling.
-   Public social feed or competitive leaderboard.
-   Training a custom speech model from scratch.
-   Full phoneme-level pronunciation diagnosis unless a validated
    provider is selected.

### Success metrics

**Usage:** active speaking learners, sessions started/completed, median
duration, abandonment rate, voice connection success,
time-to-first-audio, feedback completion rate.

**Learning indicators:** recurring error rate, changes across comparable
rubric assessments, correct use of target senses, retry completion,
learner confidence.

Do not treat minutes practiced or a higher AI score alone as proof of
learning improvement.

## 3. User journeys

### Daily practice

1.  Open Speaking.
2.  View today's recommended topic, level, objective, and duration.
3.  Start the session and review the microphone check.
4.  AI asks a question.
5.  Learner answers by voice.
6.  Speech is transcribed and passed to the conversation engine.
7.  AI asks a relevant follow-up and responds with audio.
8.  Learner can request a hint, repeat the question, pause, or end.
9.  System finalizes transcript and queues evaluation.
10. Learner reviews feedback and retries selected questions.

### Other journeys

-   Browse/filter topics and start one.
-   Practice IELTS Part 1, Part 2, Part 3, or a full mock.
-   Enter a role-play scenario.
-   Review previous sessions and recordings.
-   Review progress and recurring weaknesses.
-   Practice selected vocabulary senses in spoken context.

## 4. Feature inventory and priorities

Priority: **P0** required for MVP; **P1** important follow-up; **P2**
optional.

  -------------------------------------------------------------------------------
  Feature               Description                                      Priority
  --------------------- ---------------------------- ----------------------------
  Speaking dashboard    Daily recommendation, goal,                            P0
                        streak, recent session       

  Daily topic           Recommended topic with                                 P0
                        objective and duration       

  Topic library         Browse/search/filter curated                           P0
                        topics                       

  Topic detail          Level, prompts, vocabulary,                            P0
                        mode, duration               

  Voice conversation    Learner speaks; AI listens                             P0
                        and replies with audio       

  Voice controls        Mute, replay, pause/resume,                            P0
                        end, connection state        

  Transcript            Turn-by-turn conversation                              P0
                        text                         

  Session summary       Duration, questions,                                   P0
                        completion state             

  Basic feedback        Transcript-grounded                                    P0
                        grammar/vocabulary/fluency   
                        feedback                     

  Session history       List and detail of completed                           P0
                        sessions                     

  Tutor personas        Friendly, patient,                                     P1
                        examiner-style               

  Follow-up questions   Context-aware AI questions                             P1

  Smart hints           Ideas, structures,                                     P1
                        vocabulary when learner is   
                        stuck                        

  IELTS practice        Part 1/2/3 and full mock                               P1

  Pronunciation         Audio-based pronunciation                              P1
  assessment            feedback                     

  Audio replay by turn  Replay learner and AI turns                            P1

  Retry/shadowing       Re-answer or repeat a model                            P1
                        answer                       

  Weakness tracking     Track recurring error                                  P1
                        patterns                     

  Vocabulary            Target senses and evaluate                             P1
  integration           contextual usage             

  Progress analytics    Trends by criterion and                                P1
                        practice activity            

  Role-play/debate      Simulated real-life or                                 P1
                        argumentative situations     

  Custom topics         User-defined topic/prompt                              P2

  Compare recordings    Compare attempts for the                               P2
                        same prompt                  

  Community challenges  Shared goals and social                                P2
                        practice                     
  -------------------------------------------------------------------------------

**MVP boundary:** prove one complete learning loop before implementing
all personas, IELTS mock tests, detailed pronunciation metrics,
gamification, and analytics.

## 5. Information architecture and screens

Recommended navigation: 1. **Home:** today's topic, start CTA, goal,
streak, recent session, suggested review. 2. **Topics:** categories,
search, filters, topic cards and detail. 3. **Practice:** briefing,
microphone check, live conversation, completion. 4. **My Sessions:**
history, transcript, audio, feedback, retry. 5. **Progress:** minutes,
completed sessions, rubric trends, recurring errors, vocabulary
evidence.

### Topic filters

-   Category: Daily Life, Education, Technology, Work, Travel,
    Environment, Society, Culture, Health, Abstract.
-   Level: reuse the product's existing CEFR/IELTS representation.
-   Mode: General, IELTS, Role-play, Debate.
-   Duration: 3--5, 5--10, 10--15, 15+ minutes.
-   Status: New, In progress, Completed, Revisit.

Reuse existing taxonomy if suitable; do not create a conflicting second
taxonomy.

### Topic detail

Show title, description, learning objective, difficulty, duration, mode,
prompts, optional target vocabulary linked to exact senses, and Start
action.

### Live conversation states

`connecting`, `ready`, `user_listening`, `user_speaking`, `processing`,
`ai_speaking`, `paused`, `reconnecting`, `completed`, `error`.

Required controls: microphone status, mute, repeat question, hint,
pause/resume, end, connection state, optional transcript toggle.

Keep the live screen focused. The learner must always understand whether
the system is listening, processing, or speaking.

## 6. Topic content model

A topic should be content-driven, not hard-coded into UI.

``` ts
type SpeakingTopic = {
  id: string;
  slug: string;
  title: string;
  description: string;
  categoryId: string;
  levelMin?: string;
  levelMax?: string;
  estimatedMinutes: number;
  mode: "general" | "ielts" | "roleplay" | "debate";
  objectives: string[];
  prompts: SpeakingPrompt[];
  targetSenseIds?: string[];
  isPublished: boolean;
  contentVersion: string;
};

type SpeakingPrompt = {
  id: string;
  topicId: string;
  order: number;
  promptText: string;
  promptType: "warmup" | "main" | "follow_up" | "cue_card" | "discussion";
  expectedResponseSeconds?: number;
  hintOptions?: string[];
  targetSenseIds?: string[];
};
```

This is a logical proposal, not a claim about the existing database.
Adapt it to the repository's conventions.

### Initial content requirements

-   Curate 30--50 starter topics.
-   Each topic has 4--8 primary prompts or a defined conversation plan.
-   Add level guidance and expected duration.
-   Avoid culturally narrow assumptions.
-   Version topic content so historical reports remain interpretable.
-   Validate target vocabulary against existing `sense_id` values.

## 7. Voice and AI architecture

Two architectures should be benchmarked.

### Option A --- Realtime speech-to-speech

Browser streams audio to a realtime voice model/provider. The model
handles audio understanding and spoken responses; the application
controls session setup, instructions, and persistence.

**Advantages:** natural timing, potential low latency,
interruption/barge-in support, fewer separately orchestrated live
components.

**Trade-offs:** provider-specific events, audio-based cost, provider
capability constraints, and possible need for a separate
transcript/evaluation pipeline.

### Option B --- Chained STT → LLM → TTS

``` text
Microphone → Speech-to-Text → Conversation LLM → Text-to-Speech → Audio
```

**Advantages:** transcript is first-class, stages are
inspectable/testable, components can be replaced independently, easier
separation of conversation and assessment.

**Trade-offs:** latency accumulates across stages; buffering, turn
detection, interruption, and orchestration require deliberate
implementation.

### Recommendation

Build a provider abstraction and run a technical spike before choosing.
Test both approaches with the same 10--15 prompts and representative
learner recordings. Compare transcript quality, turn-taking, latency,
cost, language support, privacy, and regional availability. Select one
live architecture for MVP; do not build two complete production
pipelines simultaneously.

### Provider candidates

These are candidates, not mandatory dependencies. Verify current
availability, supported regions/languages, terms, account limits, and
prices before production.

  -----------------------------------------------------------------------
  Capability              Candidate               Evaluate for
  ----------------------- ----------------------- -----------------------
  Realtime                OpenAI Realtime API     Browser voice flow,
  speech-to-speech                                natural conversation,
                                                  interruption

  STT                     OpenAI transcription    Recorded audio or
                                                  committed-turn
                                                  transcription

  STT / voice agent       Deepgram                Streaming
                                                  transcription, turn
                                                  detection, managed
                                                  voice agent

  TTS                     ElevenLabs              Expressive voices and
                                                  voice variety

  TTS                     Google Cloud            Managed synthesis and
                          Text-to-Speech          voice controls

  Browser audio           WebRTC / Web Audio APIs Browser microphone and
                                                  low-latency media
                                                  transport

  Evaluation              Existing approved LLM   Structured feedback
                          provider                
  -----------------------------------------------------------------------

Official resources: - OpenAI Realtime API:
https://developers.openai.com/api/docs/guides/realtime - OpenAI
transcription:
https://developers.openai.com/api/docs/guides/transcription - OpenAI
voice latency/cost:
https://developers.openai.com/api/docs/guides/voice-latency-cost -
OpenAI pricing: https://developers.openai.com/api/docs/pricing -
Deepgram Voice Agent: https://deepgram.com/product/voice-agents -
Deepgram pricing: https://deepgram.com/pricing - ElevenLabs API pricing:
https://elevenlabs.io/pricing/api - Google Cloud TTS:
https://docs.cloud.google.com/text-to-speech/docs/create-audio

### Provider abstraction

Keep provider SDKs out of UI and domain logic. Define internal
interfaces, adapted to the actual SDK:

``` ts
interface RealtimeVoiceProvider {
  createSession(input: CreateVoiceSessionInput): Promise<VoiceSessionCredentials>;
  endSession(providerSessionId: string): Promise<void>;
}

interface SpeechToTextProvider {
  transcribe(input: AudioAssetReference): Promise<TranscriptResult>;
}

interface TextToSpeechProvider {
  synthesize(input: TTSInput): Promise<AudioAssetReference>;
}

interface SpeakingEvaluationProvider {
  evaluate(input: SpeakingEvaluationInput): Promise<SpeakingEvaluationResult>;
}
```

### Browser requirements

-   Request microphone permission only when user starts.
-   Use HTTPS outside localhost.
-   Handle denied permission, missing/busy devices, device changes, and
    provider disconnect.
-   Clean up microphone tracks and provider sessions on end/unmount.
-   Never expose permanent provider API keys in frontend bundles.
-   Use short-lived, scoped client credentials when supported.
-   Define maximum duration and idle timeout.
-   Test Chrome, Edge, Safari, Android Chrome, and iOS Safari on
    physical devices.

## 8. AI tutor behavior

### Tutor configuration

-   Persona: friendly, patient, examiner, conversation partner.
-   Language and voice/accent where supported.
-   Speaking speed.
-   Correction policy: after each answer, at session end, or on request.
-   Hint policy.
-   Topic, learner level, objective, and time limit.

Map user selections to validated server-side prompt templates. Do not
let UI settings become arbitrary system instructions.

### Conversation rules

-   Ask one clear question at a time.
-   Wait until the learner finishes.
-   Ask relevant follow-ups.
-   Avoid repeating questions without purpose.
-   Match language complexity to learner level.
-   Give short hints when requested or when the learner is stuck.
-   Avoid long lectures during speaking.
-   Do not correct every minor error unless selected mode requires it.
-   Stay within the topic and session time.
-   End naturally.

### Context sent to the model

Include only relevant data: topic/prompt plan, learner level if
available, persona, correction mode, target vocabulary
definitions/senses, recent turns, remaining time, and session state. Do
not send the user's entire account history.

### Example instruction template

``` text
You are an English speaking tutor.

Session:
- Topic: {{topic_title}}
- Learner level: {{learner_level}}
- Mode: {{practice_mode}}
- Persona: {{persona}}
- Objective: {{learning_objective}}

Rules:
1. Speak clearly and naturally at the learner's level.
2. Ask one question at a time.
3. Encourage the learner to produce their own answer.
4. Ask relevant follow-up questions.
5. Never invent learner statements or errors.
6. Do not interrupt to correct minor errors unless requested.
7. If asked for help, give a short hint, not a complete answer.
8. Stay focused on the topic.
9. End politely when the time or prompt plan is complete.
```

Version and test prompt templates. Server-side validation remains
necessary.

## 9. Feedback and assessment

### Separate conversation from evaluation

Do not rely on the live conversation agent as the only evaluator. Run a
separate post-session evaluation using the finalized transcript and
optional audio.

``` text
Completed session
      |
      v
Finalize transcript + audio references
      |
      +--------------------+
      |                    |
      v                    v
Text analysis         Audio assessment
      |                    |
      +----------+---------+
                 |
                 v
        Validate structured result
                 |
                 v
          Persist and display
```

### Four feedback dimensions

1.  **Fluency & Coherence:** relevance, development, coherence,
    repetition, hesitation, ability to sustain an answer.
2.  **Lexical Resource:** range, precision, collocations, word choice,
    repetition, paraphrasing.
3.  **Grammatical Range & Accuracy:** sentence variety, tense,
    agreement, word order, articles, errors affecting clarity.
4.  **Pronunciation:** intelligibility, stress, rhythm, intonation,
    specific sound production only when supported by audio analysis.

### Evidence contract

Every finding should include: - criterion, - priority/severity, -
observation, - evidence turn ID and exact transcript span or audio time
range, - explanation, - suggested correction, - practice tip, -
confidence.

If evidence is unavailable, return no finding. Never fabricate a quote
or timestamp.

### Example structured output

``` json
{
  "overallEstimate": {
    "value": 5.5,
    "label": "Practice estimate",
    "confidence": "medium",
    "limitations": ["Short session; not an official IELTS score."]
  },
  "criteria": [
    {
      "name": "grammatical_range_accuracy",
      "estimate": 5.5,
      "strengths": ["Attempts to explain reasons."],
      "improvements": ["Subject-verb agreement."],
      "evidence": [{
        "turnId": "turn_02",
        "quote": "it help me relax",
        "suggestion": "it helps me relax",
        "explanation": "Third-person singular requires 'helps'."
      }]
    }
  ],
  "pronunciation": {
    "available": false,
    "reason": "No validated audio assessment was run."
  }
}
```

Illustrative only. Validate provider/LLM output against a strict schema
before storing or rendering.

### Pronunciation rule

A transcript cannot establish whether a word was pronounced correctly, a
final consonant was audible, stress was misplaced, or intonation was
natural. For MVP, defer detailed pronunciation scoring or integrate a
validated audio assessment service. Do not generate pronunciation scores
by asking an LLM to read a transcript.

### Score calibration

-   Version rubric prompts.
-   Build a fixed test set across proficiency levels.
-   Compare AI assessments with human-rated samples.
-   Track agreement and systematic bias.
-   Avoid false precision; confidence and evidence are more useful than
    unsupported decimals.

## 10. Word Atlas / vocabulary integration

### Workflow

1.  Select 3--8 target vocabulary senses for a session.
2.  Show optional preparation cards.
3.  Encourage natural use during conversation.
4.  Evaluate use in context.
5.  Show transcript evidence.
6.  Offer retry prompts that create a natural opportunity to use the
    sense.
7.  Send validated application evidence to the existing
    vocabulary/application domain.

### Outcomes

Reuse existing semantics if present: - `used_correctly` -
`used_with_error` - `not_used` - `used_with_alternative`

Do not add duplicate enums if the application domain already owns them.

### Sense-level evidence

Store exact `sense_id`, target word, intended definition, outcome, turn
ID, evidence span, explanation, confidence, and evaluation version.

### Learning-state safeguards

-   One spoken use does not automatically mean mastered.
-   Do not change SRS scheduling unless the existing learning domain
    explicitly defines it.
-   Do not downgrade learning progress because of a speaking mistake.
-   Uncertain evaluation should result in no update or a review-needed
    state.
-   Keep application status independent from learning status.

## 11. Logical data model

**Important:** inspect the current repository, ORM, and database before
migrations. Reuse existing users, vocabulary senses, taxonomy, storage,
and progress entities.

### Core entities

**`speaking_topics`** - `id`, `slug`, `title`, `description`,
`category_id`, `mode` - `level_min`, `level_max`, `estimated_minutes` -
`objectives`, `content_version`, `is_published` - `created_at`,
`updated_at`

**`speaking_prompts`** - `id`, `topic_id`, `prompt_text`, `prompt_type`,
`order_index` - `expected_response_seconds`, `metadata`, `created_at`

**`speaking_sessions`** - `id`, `user_id`, `topic_id` (nullable for free
conversation) - `mode`, `status`, `persona`, `voice_config` -
`started_at`, `ended_at`, `duration_seconds` - `provider`,
`provider_session_id` (only if needed and safe) - `content_version`,
`created_at`

**`speaking_turns`** - `id`, `session_id`, `sequence_number`,
`speaker` - `transcript_text`, `transcript_status` - `started_at`,
`ended_at`, `audio_asset_id`, `prompt_id`, `metadata`

**`speaking_feedback`** - `id`, `session_id`, `rubric_version`,
`overall_estimate` - `confidence`, `summary`, `strengths`,
`improvements` - `evaluation_status`, `created_at`

**`speaking_feedback_items`** - `id`, `feedback_id`, `criterion`,
`priority`, `observation` - `evidence_turn_id`, `evidence_start_offset`,
`evidence_end_offset` - `audio_start_ms`, `audio_end_ms` -
`suggested_correction`, `explanation`, `practice_tip`, `confidence`

**`speaking_audio_assets`** - `id`, `user_id`, `session_id`, `turn_id`,
`storage_key` - `mime_type`, `duration_seconds`, `size_bytes` -
`retention_expires_at`, `created_at`

**`speaking_session_target_senses`** - `session_id`, `sense_id`,
`outcome`, `evidence_turn_id` - `evidence_text`, `explanation`,
`confidence`, `evaluation_version`

### Optional entities

-   `speaking_daily_assignments`
-   `speaking_user_preferences`
-   `speaking_review_items`
-   `speaking_prompt_versions`
-   `speaking_provider_usage`
-   `speaking_user_goals`

### Data constraints

-   Scope every user-owned record to authenticated user.
-   Finalize session and feedback state transactionally where possible.
-   Use idempotency keys for finalization and provider events.
-   Index `(user_id, started_at)`, `(session_id, sequence_number)`, and
    foreign keys.
-   Never store provider secrets in client-readable rows.
-   Do not store raw audio by default unless required and consented.
-   Define retention and deletion for audio and derived assets.

## 12. Proposed API surface

Adapt to the current framework and route conventions. These are proposed
capabilities, not existing routes.

  ------------------------------------------------------------------------------------------
  Method                  Route                                      Purpose
  ----------------------- ------------------------------------------ -----------------------
  GET                     `/api/speaking/dashboard`                  Daily recommendation
                                                                     and activity

  GET                     `/api/speaking/topics`                     Search/filter topics

  GET                     `/api/speaking/topics/:topicId`            Topic detail

  POST                    `/api/speaking/sessions`                   Create session

  POST                    `/api/speaking/sessions/:id/voice-token`   Create short-lived
                                                                     provider credentials

  POST                    `/api/speaking/sessions/:id/turns`         Persist finalized
                                                                     transcript turns if
                                                                     required

  POST                    `/api/speaking/sessions/:id/finalize`      End session and enqueue
                                                                     evaluation

  GET                     `/api/speaking/sessions`                   Session history

  GET                     `/api/speaking/sessions/:id`               Session detail

  GET                     `/api/speaking/sessions/:id/feedback`      Feedback report

  POST                    `/api/speaking/sessions/:id/retry`         Create retry activity

  GET                     `/api/speaking/progress`                   Aggregated progress

  GET/PATCH               `/api/speaking/preferences`                Read/update preferences

  DELETE                  `/api/speaking/audio/:assetId`             Delete audio asset
  ------------------------------------------------------------------------------------------

API requirements: - Authenticate and authorize every user-scoped
endpoint. - Validate request bodies and provider callbacks. - Rate-limit
session creation, voice-token creation, and evaluation. - Use signed
short-lived URLs for audio playback. - Never return provider secrets or
internal prompts. - Represent asynchronous feedback as `queued`,
`processing`, `completed`, or `failed`. - Use stable error codes for UI
recovery.

## 13. Background jobs

Suggested jobs: - `finalize-speaking-session` - `transcribe-audio` -
`evaluate-speaking-session` - `evaluate-target-vocabulary` -
`generate-session-summary` - `delete-expired-audio` -
`aggregate-speaking-progress`

Jobs must be idempotent, retry transient failures with bounded backoff,
and record provider request IDs and usage. Preserve transcript if
evaluation fails; allow evaluation retry without repeating the
conversation.

## 14. Tools, services, and resources

### Development tools

  Tool                            Purpose                                 Requirement
  ------------------------------- --------------------------------------- -------------
  Existing IDE (VS Code/Cursor)   Implementation/debugging                Required
  Git/GitHub                      Version control/review                  Required
  Existing package manager        Dependencies                            Required
  Browser DevTools                WebRTC, microphone, network debugging   Required
  Postman/Bruno/Insomnia          API testing                             Recommended
  Existing unit test framework    Unit/integration tests                  Required
  Playwright                      UI/E2E tests                            Recommended
  Sentry or equivalent            Error monitoring                        Recommended
  PostHog or equivalent           Product analytics                       Optional

Do not introduce duplicate frameworks if the repository already has
equivalents.

### Infrastructure

-   Existing backend, database, and authentication.
-   Object storage if audio replay/assessment is enabled.
-   Background queue/job mechanism for evaluation.
-   Secret manager/deployment secrets.
-   HTTPS, CORS, usage/cost logging.
-   Monitoring for voice failures, latency, and evaluation errors.

### AI and speech services

Minimum voice path: - One realtime speech-to-speech provider **or**
STT + LLM + TTS. - One LLM/evaluation provider. - Audio storage only if
product design requires it. - Optional validated pronunciation
assessment provider.

Do not subscribe to all candidate providers. Benchmark first.

### Content resources

-   30--50 curated topics.
-   4--8 prompts or a conversation plan per topic.
-   Level descriptors.
-   Persona templates.
-   Feedback rubric and JSON schema.
-   Human-reviewed sample recordings.
-   Target-sense mapping.
-   UI copy for microphone permissions, errors, consent, and retention.

### Human review

Recruit learners at different proficiency levels and proficient English
reviewers/teachers to inspect prompt clarity, follow-up relevance,
feedback correctness, score calibration, and pronunciation observations.

## 15. Cost planning

Voice costs depend on architecture and current provider rate cards. Do
not hard-code a cost assumption.

``` text
session_cost =
  realtime_or_stt_cost
  + conversation_llm_cost
  + tts_cost
  + evaluation_llm_cost
  + audio_storage_and_transfer_cost
```

Record provider/model, audio seconds, input/output usage, TTS
characters, evaluation usage, session duration, estimated cost,
currency, and pricing snapshot date.

Controls: - Default session duration (e.g. 5--10 minutes). - Maximum
duration and idle timeout. - Per-user daily usage limits. - Run detailed
evaluation once after session, not after every turn. - Use smaller
models for simple tasks where quality permits. - Alert on abnormal
usage/billing. - Explain limits clearly to users.

## 16. Security, privacy, and safety

-   Explain whether audio is streamed, stored, or sent to third-party
    providers.
-   Obtain consent before storing audio for replay or assessment.
-   Provide deletion and retention expiry.
-   Encrypt transport and use storage/provider encryption where
    available.
-   Keep API keys server-side.
-   Use short-lived scoped tokens and signed audio URLs.
-   Verify ownership on every read/delete.
-   Avoid unnecessary personal data in prompts.
-   Do not use recordings for model training without separate explicit
    consent and appropriate legal basis.
-   Provide report/exit path for inappropriate AI content.
-   Do not ask for sensitive personal information unrelated to practice.

## 17. Error handling and recovery

  -----------------------------------------------------------------------
  Failure                             Expected behavior
  ----------------------------------- -----------------------------------
  Microphone permission denied        Explain how to enable; offer text
                                      fallback if available

  No microphone                       Device troubleshooting

  Provider connection fails           Bounded retry; preserve session
                                      state

  Network drops                       Reconnecting state; do not silently
                                      lose transcript

  Empty STT result                    Ask learner to retry; never invent
                                      content

  TTS fails                           Show AI text and retry audio

  Page refresh/close                  Recover or mark interrupted; clean
                                      provider resources

  Evaluation fails                    Preserve transcript; show retry
                                      evaluation

  Audio upload fails                  Preserve transcript; indicate
                                      replay unavailable

  Session timeout                     Explain and offer resume/restart if
                                      supported
  -----------------------------------------------------------------------

## 18. Accessibility and device support

-   Keyboard-accessible controls and visible focus.
-   Screen-reader labels for microphone/status/actions.
-   Do not use color alone for voice states.
-   Respect reduced-motion preference.
-   Captions/transcript for AI speech.
-   Text fallback if microphone unavailable.
-   Responsive desktop/tablet/mobile layouts and safe-area insets.
-   Test physical iOS and Android devices, including headset switching.

## 19. Testing and acceptance criteria

### Unit tests

-   Topic filters/recommendations.
-   Session state transitions.
-   Transcript ordering.
-   Feedback schema and evidence validation.
-   Sense matching/outcomes.
-   Usage aggregation and retention expiry.

### Integration tests

-   Create session and issue voice credentials.
-   Handle provider events.
-   Persist turns.
-   Finalize idempotently.
-   Queue/complete evaluation.
-   Retrieve feedback.
-   Store/replay/delete audio.
-   Prevent cross-user access.
-   Preserve transcript on provider failure.

### E2E tests

-   Complete short voice conversation.
-   Mute/unmute/end.
-   Recover from network disconnect.
-   Deny microphone permission.
-   Replay question.
-   View feedback.
-   Retry weak answer.
-   Test mobile viewport and physical device.

### Voice quality test set

Include different proficiency levels, accents, speech rates, background
noise, long pauses, hesitations, self-corrections, common grammar
errors, and multiple-sense vocabulary. Human reviewers should compare
STT accuracy, follow-up relevance, latency, feedback evidence, and
pronunciation findings.

### MVP acceptance criteria

-   User can browse and start a topic.
-   User can grant microphone access and complete a voice session.
-   AI asks questions and responds with audio.
-   Microphone/provider resources are cleaned up after end.
-   Transcript persists in correct turn order.
-   Session data is owner-only.
-   Feedback is based on actual evidence and schema-validated.
-   Estimated scores are clearly distinguished from official assessment.
-   Provider failures do not silently discard transcript.
-   API keys are not exposed client-side.
-   Audio consent/retention/deletion are implemented and documented.
-   Tests, type-check, and production build pass.
-   At least one desktop browser and one physical mobile device are
    tested.

## 20. Implementation roadmap

### Phase 0 --- Repository/provider audit

-   Inspect frontend/backend, routing, DB/ORM, auth, storage, queue, AI
    integrations, vocabulary APIs, deployment, HTTPS, and CORS.
-   Identify reusable components and existing data contracts.
-   Benchmark realtime vs chained architecture.
-   Deliver architecture map, reuse-vs-create table, provider
    comparison, and schema plan.

### Phase 1 --- Content and non-voice foundation

-   Topic model and seed content.
-   Topic Library/detail.
-   Dashboard.
-   Session creation/lifecycle.
-   Session history skeleton.
-   Preferences and consent UX.

**Exit:** user can discover a topic and create a valid session.

### Phase 2 --- Voice MVP

-   Provider adapter and server-side session/token creation.
-   Browser microphone/audio output.
-   Voice state machine.
-   Transcript/turn persistence.
-   Pause/end/reconnect/cleanup.
-   Session finalization.

**Exit:** 5--10 minute conversation works on desktop and supported
mobile; transcript is ordered; no leaked microphone tracks/provider
sessions.

### Phase 3 --- Feedback and review

-   Versioned rubric and evaluation schema.
-   Async evaluation job.
-   Feedback UI and evidence-linked corrections.
-   Session replay.
-   Retry selected prompt.

**Exit:** every displayed finding has evidence; evaluation failure does
not destroy session; scores labeled estimates.

### Phase 4 --- Personalization and learning integration

-   Daily recommendations.
-   Target senses and contextual evaluation.
-   Weakness tracking.
-   Progress dashboard.
-   Smart hints and adaptive follow-ups.

**Exit:** recommendations use actual user data; outcomes map to exact
sense IDs and existing semantics.

### Phase 5 --- Advanced practice

-   IELTS Part 1/2/3 and full mock.
-   Role-play/debate.
-   Validated pronunciation assessment.
-   Shadowing and recording comparison.
-   Additional personas and voices.

**Exit:** each mode has distinct rules and assessment; core
reliability/accessibility is preserved.

## 21. Suggested repository organization

Do not impose this structure until the repository audit is complete.

``` text
speaking/
  domain/
    topic.ts
    session.ts
    turn.ts
    feedback.ts
    vocabulary-evidence.ts
  application/
    create-session.ts
    finalize-session.ts
    evaluate-session.ts
    recommend-daily-topic.ts
  providers/
    realtime/
    stt/
    tts/
    evaluation/
  infrastructure/
    repositories/
    storage/
    queue/
    telemetry/
  components/
    speaking-dashboard/
    topic-library/
    topic-detail/
    live-session/
    transcript/
    feedback/
    progress/
  tests/
```

Potential UI components: `DailyTopicCard`, `TopicFilters`, `TopicCard`,
`SessionSetup`, `MicrophoneCheck`, `VoiceSessionPanel`,
`VoiceActivityIndicator`, `ConversationTranscript`, `SessionTimer`,
`SessionSummary`, `SpeakingFeedbackReport`, `CorrectionCard`,
`VocabularyUsageCard`, `RetryPracticeCard`, `SpeakingProgressOverview`.

## 22. Environment variables

Names are illustrative; follow existing project conventions.

``` env
SPEAKING_VOICE_PROVIDER=
SPEAKING_STT_PROVIDER=
SPEAKING_TTS_PROVIDER=
SPEAKING_EVALUATION_PROVIDER=

# Server-only secrets
VOICE_PROVIDER_API_KEY=
STT_PROVIDER_API_KEY=
TTS_PROVIDER_API_KEY=
EVALUATION_PROVIDER_API_KEY=

SPEAKING_DEFAULT_SESSION_MINUTES=10
SPEAKING_MAX_SESSION_MINUTES=20
SPEAKING_DAILY_MINUTES_LIMIT=

SPEAKING_AUDIO_STORAGE_BUCKET=
SPEAKING_AUDIO_RETENTION_DAYS=30

FEATURE_SPEAKING_ENABLED=false
FEATURE_SPEAKING_PRONUNCIATION=false
FEATURE_SPEAKING_VOCABULARY_INTEGRATION=false
```

Never commit secrets. Keep server-only variables out of public frontend
prefixes. Validate required variables at startup and use separate
provider projects for development/staging/production where possible.

## 23. Risks and mitigations

  -----------------------------------------------------------------------
  Risk                    Impact                  Mitigation
  ----------------------- ----------------------- -----------------------
  Realtime latency        Abandonment             Benchmark providers;
                                                  monitor turn latency

  STT errors              Wrong feedback          Test accents/noise;
                                                  preserve audio; allow
                                                  transcript correction

  Feedback hallucination  Loss of trust           Evidence spans, schema
                                                  validation, human
                                                  benchmark

  Unreliable              Misleading guidance     Validated audio
  pronunciation score                             assessment or defer

  Voice cost growth       High operating cost     Duration caps, quotas,
                                                  usage ledger, alerts

  Mobile browser audio    Session failure         Physical-device testing
  limits                                          and fallback UX

  Provider outage         Feature unavailable     Adapter abstraction,
                                                  graceful fallback

  Audio privacy risk      User harm/compliance    Consent, retention,
                          risk                    deletion, least
                                                  privilege

  Wrong vocabulary sense  Incorrect progress      Exact sense ID and
                                                  context evaluation

  Scope creep             Delayed MVP             Phase gates and
                                                  P0/P1/P2 boundary
  -----------------------------------------------------------------------

## 24. Decisions required before implementation

1.  Realtime speech-to-speech or chained STT → LLM → TTS for MVP?
2.  Which provider passes quality, latency, cost, language, and privacy
    tests?
3.  Will raw learner audio be stored? Why and for how long?
4.  Is detailed pronunciation scoring MVP or later?
5.  Which existing CEFR/IELTS level representation should be reused?
6.  Which existing domain/API owns vocabulary application outcomes?
7.  What are default session duration and daily usage limits?
8.  Is IELTS practice MVP or a later mode?

**Recommended default:** MVP = general topic conversation, short
sessions, transcript, evidence-based text feedback, and session history.
Add IELTS modes, pronunciation assessment, adaptive recommendations, and
vocabulary evaluation after the voice loop is reliable.

## 25. Instructions for the coding agent

Before coding: 1. Audit the actual repository; do not assume paths,
frameworks, schemas, or APIs from this document exist. 2. Identify
reusable components, auth, database, storage, queue, AI providers, and
design system. 3. Produce an implementation plan and list schema changes
before editing. 4. Implement only the approved phase. 5. Keep provider
code behind adapters. 6. Never expose provider secrets in the browser.
7. Do not change SRS, vocabulary identity, taxonomy, or Garden
projection semantics. 8. Never invent scores, pronunciation findings,
transcript evidence, or vocabulary outcomes. 9. Add tests for state
transitions, ownership, retries, finalization, and evidence validation.
10. Run lint, type-check, tests, and production build using actual
repository scripts. 11. Report changed files, migrations, environment
variables, provider setup, tests, limitations, and manual validation
still required. 12. Do not claim the integration works until tested with
a configured provider and a real microphone session.

### Definition of done

The module is not complete merely because the UI renders. A real learner
must be able to discover a topic, complete a voice conversation, receive
accurate evidence-based feedback, review the session, and safely return
later to continue practicing.
