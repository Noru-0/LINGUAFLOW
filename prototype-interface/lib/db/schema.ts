import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core'

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  role: text('role').default('user'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const decks = sqliteTable('decks', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description'),
  isPublic: integer('is_public', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const cards = sqliteTable('cards', {
  id: text('id').primaryKey(),
  deckId: text('deck_id').notNull().references(() => decks.id, { onDelete: 'cascade' }),
  term: text('term').notNull(),
  vietnameseDefinition: text('vietnamese_definition').notNull(),
  phonetic: text('phonetic'),
  partOfSpeech: text('part_of_speech'),
  exampleSentence: text('example_sentence'),
  collocationsJson: text('collocations_json').default('[]'),
  englishMeaning: text('english_meaning'),
  cefrLevel: text('cefr_level'),
  audioUrl: text('audio_url'),
  imageUrl: text('image_url'),
  allDefinitionsJson: text('all_definitions_json'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const cardSrsStates = sqliteTable('card_srs_states', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  cardId: text('card_id').notNull().references(() => cards.id, { onDelete: 'cascade' }),
  repetition: integer('repetition').notNull().default(0),
  interval: integer('interval').notNull().default(0),
  easeFactor: real('ease_factor').notNull().default(2.5),
  dueDate: text('due_date').notNull(),
  lastReviewedAt: text('last_reviewed_at'),
})

// DSR (Difficulty – Stability – Retrievability) state, replacing SM-2 over time
export const cardDsrStates = sqliteTable('card_dsr_state', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  cardId: text('card_id').notNull().references(() => cards.id, { onDelete: 'cascade' }),
  difficulty: real('difficulty').notNull().default(5.0),
  stability: real('stability').notNull().default(0.0),
  reps: integer('reps').notNull().default(0),
  lapses: integer('lapses').notNull().default(0),
  dueDate: text('due_date').notNull(),
  lastReviewedAt: text('last_reviewed_at'),
})

export const reviewLogs = sqliteTable('review_logs', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  cardId: text('card_id').notNull().references(() => cards.id, { onDelete: 'cascade' }),
  rating: integer('rating').notNull(),
  repetition: integer('repetition').notNull(),
  interval: integer('interval').notNull(),
  easeFactor: real('ease_factor').notNull(),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const translationPrompts = sqliteTable('translation_prompts', {
  id: text('id').primaryKey(),
  vietnameseText: text('vietnamese_text').notNull(),
  canonicalAnswersJson: text('canonical_answers_json').notNull(), // JSON string array
  grammarCategory: text('grammar_category').notNull(),
  grammarNotes: text('grammar_notes'),
  difficulty: text('difficulty').default('intermediate'),
})

export const translationLogs = sqliteTable('translation_logs', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  promptId: text('prompt_id').notNull().references(() => translationPrompts.id, { onDelete: 'cascade' }),
  userSubmission: text('user_submission').notNull(),
  isCorrect: integer('is_correct', { mode: 'boolean' }).notNull(),
  matchedCanonical: text('matched_canonical'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const userStreaks = sqliteTable('user_streaks', {
  userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  currentStreak: integer('current_streak').notNull().default(0),
  longestStreak: integer('longest_streak').notNull().default(0),
  lastActivityDate: text('last_activity_date'),
})

export const translationParagraphs = sqliteTable('translation_paragraphs', {
  id: text('id').primaryKey(),
  themeCategory: text('theme_category').notNull(),
  subTopic: text('sub_topic').notNull(),
  targetBand: text('target_band').notNull().default('B2'),
  vietnameseParagraph: text('vietnamese_paragraph').notNull(),
  targetCollocationsJson: text('target_collocations_json').default('[]'),
  modelTranslation: text('model_translation').notNull(),
  grammarBreakdown: text('grammar_breakdown'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const translationParagraphSubmissions = sqliteTable('translation_paragraph_submissions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  paragraphId: text('paragraph_id').notNull().references(() => translationParagraphs.id, { onDelete: 'cascade' }),
  userTranslation: text('user_translation').notNull(),
  overallFeedback: text('overall_feedback'),
  estimatedCefr: text('estimated_cefr'),
  grammarErrorsJson: text('grammar_errors_json'),
  betterAlternativesJson: text('better_alternatives_json'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const collocations = sqliteTable('collocations', {
  id: text('id').primaryKey(),
  category: text('category'),
  headWord: text('head_word').notNull(),
  tailChunk: text('tail_chunk').notNull(),
  fullPhrase: text('full_phrase').notNull(),
  meaningVi: text('meaning_vi').notNull(),
  exampleSentence: text('example_sentence').notNull(),
  distractorsJson: text('distractors_json').default('[]'),
  cefrLevel: text('cefr_level').default('C1'),
  ieltsTopic: text('ielts_topic').notNull(),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const collocationDsrState = sqliteTable('collocation_dsr_state', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  collocationId: text('collocation_id').notNull().references(() => collocations.id, { onDelete: 'cascade' }),
  difficulty: real('difficulty').notNull().default(5.0),
  stability: real('stability').notNull().default(0.0),
  reps: integer('reps').notNull().default(0),
  lapses: integer('lapses').notNull().default(0),
  dueDate: text('due_date').notNull(),
  lastReviewedAt: text('last_reviewed_at'),
})

export const speakingPrompts = sqliteTable('speaking_prompts', {
  id: text('id').primaryKey(),
  part: integer('part').notNull(),
  topic: text('topic').notNull(),
  questionPrompt: text('question_prompt').notNull(),
  cuePointsJson: text('cue_points_json').default('[]'),
  modelResponse: text('model_response'),
  suggestedVocabularyJson: text('suggested_vocabulary_json').default('[]'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const speakingSubmissions = sqliteTable('speaking_submissions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  promptId: text('prompt_id').notNull().references(() => speakingPrompts.id, { onDelete: 'cascade' }),
  transcribedText: text('transcribed_text').notNull(),
  estimatedBand: real('estimated_band'),
  coherenceFeedback: text('coherence_feedback'),
  lexicalFeedback: text('lexical_feedback'),
  grammarFeedback: text('grammar_feedback'),
  improvedVersion: text('improved_version'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const cardMemoryState = sqliteTable('card_memory_state', {
  cardId: text('card_id').primaryKey().references(() => cards.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  memoryLevel: integer('memory_level').notNull().default(1),
  difficulty: real('difficulty').notNull().default(5.0),
  stability: real('stability').notNull().default(0.5),
  reps: integer('reps').notNull().default(0),
  lapses: integer('lapses').notNull().default(0),
  lastReviewed: text('last_reviewed'),
  goldenTime: text('golden_time').notNull(),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const cardReviewHistory = sqliteTable('card_review_history', {
  id: text('id').primaryKey(),
  cardId: text('card_id').notNull().references(() => cards.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  rating: integer('rating').notNull(),
  reviewedAt: text('reviewed_at').notNull().$defaultFn(() => new Date().toISOString()),
  elapsedDays: real('elapsed_days').notNull(),
  retrievability: real('retrievability').notNull(),
  oldDifficulty: real('old_difficulty').notNull(),
  newDifficulty: real('new_difficulty').notNull(),
  oldStability: real('old_stability').notNull(),
  newStability: real('new_stability').notNull(),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

// Hierarchical Topics & Card Clustering tables
export const topics = sqliteTable('topics', {
  id: text('id').primaryKey(), // 'env', 'env.climate'
  parentId: text('parent_id'),
  nameEn: text('name_en').notNull(),
  nameVi: text('name_vi').notNull(),
  description: text('description'),
  icon: text('icon').default('Folder'),
  color: text('color').default('#3B82F6'),
  orderIndex: integer('order_index').default(0),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const cardTopics = sqliteTable('card_topics', {
  id: text('id').primaryKey(),
  cardId: text('card_id').notNull().references(() => cards.id, { onDelete: 'cascade' }),
  topicId: text('topic_id').notNull().references(() => topics.id, { onDelete: 'cascade' }),
  isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(true),
  confidence: real('confidence').default(1.0),
  assignedBy: text('assigned_by').default('ai'), // 'ai' | 'user' | 'system'
  predictedMainTopic: text('predicted_main_topic'),
  predictedSubtopic: text('predicted_subtopic'),
  humanVerified: integer('human_verified', { mode: 'boolean' }).notNull().default(false),
  predictionStatus: text('prediction_status').default('accepted'), // 'accepted' | 'needs_review'
  modelVersion: text('model_version'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const cardTopicReviewHistory = sqliteTable('card_topic_review_history', {
  id: text('id').primaryKey(),
  cardId: text('card_id').notNull().references(() => cards.id, { onDelete: 'cascade' }),
  action: text('action').notNull(), // 'auto_classified' | 'human_verified' | 'human_corrected'
  previousTopicId: text('previous_topic_id'),
  newTopicId: text('new_topic_id').notNull(),
  actor: text('actor').notNull().default('system'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const userTopicStats = sqliteTable('user_topic_stats', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  topicId: text('topic_id').notNull().references(() => topics.id, { onDelete: 'cascade' }),
  totalCards: integer('total_cards').notNull().default(0),
  learningCards: integer('learning_cards').notNull().default(0),
  matureCards: integer('mature_cards').notNull().default(0),
  avgRetrievability: real('avg_retrievability').notNull().default(0.0),
  lastStudiedAt: text('last_studied_at'),
  updatedAt: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
})

// ==========================================================
// SPEAKING MODULE TABLES (v1.0)
// ==========================================================

export const speakingTopics = sqliteTable('speaking_topics', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  categoryId: text('category_id').notNull(),
  mode: text('mode').notNull().default('general'),
  levelMin: text('level_min').notNull().default('B1'),
  levelMax: text('level_max').notNull().default('B2'),
  estimatedMinutes: integer('estimated_minutes').notNull().default(6),
  objectivesJson: text('objectives_json').notNull().default('[]'),
  contentVersion: text('content_version').notNull().default('1.0.0'),
  isPublished: integer('is_published', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  updatedAt: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const speakingTopicPrompts = sqliteTable('speaking_topic_prompts', {
  id: text('id').primaryKey(),
  topicId: text('topic_id').notNull().references(() => speakingTopics.id, { onDelete: 'cascade' }),
  promptText: text('prompt_text').notNull(),
  promptType: text('prompt_type').notNull().default('main'),
  orderIndex: integer('order_index').notNull().default(0),
  expectedResponseSeconds: integer('expected_response_seconds').default(60),
  metadataJson: text('metadata_json').default('{}'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const speakingSessions = sqliteTable('speaking_sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  topicId: text('topic_id'),
  topicTitle: text('topic_title'),
  mode: text('mode').notNull().default('general'),
  status: text('status').notNull().default('created'),
  persona: text('persona').notNull().default('friendly'),
  voiceConfigJson: text('voice_config_json').notNull().default('{}'),
  startedAt: text('started_at').notNull().$defaultFn(() => new Date().toISOString()),
  endedAt: text('ended_at'),
  durationSeconds: integer('duration_seconds').notNull().default(0),
  provider: text('provider').notNull().default('browser_web_speech'),
  providerSessionId: text('provider_session_id'),
  contentVersion: text('content_version').notNull().default('1.0.0'),
  retryOfSessionId: text('retry_of_session_id'),
  retryPromptText: text('retry_prompt_text'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const speakingTurns = sqliteTable('speaking_turns', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').notNull().references(() => speakingSessions.id, { onDelete: 'cascade' }),
  sequenceNumber: integer('sequence_number').notNull(),
  speaker: text('speaker').notNull(), // 'user' | 'ai' | 'system'
  transcriptText: text('transcript_text').notNull(),
  transcriptStatus: text('transcript_status').notNull().default('final'),
  startedAt: text('started_at').notNull().$defaultFn(() => new Date().toISOString()),
  endedAt: text('ended_at'),
  audioAssetId: text('audio_asset_id'),
  promptId: text('prompt_id'),
  metadataJson: text('metadata_json').default('{}'),
})

export const speakingFeedback = sqliteTable('speaking_feedback', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').notNull().unique().references(() => speakingSessions.id, { onDelete: 'cascade' }),
  rubricVersion: text('rubric_version').notNull(),
  overallEstimate: real('overall_estimate'),
  estimateLabel: text('estimate_label').notNull().default('Practice estimate'),
  limitationsJson: text('limitations_json').notNull().default('[]'),
  confidence: text('confidence').notNull().default('medium'),
  summary: text('summary').notNull(),
  strengthsJson: text('strengths_json').notNull().default('[]'),
  improvementsJson: text('improvements_json').notNull().default('[]'),
  criteriaSummariesJson: text('criteria_summaries_json').notNull().default('[]'),
  pronunciationJson: text('pronunciation_json').notNull().default('{}'),
  evaluationStatus: text('evaluation_status').notNull().default('completed'),
  errorMessage: text('error_message'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const speakingFeedbackItems = sqliteTable('speaking_feedback_items', {
  id: text('id').primaryKey(),
  feedbackId: text('feedback_id').notNull().references(() => speakingFeedback.id, { onDelete: 'cascade' }),
  criterion: text('criterion').notNull(),
  priority: text('priority').notNull().default('medium'),
  observation: text('observation').notNull(),
  evidenceTurnId: text('evidence_turn_id').notNull(),
  quote: text('quote').notNull(),
  evidenceStartOffset: integer('evidence_start_offset'),
  evidenceEndOffset: integer('evidence_end_offset'),
  audioStartMs: integer('audio_start_ms'),
  audioEndMs: integer('audio_end_ms'),
  suggestedCorrection: text('suggested_correction').notNull(),
  explanation: text('explanation').notNull(),
  practiceTip: text('practice_tip').notNull(),
  confidence: text('confidence').notNull().default('medium'),
})

export const speakingSessionTargetSenses = sqliteTable('speaking_session_target_senses', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').notNull().references(() => speakingSessions.id, { onDelete: 'cascade' }),
  senseId: text('sense_id').notNull(),
  targetWord: text('target_word').notNull(),
  intendedDefinition: text('intended_definition').notNull(),
  outcome: text('outcome').notNull().default('not_used'),
  evidenceTurnId: text('evidence_turn_id'),
  evidenceText: text('evidence_text'),
  explanation: text('explanation'),
  confidence: text('confidence').notNull().default('low'),
  evaluationVersion: text('evaluation_version').notNull().default('speaking-sense-eval-v1.0.0'),
})

export const speakingUserPreferences = sqliteTable('speaking_user_preferences', {
  userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  defaultPersona: text('default_persona').notNull().default('friendly'),
  speakingSpeed: real('speaking_speed').notNull().default(1.0),
  correctionPolicy: text('correction_policy').notNull().default('session_end'),
  dailyGoalMinutes: integer('daily_goal_minutes').notNull().default(10),
  preferredLevel: text('preferred_level').notNull().default('B1'),
  audioStorageConsent: integer('audio_storage_consent', { mode: 'boolean' }).notNull().default(false),
  audioRetentionDays: integer('audio_retention_days').notNull().default(30),
  showTranscriptDefault: integer('show_transcript_default', { mode: 'boolean' }).notNull().default(true),
  updatedAt: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const speakingAudioAssets = sqliteTable('speaking_audio_assets', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sessionId: text('session_id').notNull().references(() => speakingSessions.id, { onDelete: 'cascade' }),
  turnId: text('turn_id'),
  storageKey: text('storage_key').notNull(),
  mimeType: text('mime_type').notNull().default('audio/webm'),
  durationSeconds: integer('duration_seconds').notNull().default(0),
  sizeBytes: integer('size_bytes').notNull().default(0),
  retentionExpiresAt: text('retention_expires_at').notNull(),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})



