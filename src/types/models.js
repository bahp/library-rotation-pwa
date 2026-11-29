/**
 * @fileoverview Core JSDoc domain typedefs, ISBN checksum validators, and automatic
 * Date-of-Birth (DOB) age calculation helpers for Library Rotation.
 */

/**
 * @typedef {'home' | 'library' | 'librarian' | 'scan' | 'rotations' | 'presets' | 'play' | 'profiles' | 'settings'} RouteId
 */

/**
 * @typedef {'system' | 'light' | 'dark'} ThemeMode
 */

/**
 * @typedef {(
 *   | 'bunko'
 *   | 'shiori'
 *   | 'darker-teal'
 *   | 'sunlit-cream'
 *   | 'classic-teal'
 *   | 'antique-paper'
 *   | 'sky-blue'
 *   | 'sage-green'
 *   | 'blush-pink'
 *   | 'classic-light'
 *   | 'mimir'
 *   | 'forest-brass'
 *   | 'hylle-editorial'
 *   | 'midnight-ink'
 *   | 'warm-library'
 *   | 'plum-noir'
 *   | 'slate-minimal'
 *   | 'forest-library'
 *   | 'midnight-library'
 * )} ThemePresetId
 */

/**
 * @typedef {'sm' | 'md' | 'lg'} PresetCornerArtSize
 */

/**
 * @typedef {'compact' | 'editorial'} BookDetailStyle
 */

/**
 * @typedef {'grid' | 'list'} BookViewMode
 */

/**
 * @typedef {'compact' | 'regular' | 'large' | 'custom'} BookCardSize
 */

/**
 * @typedef {'below' | 'overlay' | 'cover-only'} BookCardInfoPlacement
 */

/**
 * @typedef {'framed' | 'borderless'} BookCardFrame
 */

/**
 * @typedef {'title' | 'author' | 'year' | 'pages' | 'ageFormat' | 'usage'} BookCardMetaField
 */

/**
 * @typedef {'library' | 'homeShelf' | 'homeSuggested' | 'rotations'} BookCardSectionKey
 */

/**
 * @typedef {Object} BookCardDisplayConfig
 * @property {BookCardSize} [size]
 * @property {number} [customWidth]
 * @property {BookCardInfoPlacement} [infoPlacement]
 * @property {BookCardFrame} [cardFrame]
 * @property {boolean} [showCoverOverlays]
 * @property {BookCardMetaField[]} [fields]
 */

/**
 * @typedef {'floating' | 'full'} BottomNavStyle
 */

/**
 * @typedef {'none' | 'subtle' | 'elevated'} BookCardShadowMode
 */

/**
 * @typedef {'theme' | 'engraving' | 'illustration' | 'none'} SidebarArtworkMode
 */

/**
 * @typedef {'integrated' | 'natural' | 'muted'} SidebarArtworkStyle
 */

/**
 * @typedef {'line' | 'laurel' | 'folio' | 'japanese' | 'minimal' | 'random'} SidebarDividerStyle
 */

/**
 * @typedef {'prominent' | 'dominant' | 'soft'} DynamicCoverTintMode
 */

/**
 * @typedef {'slideshow' | 'compact'} OnboardingLandingMode
 */

/**
 * @typedef {'barcode' | 'isbn-ocr' | 'cover'} ScanMode
 */

/**
 * @typedef {'board-book' | 'hardcover' | 'paperback'} BookFormat
 */

/**
 * @typedef {'board-toddler' | 'picture-book' | 'early-reader' | 'chapter-book' | 'middle-grade' | 'teen-ya' | 'adult'} ReadingStage
 */

/**
 * @typedef {'owned' | 'wishlist' | 'interested' | 'library'} CollectionStatus
 */

/**
 * @typedef {'good' | 'torn' | 'broken' | 'retired'} BookCondition
 */

/**
 * @typedef {'to-read' | 'reading' | 'read'} BookReadingStatus
 */

/**
 * @typedef {Object} ProviderSource
 * @property {string} provider - Identifier such as 'manual', 'seed', 'google-books', 'open-library'
 * @property {string} [externalId] - Provider-specific record ID
 * @property {string} fetchedAt - ISO-8601 timestamp
 * @property {Record<string, unknown>} [rawPayload] - Optional raw payload when debug capture is enabled
 */

/**
 * @typedef {'provider' | 'ai' | 'rules' | 'manual'} TagOrigin
 */

/**
 * @typedef {Object} BookNote
 * @property {string} id - Unique note ID
 * @property {string} text - Quote or reading note text
 * @property {string} [imageDataUrl] - Optional compressed image/photo attachment data URL
 * @property {string} [authorProfileId] - Profile ID of who wrote the note
 * @property {string} [forProfileId] - Optional profile ID of the reader this note/quote is about
 * @property {string} createdAt - ISO-8601 creation timestamp
 * @property {string} [updatedAt] - ISO-8601 last edited timestamp
 */

/**
 * @typedef {Object} BookAudioRecording
 * @property {string} id - Unique recording ID (keyed in IndexedDB audio_blobs store)
 * @property {string} [title] - Optional label for the recording
 * @property {number} durationSec - Duration in seconds
 * @property {string} mimeType - MIME type (e.g. 'audio/webm' or 'audio/mp4')
 * @property {string} [authorProfileId] - Profile ID of who recorded
 * @property {string} [forProfileId] - Optional profile ID of reader
 * @property {string} createdAt - ISO-8601 creation timestamp
 */

/**
 * @typedef {Object} Book
 * @property {string} id - Stable internal UUID/slug
 * @property {string} isbn13 - Normalized 13-digit ISBN (or empty string if unnumbered vintage book)
 * @property {string} [isbn10] - Optional 10-digit ISBN
 * @property {string} title - Book title
 * @property {string[]} authors - List of author names
 * @property {number} [publishedYear] - Publication year
 * @property {number} [pageCount] - Page count
 * @property {BookFormat} format - Physical binding format
 * @property {number} [ageMin] - Optional minimum recommended age in years
 * @property {number} [ageMax] - Optional maximum recommended age in years
 * @property {ReadingStage} readingStage - Reading stage hint
 * @property {string} [readingLevelHint] - Human-readable reading complexity and read-aloud duration hint
 * @property {string[]} [categories] - Cleaned catalog categories/subjects supplied by metadata providers
 * @property {string[]} tags - Normalized lowercase topic/theme tags
 * @property {Record<string, TagOrigin>} [tagOrigins] - Provenance of each tag ('provider' | 'ai' | 'rules' | 'manual')
 * @property {CollectionStatus} [collectionStatus] - Acquisition/shelf status ('owned' default, 'wishlist', 'interested', 'library')
 * @property {BookCondition} [condition] - Physical book condition ('good' default, 'torn', 'broken', 'retired')
 * @property {boolean} [loved] - Whether this book is marked as a family/child favorite
 * @property {string[]} [owners] - Assigned owners (ChildProfile IDs, 'shared', or custom labels like "Cousin Maya" / "Grandma's House")
 * @property {string} [coverUrl] - Optional verified cover image URL or data URL
 * @property {string} [description] - Optional book synopsis / publisher blurb for matching & reading context
 * @property {string[]} [descriptionHighlights] - Short takeaway bullet highlights summarizing the book description
 * @property {string} [seriesName] - Optional series or collection name when part of a series
 * @property {string} [dominantColor] - Optional #RRGGBB hex extracted from cover art for dynamic card tinting
 * @property {string[]} [dominantColorSwatches] - Pre-sampled #RRGGBB palette swatches for instant inspector swatches
 * @property {DynamicCoverTintMode} [dominantColorMode] - Extraction mode used when sampling dominantColor
 * @property {'auto' | 'manual'} [dominantColorSource] - Whether dominantColor was auto-extracted or manually chosen
 * @property {string} spineColor - Deterministic archival cloth palette key
 * @property {string} addedAt - ISO-8601 timestamp
 * @property {string} [lastRotatedAt] - ISO-8601 timestamp of most recent rotation inclusion
 * @property {number} [rotationCount] - Total number of times placed on a rotation shelf
 * @property {Array<{ rotatedAt: string, rotationId?: string, profileId?: string }>} [rotationHistory] - Bounded log of most recent shelf activations
 * @property {string} [lastReadAt] - ISO-8601 timestamp when most recently marked read
 * @property {string} [language] - Normalized non-English language tag ('spanish', 'italian', etc.)
 * @property {string | Record<string, unknown>} [dimensions] - Optional physical book dimensions
 * @property {string} [edition] - Optional edition label (e.g. 'First edition', '20th Anniversary')
 * @property {number} [estimatedValue] - User-entered estimated value of this copy
 * @property {string} [estimatedCurrency] - ISO currency code for estimatedValue (default 'USD')
 * @property {number} [listPriceAmount] - Publisher/catalog list or retail price amount
 * @property {string} [listPriceCurrency] - ISO currency code for catalog list price
 * @property {number} [averageRating] - Average rating from provider (e.g. 4.5)
 * @property {number} [ratingsCount] - Total number of ratings/votes
 * @property {'google-books' | 'open-library'} [averageRatingProvider] - Metadata source supplying community rating
 * @property {number} [editionCount] - Total editions known by provider (used for modern/popularity filtering)
 * @property {string} [publisher] - Publisher name
 * @property {string} [previewLink] - Preview URL
 * @property {string} [discoveredAt] - ISO-8601 timestamp when saved automatically from a discovery/search query
 * @property {string} [discoveryQuery] - Search query or subject that surfaced this book
 * @property {string} [discoveryShelfKey] - Home shelf key that surfaced this book
 * @property {string} [discardedAt] - ISO-8601 timestamp when dismissed/discarded by user
 * @property {string[]} [discardedByProfileIds] - Profile IDs that dismissed/discarded this book
 * @property {number} [userRating] - Legacy single-user rating (1 to 5 stars)
 * @property {Record<string, number>} [userRatings] - Per-reader star ratings keyed by ChildProfile ID (1 to 5 stars)
 * @property {boolean} [excludeFromRotations] - Exclude from automated shelf rotations
 * @property {string} [notes] - Legacy primary quote or reading note summary
 * @property {BookNote[]} [bookNotes] - Multi-entry family quotes and reading notes with attribution
 * @property {BookAudioRecording[]} [recordings] - Family voice/reading audio clip metadata (blobs stored in IndexedDB)
 * @property {boolean} [needsScanReview] - True when newly scanned book awaits user verification
 * @property {string} [verifiedAt] - ISO-8601 timestamp when scan match was verified
 * @property {ProviderSource[]} sources - Metadata provenance list
 */

/**
 * @typedef {Object} ChildProfile
 * @property {string} id - Unique profile ID
 * @property {string} name - Child display name
 * @property {string} [birthDate] - Optional calendar birth date (YYYY-MM-DD) used to compute age automatically
 * @property {number} age - Child age in years (automatically synced from birthDate when present)
 * @property {ReadingStage} readingStage - Current reading level/stage
 * @property {string[]} favoriteTopics - Preferred themes/topics
 * @property {number} defaultRotationSize - Target number of books per rotation
 * @property {number} cooldownDays - Minimum days before repeating a rotated book
 * @property {string} avatarTone - Palette identifier ('teal' | 'amber' | 'indigo' | 'rose')
 * @property {string[]} readHistoryBookIds - Book IDs marked read by/with this child
 * @property {string[]} [currentlyReadingBookIds] - Book IDs currently in progress with this reader
 * @property {string} createdAt - ISO-8601 timestamp
 */

/**
 * @typedef {Object} RotationRuleConfig
 * @property {number} count - Target book count
 * @property {string} objective - Free-text rotation objective (e.g., "hardcover + woodland themes")
 * @property {string[]} preferredTags - Explicit topic tags
 * @property {number} cooldownDays - Recency exclusion window
 * @property {number} [swapDays] - Planned shelf cycle duration in days before Swap Day reminder
 * @property {boolean} [varietyMix] - Enforce author & binding diversity across shelf slots
 * @property {BookFormat | 'any'} [requiredFormat] - Optional explicit binding format filter
 * @property {string} [seed] - Optional deterministic PRNG seed
 */

/**
 * @typedef {Object} RotationList
 * @property {string} id - Unique rotation ID
 * @property {string} profileId - Owning ChildProfile ID
 * @property {string} title - Human-friendly rotation title
 * @property {RotationRuleConfig} rules - Configuration used to generate/curate this list
 * @property {string[]} bookIds - Ordered list of Book IDs in this rotation
 * @property {string[]} completedBookIds - Subset of bookIds checked off as read during this rotation cycle
 * @property {string[]} [pickedBookIds] - Subset of bookIds marked as picked during this rotation cycle (automatically marks read)
 * @property {string[]} [pickedAutoReadBookIds] - Subset of pickedBookIds whose read status was newly added solely by picking in this rotation
 * @property {string[]} [pickedCycleOnlyReadBookIds] - Subset of pickedBookIds that were already read prior to this rotation and temporarily added to completedBookIds while picked
 * @property {string[]} [placedBookIds] - Subset of bookIds checked off in the physical shelf placement helper
 * @property {'active' | 'saved' | 'archived'} status - Lifecycle state for the child profile
 * @property {string} createdAt - ISO-8601 timestamp
 * @property {string} updatedAt - ISO-8601 timestamp
 * @property {string} [activatedAt] - ISO-8601 timestamp when placed on active shelf
 * @property {string} [lastActiveAt] - ISO-8601 timestamp when shelf was last active (updated on activation & deactivation)
 * @property {Record<string, string>} [slotAddedAt] - Per-book ISO-8601 timestamp when placed on this shelf cycle
 */

/**
 * @typedef {RotationList} RotationShelf
 */

/**
 * Returns true when `bookId` is marked as picked in the given rotation.
 * @param {Pick<RotationList, 'pickedBookIds'> | null | undefined} rotation
 * @param {string} bookId
 * @returns {boolean}
 */
export function isBookPickedInRotation(rotation, bookId) {
  return Boolean(
    rotation &&
      Array.isArray(rotation.pickedBookIds) &&
      rotation.pickedBookIds.includes(bookId)
  );
}

/**
 * Returns true when `bookId` is marked as read/completed in the given rotation.
 * @param {Pick<RotationList, 'completedBookIds'> | null | undefined} rotation
 * @param {string} bookId
 * @returns {boolean}
 */
export function isBookReadInRotation(rotation, bookId) {
  return Boolean(
    rotation &&
      Array.isArray(rotation.completedBookIds) &&
      rotation.completedBookIds.includes(bookId)
  );
}

/**
 * @typedef {'portrait' | 'square'} CoverAspectRatio
 */

/**
 * @typedef {'card' | 'seamless'} HomeActiveRotationStyle
 */

/**
 * @typedef {Object} ProfileRecommendationWeights
 * @property {number} exactAge
 * @property {number} nearAge
 * @property {number} outOfAge
 * @property {number} readingStage
 * @property {number} favoriteTopicPerMatch
 * @property {number} favoriteTopicMax
 * @property {number} unreadBonus
 * @property {number} offCooldownBonus
 * @property {number} neverRotatedBonus
 * @property {number} cooldownPenalty
 * @property {number} lovedBonus
 */

/**
 * @typedef {Object} BookSimilarityWeights
 * @property {number} sharedAuthor
 * @property {number} sharedTag
 * @property {number} sharedTagMaxCount
 * @property {number} sameStage
 * @property {number} ageOverlap
 * @property {number} unreadBonus
 * @property {number} offCooldownBonus
 * @property {number} cooldownPenalty
 * @property {number} diversityPenalty
 */

/**
 * @typedef {Object} RotationScoringWeights
 * @property {number} base
 * @property {number} exactAge
 * @property {number} nearAge
 * @property {number} outOfAgePenalty
 * @property {number} readingStage
 * @property {number} preferredTagPerMatch
 * @property {number} preferredTagMax
 * @property {number} objectiveFormatMatch
 * @property {number} objectiveFormatMismatch
 * @property {number} objectiveStageMatch
 * @property {number} objectiveKeywordPerHit
 * @property {number} objectiveKeywordMax
 * @property {number} offCooldownBonus
 * @property {number} neverRotatedBonus
 * @property {number} cooldownPenalty
 * @property {number} unreadBonus
 * @property {number} lovedBonus
 * @property {number} repeatedAuthorPenalty
 * @property {number} repeatedTagPenalty
 */

/**
 * @typedef {Object} MatchingWeightsConfig
 * @property {ProfileRecommendationWeights} profile
 * @property {BookSimilarityWeights} similarity
 * @property {RotationScoringWeights} rotation
 */

/**
 * @typedef {Object} CustomTagRule
 * @property {string} tag
 * @property {string[]} keywords
 */

/**
 * @typedef {Object} TaggingRulesConfig
 * @property {string[]} disabledBuiltInTags
 * @property {Record<string, string[]>} extraKeywordsByTag
 * @property {CustomTagRule[]} customRules
 * @property {string[]} extraNoiseWords
 */

/**
 * @typedef {'gemini-with-fallback' | 'local-tfidf' | 'transformers-browser'} DiscoveryEmbeddingEngine
 */

/**
 * @typedef {'modern' | 'balanced' | 'include-classics'} DiscoveryRecencyPreference
 */

/**
 * @typedef {Object} DiscoverySettings
 * @property {number} candidatePoolSize - Candidate pool size to fetch per discovery run (20..150, default: 60)
 * @property {DiscoveryEmbeddingEngine} embeddingEngine - Embedding & semantic reranking engine
 * @property {boolean} useFlashQueryExpansion - Use Gemini Flash to expand queries/subjects with local fallback
 * @property {boolean} autoSaveQueriedAsSuggestions - Persist queried discovery/search candidates under Suggestions
 * @property {DiscoveryRecencyPreference} recencyPreference - Modern recency vs classic catalog balance
 * @property {number} [refreshIntervalHours] - Minimum hours between automatic Home discovery queries per profile (24 daily default, 12, 6, 0 always, -1 manual only)
 * @property {string[]} pinnedShelfKeys - Home discovery shelf keys pinned near the top
 * @property {string[]} disabledShelfKeys - Home discovery shelf keys hidden by the user
 */

/**
 * @typedef {'pending' | 'in_progress' | 'completed' | 'skipped'} OnboardingStatus
 */

/**
 * @typedef {Object} OnboardingProgressState
 * @property {OnboardingStatus} status - Current onboarding completion status
 * @property {number} currentStep - Active step index (0 = Welcome, 1..6 = Steps 1..6)
 * @property {number[]} completedSteps - Completed step indices
 * @property {number[]} skippedSteps - Skipped step indices
 * @property {boolean} [previewMode] - Ephemeral QA/Dev preview mode (never overwrites backed-up library)
 * @property {string} [startedAt] - ISO-8601 timestamp when onboarding started
 * @property {string} [completedAt] - ISO-8601 timestamp when onboarding completed or was skipped
 */

/**
 * @typedef {Object} AppSettings
 * @property {'en' | 'es' | 'it'} [language] - Active interface language ('en' default, 'es' Español, 'it' Italiano)
 * @property {string} [householdName] - Optional parent or household display name
 * @property {string[]} [preferredBookTypes] - Selected book formats/types from onboarding
 * @property {OnboardingProgressState} [onboarding] - Guided first-time user onboarding progress
 * @property {boolean} [devModeUnlocked] - Unlocks Development & Testing tools in Settings
 * @property {boolean} [showMiniWizards] - Enable optional guided mini-wizards for new readers and new shelves
 * @property {ThemeMode} theme - UI color mode preference
 * @property {ThemePresetId} [themePreset] - Selected centralized theme preset
 * @property {BookDetailStyle} [bookDetailStyle] - Preferred Book Detail view ('compact' | 'editorial')
 * @property {boolean} [showBookDescription] - Show the About This Book synopsis section expanded in Book Details (default: true)
 * @property {BookViewMode} [bookViewMode] - Default shelf & catalog view ('grid' | 'list')
 * @property {BookCardSize} [bookCardSize] - Grid card density ('compact' | 'regular' | 'large' | 'custom')
 * @property {number} [bookCardCustomWidth] - Custom book card target width in pixels (88..260, default 136)
 * @property {BookCardInfoPlacement} [bookCardInfoPlacement] - Where metadata sits on cover cards ('below' | 'overlay' | 'cover-only')
 * @property {BookCardFrame} [bookCardFrame] - Card outer frame style ('framed' with border/bg or 'borderless' with shadow on cover only)
 * @property {boolean} [showBookCoverOverlays] - Show corner badges, loved hearts, and owner monograms on covers (default: true)
 * @property {BookCardMetaField[]} [bookCardFields] - Ordered list of metadata fields displayed on book cards
 * @property {Partial<Record<BookCardSectionKey, BookCardDisplayConfig>>} [bookCardSectionOverrides] - Optional per-view card display overrides
 * @property {SidebarArtworkMode} [sidebarArtworkMode] - Sidebar decorative illustration style ('theme' | 'engraving' | 'illustration' | 'none')
 * @property {string} [sidebarArtworkId] - Selected sidebar illustration ID from the unified artwork library, or 'random' for daily rotation
 * @property {SidebarArtworkStyle} [sidebarArtworkStyle] - Visual integration treatment for sidebar artwork ('integrated' | 'natural' | 'muted')
 * @property {SidebarDividerStyle} [sidebarDividerStyle] - Separator above active reader card ('line' | 'laurel' | 'folio' | 'japanese' | 'minimal' | 'random')
 * @property {OnboardingLandingMode} [onboardingLandingMode] - Onboarding Step 0 layout ('slideshow' | 'compact')
 * @property {boolean} [nativeAppStyle] - Legacy combined native mobile chrome flag (default: true)
 * @property {boolean} [translucentTopBar] - Frosted translucent top app bar (default: true)
 * @property {boolean} [translucentBottomBar] - Frosted translucent bottom navigation bar (default: true)
 * @property {BottomNavStyle} [bottomNavStyle] - Mobile bottom dock geometry ('floating' | 'full', default: 'floating')
 * @property {BookCardShadowMode} [bookCardShadow] - Card & cover elevation shadow intensity ('none' | 'subtle' | 'elevated', default: 'subtle')
 * @property {boolean} [notificationsEnabled] - Opt-in flag for browser/swap reminders
 * @property {CoverAspectRatio} coverAspectRatio - Book cover display aspect ratio ('portrait' 3:4 or 'square' 1:1)
 * @property {boolean} dynamicCoverTint - Lightly tint book card backgrounds with dominant cover art color (default: true)
 * @property {'circular' | 'linear'} [dynamicCoverTintStyle] - Shape of dynamic cover tint ('circular' behind cover or 'linear' top wash)
 * @property {'fixed' | 'scroll'} [dynamicCoverTintBehavior] - Whether ambient cover tint stays fixed behind sheet or scrolls with header
 * @property {DynamicCoverTintMode} [dynamicCoverTintMode] - Algorithm used to extract cover tint ('prominent' | 'dominant' | 'soft')
 * @property {number} [dynamicCoverTintCircularFade] - Circular radial glow spread radius in px (180–520, default 310)
 * @property {number} [dynamicCoverTintLinearFade] - Linear top wash fade-out distance % (35–100, default 92)
 * @property {boolean} retainRawProviderPayloads - Keep raw API responses for debugging/extension
 * @property {string[]} enabledMetadataProviders - Enabled catalog lookup provider IDs (default: Google Books + Open Library)
 * @property {boolean} autoLocalTagging - Automatically run offline rule-based taxonomy & reading-level tagging
 * @property {boolean} aiEnrichmentOptIn - Explicit opt-in flag for optional AI tag enrichment (safe default: false)
 * @property {string} aiAdapterId - Selected pluggable AI adapter ID ('browser-prompt-api' | 'custom-endpoint' | custom)
 * @property {string} aiEndpointUrl - Optional keyless HTTPS or localhost proxy endpoint URL for 'custom-endpoint'
 * @property {number} aiTimeoutMs - Bounded request timeout in ms for optional AI adapter calls
 * @property {ScanMode} preferredScanMode - Default camera scan guide mode
 * @property {number} [presetAlertDaysBefore] - Days before an annual MM-DD preset start date to surface reminder (0-30, default: 2)
 * @property {number} [presetAlertDaysAfter] - Days after an annual MM-DD preset start date to keep showing unactioned reminder (0-30, default: 5)
 * @property {boolean} [showPresetDecorations] - Show subtle top-right motif corner decorations on preset cards (default: true)
 * @property {PresetCornerArtSize} [presetCornerArtSize] - Corner decoration artwork size ('sm' | 'md' | 'lg', default: 'md')
 * @property {string} [presetIllustrationPromptTemplate] - Reusable AI image generation prompt template for preset corner artwork
 * @property {boolean} [enableRotationHistoryInsights] - Show per-book cooldown/rotation history badges & filters (default: true)
 * @property {boolean} [showCoverUsageAdornos] - Show compact icon+code usage/cooldown/read adornos over Library book covers (default: true)
 * @property {boolean} [enableStaleBookSpotlight] - Show gentle Stale Book Spotlight banner for long-unopened active shelf books (default: true)
 * @property {number} [staleBookDays] - Days on active shelf without being marked read before spotlight triggers (3-60, default: 10)
 * @property {boolean} [searchWhileTyping] - Enable live provider search as you type in Scan & Search (default: false)
 * @property {'server-gemini' | 'cloudflare-worker' | 'byok-gemini' | 'byok-openai'} [llmProvider] - LLM provider ('server-gemini' | 'cloudflare-worker' | 'byok-gemini' | 'byok-openai')
 * @property {string} [llmModel] - Model identifier (e.g. 'gemini-4-hydrogen', 'llama-3.3-70b-versatile')
 * @property {string} [llmCloudflareUrl] - User-configured Cloudflare Worker URL for Gemini
 * @property {string} [llmBaseUrl] - Custom base URL for OpenAI-compatible endpoints
 * @property {string} [llmApiKey] - Personal API key for BYOK or protected proxy
 * @property {string} [llmCustomPromptHint] - Optional parenting / curriculum style guidelines (e.g. Montessori, bilingual)
 * @property {Record<string, string>} [llmPrompts] - Editable prompt templates keyed by task ID (bookEnrichment, discoveryExpansion, rotationCuration, libraryRecommendations, presetIllustration)
 * @property {string[]} [enabledGiftStores] - Enabled bookstores for Gift or Buy links ('bookshop' | 'amazon')
 * @property {string} [amazonDomain] - Preferred Amazon store domain (e.g. 'amazon.com', 'amazon.co.uk', 'amazon.es')
 * @property {string} [customGiftStoreName] - Optional custom/local bookstore label
 * @property {string} [customGiftStoreUrl] - Optional custom/local bookstore search URL (supports {query})
 * @property {boolean} [dynamicCoverTintAccent] - Whether Book Details uses the extracted cover tint for accent buttons, pills, and highlights (default: false)
 * @property {boolean} [autoInferAgeRange] - Whether automatic ingestion/tagging estimates ageMin/ageMax from format/page heuristics when no explicit age cue is provided (default: false)
 * @property {HomeActiveRotationStyle} [homeActiveRotationStyle] - Home active rotation presentation ('card' | 'seamless')
 * @property {MatchingWeightsConfig} [matchingWeights] - Customizable recommendation, similarity, and rotation scoring weights
 * @property {TaggingRulesConfig} [taggingRules] - Customizable local rule-tagging overrides, extra keywords, and custom rules
 * @property {DiscoverySettings} [discoverySettings] - External discovery pool, embedding engine, recency, and shelf curation preferences
 */

/**
 * @typedef {'server-gemini' | 'cloudflare-worker' | 'byok-gemini' | 'byok-openai'} LlmProvider
 */

/**
 * @typedef {'seasonal-holidays' | 'cultural-traditions' | 'calendar-events' | 'evergreen'} PresetCategory
 */

/**
 * @typedef {Object} RotationPreset
 * @property {string} id - Unique preset slug/ID
 * @property {string} title - Human-friendly collection preset title
 * @property {string} description - Description & rotation engine objective
 * @property {PresetCategory} category - Grouping category
 * @property {string[]} preferredTags - Normalized lowercase topic preferences
 * @property {number} count - Target number of books to select
 * @property {number} swapDays - Suggested swap cycle duration in days
 * @property {number} cooldownDays - Recency exclusion window in days
 * @property {BookFormat | 'any'} requiredFormat - Optional binding format preference
 * @property {boolean} varietyMix - Whether to enforce author & topic variety
 * @property {string} seed - Pre-defined deterministic PRNG seed
 * @property {string} [suggestedStartMonthDay] - Optional annual start date in 'MM-DD' format (omitted when anytime)
 * @property {string} [motif] - Optional top-right corner decorative motif key
 * @property {boolean} [isActive] - Whether this preset participates in seasonal reminder notifications (default: true)
 * @property {string} [illustrationId] - Optional built-in illustration library ID (decoupled from preset identity)
 * @property {string} [illustrationUrl] - Optional custom corner illustration image URL or data URL
 * @property {string} [illustrationPrompt] - Prompt used to generate custom corner illustration art
 * @property {boolean} [isCustom] - True when created locally by the user
 * @property {boolean} [isBuiltInOverride] - True when a built-in default preset has been customized in place
 * @property {string} [createdAt] - Optional ISO-8601 creation timestamp
 */

/**
 * @typedef {'preset-upcoming' | 'swap-due' | 'taste-calibration' | 'system'} NotificationKind
 */

/**
 * @typedef {Object} AppNotification
 * @property {string} id - Unique notification ID
 * @property {NotificationKind} kind - Notification category
 * @property {string} title - Short headline
 * @property {string} message - Descriptive notification summary
 * @property {string} [alertKey] - Deduplication key (e.g. `preset-start::<id>::<year>-<MM-DD>` or `swap::<rotId>::<startedAt>`)
 * @property {string} [presetId] - Optional linked preset ID
 * @property {string} [rotationId] - Optional linked rotation shelf ID
 * @property {string} [profileId] - Optional linked reader profile ID
 * @property {number} [daysRemaining] - Days remaining until start/swap when relevant
 * @property {string} createdAt - ISO-8601 creation timestamp
 * @property {string} [readAt] - ISO-8601 timestamp when read in Notification Center
 * @property {boolean} [dismissed] - True if hidden from active banner reminders while preserved in history
 */

/**
 * @typedef {Object} LibrarianProfileMemory
 * @property {string} profileId - Owning ChildProfile ID
 * @property {boolean} [memoryEnabled] - Whether Bunko actively learns from feedback for this profile (default true)
 * @property {string[]} likedBookIds - Book IDs positively rated or liked with Bunko
 * @property {string[]} dislikedBookIds - Book IDs disliked or skipped with Bunko
 * @property {string[]} acceptedBookIds - Book IDs added to library/wishlist/rotation from Bunko
 * @property {string[]} rejectedBookIds - Book IDs dismissed from Bunko suggestions
 * @property {string[]} exploredTopics - Topics/moods explored in Bunko conversations
 * @property {string[]} preferredAuthors - Authors reinforced by positive interactions
 * @property {string[]} preferredGenres - Genres/tags reinforced by positive interactions
 * @property {string[]} preferredTones - Mood/tone descriptors that resonated
 * @property {string[]} avoidedTopics - Topics/tags downweighted from dislikes/dismissals
 * @property {string[]} resonatingSuggestionStyles - Suggestion formats (e.g. 'unexpected-pairing', 'reading-path') that received positive feedback
 * @property {string} updatedAt - ISO-8601 timestamp
 */

/**
 * @typedef {Object} LibrarianBookPick
 * @property {string} key - Stable unique item key within message
 * @property {string} [bookId] - Existing library Book ID when grounded in household catalog
 * @property {string} title - Book title
 * @property {string[]} authors - Author names
 * @property {string} [coverUrl] - Cover image URL
 * @property {string} [spineColor] - Fallback spine color
 * @property {string} [format] - Book binding format
 * @property {string} [readingStage] - Reading stage
 * @property {number} [ageMin]
 * @property {number} [ageMax]
 * @property {number} [pageCount]
 * @property {number} [publishedYear]
 * @property {string[]} [tags]
 * @property {string} [seriesName]
 * @property {'owned' | 'wishlist' | 'interested' | 'library' | 'external'} matchSource
 * @property {string} whyText - Concise Bunko rationale tying back to reader/collection
 * @property {'liked' | 'disliked' | null} [feedback] - User feedback recorded on this pick
 * @property {Record<string, any>} [candidate] - Optional external BookCandidate payload for one-tap wishlist/library add
 */

/**
 * @typedef {Object} LibrarianMessage
 * @property {string} id
 * @property {'user' | 'bunko'} role
 * @property {string} text
 * @property {string} createdAt
 * @property {string} [intent]
 * @property {string} [category]
 * @property {string} [styleTag]
 * @property {LibrarianBookPick[]} [bookCards]
 * @property {{ title: string, explanation: string, sharedThread: string, books: LibrarianBookPick[] }} [unexpectedPairing]
 * @property {{ title: string, summary: string, steps: Array<{ stepNumber: number, label: string, book: LibrarianBookPick, why: string }> }} [readingPath]
 * @property {{ bookA: LibrarianBookPick, bookB: LibrarianBookPick, dimensions: Array<{ label: string, valueA: string, valueB: string }>, verdict: string }} [comparison]
 * @property {{ title: string, description: string, objective: string, bookIds: string[], preferredTags: string[], swapDays: number, cooldownDays: number, reasonsByBookId: Record<string, string>, appliedRotationId?: string }} [rotationProposal]
 * @property {{ title: string, books: LibrarianBookPick[] }} [wishlistProposal]
 * @property {{ totalOwned: number, unreadCount: number, forgottenCount: number, wishlistCount: number, topThemes: Array<{ tag: string, count: number }>, formatBreakdown: Array<{ label: string, count: number }>, gaps: string[], patterns: string[], seriesGaps: Array<{ seriesName: string, ownedTitles: string[] }> }} [libraryStats]
 * @property {{ prompt: string, query: string, targetAction: string, options: Array<{ id: string, label: string, sublabel?: string, bookId?: string, kind: 'book' | 'author' | 'genre' }> }} [disambiguation]
 * @property {string[]} [followUpSuggestions]
 * @property {string} [offlineNotice]
 * @property {boolean} [isEmptyLibraryState]
 * @property {boolean} [isZeroMatchState]
 * @property {boolean} [isErrorState]
 * @property {'liked' | 'disliked' | null} [messageFeedback]
 */

/**
 * @typedef {Object} LibrarianConversation
 * @property {string} id
 * @property {string} profileId
 * @property {string} title
 * @property {string} [category]
 * @property {LibrarianMessage[]} messages
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/**
 * @typedef {Object} AppState
 * @property {number} schemaVersion - Storage schema version
 * @property {string} activeProfileId - Currently selected ChildProfile ID
 * @property {ChildProfile[]} profiles - All child profiles
 * @property {Book[]} books - Family book catalog
 * @property {RotationList[]} rotations - Saved and active rotation lists
 * @property {RotationPreset[]} [customPresets] - User-defined rotation collection presets
 * @property {Record<string, RotationPreset>} [presetOverrides] - In-place edits to built-in default presets keyed by preset ID
 * @property {AppNotification[]} [notifications] - Persistent notification alerts and history log
 * @property {Array<any>} [aiRecommendations] - Curated AI book recommendations for active reader
 * @property {string} [aiRecommendationsPrompt] - Active custom prompt/mood query for AI recommendations
 * @property {string} [aiRecommendationsGoal] - Selected recommendation goal ('gaps' | 'similar-favorites' | 'next-stage' | 'custom')
 * @property {string} [aiRecommendationsGeneratedAt] - ISO timestamp when current recommendations were generated
 * @property {Record<string, { lastAutoQueryAt?: string }>} [discoveryQueryStateByProfile] - Per-profile timestamps for automatic Home discovery throttling
 * @property {Record<string, LibrarianProfileMemory>} [librarianMemoryByProfile] - Per-profile Bunko AI Librarian learned taste memory
 * @property {Record<string, LibrarianConversation[]>} [librarianConversationsByProfile] - Per-profile Bunko conversation history
 * @property {AppSettings} settings - User preferences
 * @property {string} updatedAt - Last state persistence ISO timestamp
 */

export const CURRENT_SCHEMA_VERSION = 2;

/**
 * Escapes unsafe characters before interpolating into HTML templates.
 * @param {string | number | undefined | null} value
 * @returns {string}
 */
export function escapeHtml(value) {
  if (value === undefined || value === null) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates a collision-resistant local identifier with a domain prefix.
 * @param {string} prefix
 * @returns {string}
 */
export function createId(prefix) {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${randomPart}`;
}

/**
 * Parses a calendar date (`YYYY-MM-DD` or ISO timestamp or `Date`) into `{ year, month, day }`
 * without local-timezone midnight drift.
 * @param {string | Date | undefined | null} input
 * @returns {{ year: number, month: number, day: number } | null}
 */
function parseCalendarParts(input) {
  if (!input) return null;
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    return {
      year: input.getUTCFullYear(),
      month: input.getUTCMonth() + 1,
      day: input.getUTCDate(),
    };
  }
  const str = String(input).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Validates and normalizes a `YYYY-MM-DD` birth date string.
 * @param {string | undefined | null} rawBirthDate
 * @param {string | Date} [referenceDate]
 * @returns {{ valid: boolean, birthDate: string, error?: string }}
 */
export function normalizeBirthDate(rawBirthDate, referenceDate = new Date()) {
  const cleaned = String(rawBirthDate || '').trim();
  if (!cleaned) {
    return { valid: true, birthDate: '' };
  }
  const parts = parseCalendarParts(cleaned);
  if (!parts) {
    return {
      valid: false,
      birthDate: '',
      error: 'Enter a valid birth date in YYYY-MM-DD format.',
    };
  }
  const ref = parseCalendarParts(referenceDate) || parseCalendarParts(new Date());
  if (ref) {
    const birthNum = parts.year * 10000 + parts.month * 100 + parts.day;
    const refNum = ref.year * 10000 + ref.month * 100 + ref.day;
    if (birthNum > refNum) {
      return {
        valid: false,
        birthDate: '',
        error: 'Birth date cannot be in the future.',
      };
    }
  }
  const yyyy = String(parts.year).padStart(4, '0');
  const mm = String(parts.month).padStart(2, '0');
  const dd = String(parts.day).padStart(2, '0');
  return { valid: true, birthDate: `${yyyy}-${mm}-${dd}` };
}

/**
 * Computes completed years of age from a `YYYY-MM-DD` birth date relative to `referenceDate`.
 * Returns `null` if `birthDate` is invalid or in the future.
 * @param {string | undefined | null} birthDate
 * @param {string | Date} [referenceDate]
 * @returns {number | null}
 */
export function computeAgeFromBirthDate(birthDate, referenceDate = new Date()) {
  const dob = parseCalendarParts(birthDate);
  const ref = parseCalendarParts(referenceDate);
  if (!dob || !ref) return null;

  let years = ref.year - dob.year;
  if (ref.month < dob.month || (ref.month === dob.month && ref.day < dob.day)) {
    years -= 1;
  }
  if (years < 0) return null;
  return Math.min(120, years);
}

/**
 * Computes completed months of age from a `YYYY-MM-DD` birth date relative to `referenceDate`.
 * Useful for displaying baby/toddler ages under 24 months.
 * @param {string | undefined | null} birthDate
 * @param {string | Date} [referenceDate]
 * @returns {number | null}
 */
export function computeAgeMonthsFromBirthDate(birthDate, referenceDate = new Date()) {
  const dob = parseCalendarParts(birthDate);
  const ref = parseCalendarParts(referenceDate);
  if (!dob || !ref) return null;

  let months = (ref.year - dob.year) * 12 + (ref.month - dob.month);
  if (ref.day < dob.day) {
    months -= 1;
  }
  return months < 0 ? null : months;
}

/**
 * Returns the effective integer age in years for a profile, preferring dynamic `birthDate` computation.
 * @param {Pick<ChildProfile, 'age' | 'birthDate'>} profile
 * @param {string | Date} [referenceDate]
 * @returns {number}
 */
export function getEffectiveProfileAge(profile, referenceDate = new Date()) {
  if (profile.birthDate) {
    const computed = computeAgeFromBirthDate(profile.birthDate, referenceDate);
    if (computed !== null) return computed;
  }
  return Math.max(0, Math.min(120, Math.trunc(Number(profile.age) || 0)));
}

/**
 * Formats a concise human age label for a reader profile (e.g. `Age 4` or `14 mos` for babies/toddlers).
 * @param {Pick<ChildProfile, 'age' | 'birthDate'>} profile
 * @param {string | Date} [referenceDate]
 * @returns {string}
 */
export function formatProfileAgeLabel(profile, referenceDate = new Date()) {
  if (profile.birthDate) {
    const months = computeAgeMonthsFromBirthDate(profile.birthDate, referenceDate);
    if (months !== null && months < 24) {
      return months <= 1 ? '1 mo' : `${months} mos`;
    }
  }
  const years = getEffectiveProfileAge(profile, referenceDate);
  return `Age ${years}`;
}

/**
 * Suggests an initial reading stage based on a reader's age in years.
 * @param {number} ageYears
 * @returns {ReadingStage}
 */
export function inferReadingStageFromAge(ageYears) {
  if (ageYears < 2) return 'board-toddler';
  if (ageYears <= 4) return 'picture-book';
  if (ageYears <= 7) return 'early-reader';
  if (ageYears <= 9) return 'chapter-book';
  if (ageYears <= 12) return 'middle-grade';
  if (ageYears <= 17) return 'teen-ya';
  return 'adult';
}

/**
 * Strips hyphens/spaces and validates ISBN-10 or ISBN-13 checksums, normalizing valid ISBN-10 to ISBN-13.
 * @param {string} rawInput
 * @returns {{ valid: boolean, isbn13: string, isbn10?: string, error?: string }}
 */
export function normalizeIsbn(rawInput) {
  const cleaned = String(rawInput || '')
    .trim()
    .replace(/[-\s]/g, '')
    .toUpperCase();

  if (!cleaned) {
    return { valid: true, isbn13: '' };
  }

  if (/^\d{9}[\dX]$/.test(cleaned)) {
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      sum += (10 - i) * Number(cleaned[i]);
    }
    sum += cleaned[9] === 'X' ? 10 : Number(cleaned[9]);
    if (sum % 11 !== 0) {
      return { valid: false, isbn13: '', error: 'Invalid ISBN-10 check digit.' };
    }
    const core = `978${cleaned.slice(0, 9)}`;
    const check13 = computeIsbn13CheckDigit(core);
    return { valid: true, isbn13: `${core}${check13}`, isbn10: cleaned };
  }

  if (/^\d{13}$/.test(cleaned)) {
    if (!cleaned.startsWith('978') && !cleaned.startsWith('979')) {
      return { valid: false, isbn13: '', error: 'ISBN-13 must start with 978 or 979.' };
    }
    const expected = computeIsbn13CheckDigit(cleaned.slice(0, 12));
    if (expected !== cleaned[12]) {
      return { valid: false, isbn13: '', error: 'Invalid ISBN-13 check digit.' };
    }
    const derivedIsbn10 = computeIsbn10FromIsbn13(cleaned);
    return {
      valid: true,
      isbn13: cleaned,
      ...(derivedIsbn10 ? { isbn10: derivedIsbn10 } : {}),
    };
  }

  return {
    valid: false,
    isbn13: '',
    error: 'Enter a valid 10-digit or 13-digit ISBN (hyphens optional), or leave blank.',
  };
}

/**
 * Computes the 13th check digit for a 12-digit ISBN prefix.
 * @param {string} prefix12
 * @returns {string}
 */
export function computeIsbn13CheckDigit(prefix12) {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(prefix12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const remainder = (10 - (sum % 10)) % 10;
  return String(remainder);
}

/**
 * Derives the mathematical 10-digit ISBN from a valid `978`-prefixed ISBN-13.
 * Returns `undefined` for `979` ISBNs (which have no ISBN-10 equivalent) or invalid inputs.
 * @param {string} isbn13
 * @returns {string | undefined}
 */
export function computeIsbn10FromIsbn13(isbn13) {
  const cleaned = String(isbn13 || '').replace(/[-\s]/g, '');
  if (!/^978\d{10}$/.test(cleaned)) return undefined;
  const core9 = cleaned.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += (10 - i) * Number(core9[i]);
  }
  const rem = (11 - (sum % 11)) % 11;
  const check = rem === 10 ? 'X' : String(rem);
  return `${core9}${check}`;
}

/** @type {Record<string, string>} */
const CANONICAL_LANGUAGE_MAP = {
  en: 'english',
  eng: 'english',
  english: 'english',
  ingles: 'english',
  inglese: 'english',
  es: 'spanish',
  spa: 'spanish',
  spanish: 'spanish',
  espanol: 'spanish',
  castellano: 'spanish',
  spagnolo: 'spanish',
  fr: 'french',
  fre: 'french',
  fra: 'french',
  french: 'french',
  francais: 'french',
  frances: 'french',
  francese: 'french',
  it: 'italian',
  ita: 'italian',
  italian: 'italian',
  italiano: 'italian',
  de: 'german',
  ger: 'german',
  deu: 'german',
  german: 'german',
  deutsch: 'german',
  aleman: 'german',
  tedesco: 'german',
  pt: 'portuguese',
  por: 'portuguese',
  portuguese: 'portuguese',
  portugues: 'portuguese',
  portoghese: 'portuguese',
  ca: 'catalan',
  cat: 'catalan',
  catalan: 'catalan',
  catala: 'catalan',
  nl: 'dutch',
  dut: 'dutch',
  nld: 'dutch',
  dutch: 'dutch',
  ja: 'japanese',
  jpn: 'japanese',
  japanese: 'japanese',
  zh: 'chinese',
  chi: 'chinese',
  zho: 'chinese',
  chinese: 'chinese',
  ko: 'korean',
  kor: 'korean',
  korean: 'korean',
  ar: 'arabic',
  ara: 'arabic',
  arabic: 'arabic',
  ru: 'russian',
  rus: 'russian',
  russian: 'russian',
  sv: 'swedish',
  swe: 'swedish',
  swedish: 'swedish',
  pl: 'polish',
  pol: 'polish',
  polish: 'polish',
  la: 'latin',
  lat: 'latin',
  latin: 'latin',
};

const OMITTED_LANGUAGE_TOKENS = new Set([
  '',
  'bilingual',
  'bilingue',
  'multilingual',
  'und',
  'unknown',
  'zxx',
  'mul',
]);

/**
 * Normalizes a single raw language code or label (`'en'`, `'spa'`, `'/languages/fre'`, `'English'`)
 * to a canonical lowercase language name (`'english'`, `'spanish'`, `'french'`).
 * Drops non-language placeholders such as `'bilingual'` or `'und'`.
 * @param {unknown} rawToken
 * @returns {string}
 */
export function normalizeLanguageToken(rawToken) {
  if (typeof rawToken !== 'string') return '';
  const cleaned = rawToken
    .trim()
    .toLowerCase()
    .replace(/^\/languages\//, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
  if (!cleaned || OMITTED_LANGUAGE_TOKENS.has(cleaned)) return '';
  if (CANONICAL_LANGUAGE_MAP[cleaned]) {
    return CANONICAL_LANGUAGE_MAP[cleaned];
  }
  const subtag = cleaned.split(/[-_]/)[0];
  if (CANONICAL_LANGUAGE_MAP[subtag]) {
    return CANONICAL_LANGUAGE_MAP[subtag];
  }
  if (/^[a-z][a-z\s-]{1,28}$/.test(cleaned) && !OMITTED_LANGUAGE_TOKENS.has(cleaned)) {
    return cleaned;
  }
  return '';
}

/**
 * Parses a raw language field (string, comma-delimited string, or array of codes/Open Library objects)
 * into a deduplicated, alphabetically sorted list of canonical lowercase language names.
 * @param {unknown} rawLanguage
 * @returns {string[]}
 */
export function normalizeBookLanguageList(rawLanguage) {
  /** @type {string[]} */
  const rawTokens = [];
  const pushString = (/** @type {string} */ value) => {
    for (const part of value.split(/[,;/&|\n]+/)) {
      const trimmed = part.trim();
      if (trimmed) rawTokens.push(trimmed);
    }
  };

  if (typeof rawLanguage === 'string') {
    pushString(rawLanguage);
  } else if (Array.isArray(rawLanguage)) {
    for (const entry of rawLanguage) {
      if (typeof entry === 'string') {
        pushString(entry);
      } else if (entry && typeof entry === 'object' && typeof entry.key === 'string') {
        pushString(entry.key);
      }
    }
  }

  /** @type {Set<string>} */
  const out = new Set();
  for (const tok of rawTokens) {
    const normalized = normalizeLanguageToken(tok);
    if (normalized) out.add(normalized);
  }
  return Array.from(out).sort((a, b) => a.localeCompare(b));
}

/**
 * Normalizes a raw language value into a canonical sorted comma-separated string
 * (e.g. `'english'`, `'english, spanish'`, or `''`).
 * @param {unknown} rawLanguage
 * @returns {string}
 */
export function normalizeBookLanguage(rawLanguage) {
  return normalizeBookLanguageList(rawLanguage).join(', ');
}

/**
 * Formats a book's canonical language string into display labels (`'English'`, `'French, Spanish'`, `''`).
 * @param {unknown} rawLanguage
 * @returns {string}
 */
export function formatBookLanguage(rawLanguage) {
  const list = normalizeBookLanguageList(rawLanguage);
  if (list.length === 0) return '';
  return list
    .map((lang) =>
      lang
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
    )
    .join(', ');
}

/**
 * Infers a normalized non-English language tag from an ISBN-13 registration group prefix
 * (e.g. `978-84` Spain, `978-607`/`978-950` LatAm -> `'spanish'`; `978-88`/`979-12` Italy -> `'italian'`).
 * @param {string | undefined | null} isbn13
 * @returns {string}
 */
export function inferLanguageTagFromIsbn(isbn13) {
  const cleaned = String(isbn13 || '').replace(/[-\s]/g, '');
  if (!/^\d{13}$/.test(cleaned)) return '';
  if (
    cleaned.startsWith('97884') ||
    cleaned.startsWith('978607') ||
    cleaned.startsWith('978950') ||
    cleaned.startsWith('978956') ||
    cleaned.startsWith('978958') ||
    cleaned.startsWith('978987')
  ) {
    return 'spanish';
  }
  if (cleaned.startsWith('97888') || cleaned.startsWith('97912')) {
    return 'italian';
  }
  if (cleaned.startsWith('9782') || cleaned.startsWith('97910')) {
    return 'french';
  }
  if (cleaned.startsWith('9783')) {
    return 'german';
  }
  if (
    cleaned.startsWith('97885') ||
    cleaned.startsWith('978972') ||
    cleaned.startsWith('978989')
  ) {
    return 'portuguese';
  }
  return '';
}

/**
 * Formats ReadingStage into concise human prose.
 * @param {ReadingStage} stage
 * @returns {string}
 */
export function formatReadingStage(stage) {
  switch (stage) {
    case 'board-toddler':
      return 'Board & Toddler';
    case 'picture-book':
      return 'Picture Book';
    case 'early-reader':
      return 'Early Reader';
    case 'chapter-book':
      return 'Chapter Book';
    case 'middle-grade':
      return 'Middle Grade';
    case 'teen-ya':
      return 'Teen / YA';
    case 'adult':
      return 'Adult Reader';
    default:
      return 'Picture Book';
  }
}

/**
 * Formats an optional `[ageMin, ageMax]` range cleanly (`"Ages 3+"`, `"Ages 2–6"`, or `""` when unset).
 * @param {number | undefined | null} ageMin
 * @param {number | undefined | null} ageMax
 * @param {{ withPrefix?: boolean, withYrs?: boolean, emptyLabel?: string }} [options]
 * @returns {string}
 */
export function formatBookAgeLabel(ageMin, ageMax, options = {}) {
  const { withPrefix = true, withYrs = false, emptyLabel = '' } = options;
  if (typeof ageMin !== 'number' || !Number.isFinite(ageMin)) {
    return emptyLabel;
  }
  const hasMax = typeof ageMax === 'number' && Number.isFinite(ageMax);
  const core =
    !hasMax || ageMax >= 99
      ? `${ageMin}+`
      : ageMin === ageMax
        ? `${ageMin}`
        : `${ageMin}–${ageMax}`;
  if (withYrs) {
    return `${withPrefix ? 'Ages ' : ''}${core} yrs`;
  }
  return `${withPrefix ? 'Ages ' : ''}${core}`;
}

/**
 * Formats BookFormat into concise human prose.
 * @param {BookFormat} format
 * @returns {string}
 */
export function formatBookBinding(format) {
  switch (format) {
    case 'board-book':
      return 'Board Book';
    case 'hardcover':
      return 'Hardcover';
    case 'paperback':
      return 'Paperback';
    default:
      return 'Hardcover';
  }
}

const VALID_COLLECTION_STATUSES = new Set(['owned', 'wishlist', 'interested', 'library']);
const VALID_BOOK_CONDITIONS = new Set(['good', 'torn', 'broken', 'retired']);
const OWNER_TONE_PALETTE = ['teal', 'indigo', 'amber', 'rose', 'emerald'];

/**
 * Normalizes a raw collection/acquisition status, defaulting to `'owned'` for backwards compatibility.
 * @param {unknown} raw
 * @returns {CollectionStatus}
 */
export function normalizeCollectionStatus(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (VALID_COLLECTION_STATUSES.has(val)) {
    return /** @type {CollectionStatus} */ (val);
  }
  return 'owned';
}

/**
 * Formats a `CollectionStatus` into concise human-readable UI prose.
 * @param {CollectionStatus | undefined} status
 * @returns {string}
 */
export function formatCollectionStatus(status) {
  switch (normalizeCollectionStatus(status)) {
    case 'wishlist':
      return 'Wishlist';
    case 'interested':
      return 'Discovery';
    case 'library':
      return 'Library Loan';
    case 'owned':
    default:
      return 'Owned';
  }
}

/**
 * Normalizes a book's physical/lifecycle state, defaulting to `'good'` for backwards compatibility.
 * @param {unknown} raw
 * @returns {BookCondition}
 */
export function normalizeBookCondition(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (VALID_BOOK_CONDITIONS.has(val)) {
    return /** @type {BookCondition} */ (val);
  }
  return 'good';
}

/**
 * Formats a `BookCondition` into concise human-readable UI prose.
 * @param {BookCondition | undefined} condition
 * @returns {string}
 */
export function formatBookCondition(condition) {
  switch (normalizeBookCondition(condition)) {
    case 'torn':
      return 'Torn';
    case 'broken':
      return 'Broken';
    case 'retired':
      return 'Retired';
    case 'good':
    default:
      return 'Good';
  }
}

/**
 * Determines whether a book is physically available at home and playable for active shelf rotations.
 * Books in `'wishlist'` or `'interested'` (not at home yet) or in `'broken'` / `'retired'` state
 * are excluded from automatic rotation shelves and off-shelf recommendations.
 * @param {Pick<Book, 'collectionStatus' | 'condition' | 'excludeFromRotations'> | null | undefined} book
 * @returns {boolean}
 */
export function isBookRotatable(book) {
  if (!book) return false;
  if (Boolean(book.excludeFromRotations)) return false;
  const status = normalizeCollectionStatus(book.collectionStatus);
  const condition = normalizeBookCondition(book.condition);
  const availableAtHome = status === 'owned' || status === 'library';
  const usableCondition = condition === 'good' || condition === 'torn';
  return availableAtHome && usableCondition;
}

/**
 * Deduplicates and trims a list of book owner keys/labels (profile IDs, `'shared'`, or custom names).
 * @param {unknown} rawOwners
 * @returns {string[]}
 */
export function normalizeOwnersList(rawOwners) {
  if (!Array.isArray(rawOwners)) return [];
  /** @type {string[]} */
  const out = [];
  /** @type {Set<string>} */
  const seenLower = new Set();

  for (const item of rawOwners) {
    const raw = String(item || '').trim().slice(0, 48);
    if (!raw) continue;
    const canonical = raw.toLowerCase() === 'shared' ? 'shared' : raw;
    const dedupeKey = canonical.toLowerCase();
    if (seenLower.has(dedupeKey)) continue;
    seenLower.add(dedupeKey);
    out.push(canonical);
    if (out.length >= 6) break;
  }
  return out;
}

/**
 * Computes a 1–2 character uppercase initial monogram from an owner name (e.g. `"Leo"` -> `"L"`, `"Grandma's House"` -> `"GH"`).
 * @param {string} label
 * @returns {string}
 */
export function computeOwnerInitials(label) {
  const words = String(label || '')
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/^[^a-zA-Z0-9]+/, ''))
    .filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0][0].toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/**
 * Resolves a book's `owners` array against `ChildProfile[]` into structured badge descriptors.
 * @param {Pick<Book, 'owners'> | null | undefined} book
 * @param {ChildProfile[]} [profiles]
 * @returns {Array<{ key: string, label: string, shortInitial: string, tone: string, isProfile: boolean }>}
 */
export function resolveBookOwnerBadges(book, profiles = []) {
  const owners = normalizeOwnersList(book?.owners);
  if (owners.length === 0) return [];

  const profileById = new Map((profiles || []).map((p) => [p.id, p]));

  return owners.map((ownerKey) => {
    const matchedProfile = profileById.get(ownerKey);
    if (matchedProfile) {
      return {
        key: matchedProfile.id,
        label: matchedProfile.name,
        shortInitial: computeOwnerInitials(matchedProfile.name),
        tone: matchedProfile.avatarTone || 'teal',
        isProfile: true,
      };
    }

    if (ownerKey.toLowerCase() === 'shared') {
      return {
        key: 'shared',
        label: 'Shared',
        shortInitial: 'S',
        tone: 'emerald',
        isProfile: false,
      };
    }

    let hash = 0;
    for (let i = 0; i < ownerKey.length; i++) {
      hash = (hash * 31 + ownerKey.charCodeAt(i)) >>> 0;
    }
    const tone = OWNER_TONE_PALETTE[hash % OWNER_TONE_PALETTE.length];
    return {
      key: ownerKey,
      label: ownerKey,
      shortInitial: computeOwnerInitials(ownerKey),
      tone,
      isProfile: false,
    };
  });
}

/**
 * Returns the 1..5 star rating for a specific reader profile, falling back to legacy `book.userRating`
 * only when the book has not yet recorded per-reader `userRatings`.
 *
 * @param {Pick<Book, 'userRating' | 'userRatings'> | null | undefined} book
 * @param {string | null | undefined} profileId
 * @returns {number}
 */
export function getBookUserRating(book, profileId) {
  if (!book) return 0;
  if (book.userRatings && typeof book.userRatings === 'object') {
    if (profileId && typeof book.userRatings[profileId] === 'number') {
      const val = Math.trunc(book.userRatings[profileId]);
      return val >= 1 && val <= 5 ? val : 0;
    }
    return 0;
  }
  if (typeof book.userRating === 'number') {
    const legacy = Math.trunc(book.userRating);
    return legacy >= 1 && legacy <= 5 ? legacy : 0;
  }
  return 0;
}

const VALID_TAG_ORIGINS = new Set(['provider', 'ai', 'rules', 'manual']);

/**
 * Resolves the provenance origin (`'provider' | 'ai' | 'rules' | 'manual'`) for a book's tag,
 * falling back cleanly for legacy/seed records based on `book.sources`.
 *
 * @param {Pick<Book, 'tagOrigins' | 'sources'> | null | undefined} book
 * @param {string} tag
 * @returns {TagOrigin}
 */
export function resolveBookTagOrigin(book, tag) {
  const explicit = book?.tagOrigins?.[tag];
  if (explicit && VALID_TAG_ORIGINS.has(explicit)) {
    return explicit;
  }
  const sources = Array.isArray(book?.sources) ? book.sources : [];
  const providers = new Set(
    sources.map((s) => String(s?.provider || '').trim().toLowerCase()).filter(Boolean)
  );
  if (providers.has('google-books') || providers.has('open-library')) {
    return 'provider';
  }
  if (Array.from(providers).some((p) => p.startsWith('ai:'))) {
    return 'ai';
  }
  if (providers.has('manual') && !providers.has('seed')) {
    return 'manual';
  }
  return 'rules';
}


