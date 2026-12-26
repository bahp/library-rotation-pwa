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
 * @typedef {'framed' | 'full-bleed' | 'borderless'} BookCardFrame
 */

/**
 * @typedef {'sharp' | 'rounded'} CoverCornerStyle
 */

/**
 * @typedef {'title' | 'author' | 'year' | 'pages' | 'age' | 'format' | 'usage'} BookCardMetaField
 */

/**
 * @typedef {'library' | 'homeShelf' | 'homeSuggested' | 'rotations'} BookCardSectionKey
 */

/**
 * @typedef {'full' | 'short' | 'pill'} BookCardAgeFormat
 */

/**
 * @typedef {'left' | 'center'} BookCardTextAlign
 */

/**
 * @typedef {'ownership' | 'reason'} BookCardSuggestionHintField
 */

/**
 * @typedef {BookCardSuggestionHintField[]} BookCardSuggestionHintMode
 */

/**
 * @typedef {Object} BookCardDisplayConfig
 * @property {BookCardSize} [size]
 * @property {number} [customWidth]
 * @property {CoverAspectRatio} [aspectRatio]
 * @property {CoverCornerStyle} [coverCorners]
 * @property {BookCardInfoPlacement} [infoPlacement]
 * @property {BookCardFrame} [cardFrame]
 * @property {boolean} [showCoverOverlays]
 * @property {BookCardMetaField[]} [fields]
 * @property {BookCardAgeFormat} [ageFormat]
 * @property {BookCardTextAlign} [textAlign]
 * @property {BookCardSuggestionHintMode} [suggestionHint]
 */

/**
 * @typedef {'floating' | 'full'} BottomNavStyle
 */

/**
 * @typedef {'minimal' | 'classic'} TopNavStyle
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
 * @property {string} provider - Identifier such as 'manual', 'seed', 'google-books', 'open-library', 'wikidata', 'wikipedia', 'gemini'
 * @property {string} [externalId] - Provider-specific record ID
 * @property {string} [workKey] - Normalized Open Library Work key (e.g. '/works/OL45804W')
 * @property {string} [qid] - Normalized Wikidata entity QID (e.g. 'Q12345')
 * @property {string} fetchedAt - ISO-8601 timestamp
 * @property {Record<string, unknown>} [rawPayload] - Optional transient raw payload during ingestion (archived into book_payloads store)
 */

/**
 * @typedef {'rule' | 'openlibrary' | 'wikipedia' | 'wikidata' | 'gemini' | 'curated' | 'manual'} BookTagSource
 */

/**
 * @typedef {'high' | 'medium'} BookTagConfidence
 */

/**
 * Structured book tag with full source attribution & rule-debug detail.
 * @typedef {Object} BookTag
 * @property {string} slug - Canonical lowercase hyphenated slug
 * @property {string} label - Human-friendly display label
 * @property {BookTagSource} source - Authoritative source for this tag
 * @property {string} [detail] - Rule ID + matched token + field, or upstream provider field
 * @property {BookTagConfidence} [confidence] - Confidence tier ('high' | 'medium')
 */

/**
 * @typedef {'manual' | 'curated' | 'openlibrary' | 'wikipedia' | 'wikidata' | 'google-books' | 'gemini' | 'rule' | 'seed'} BookMetadataSource
 */

/**
 * Structured series metadata.
 * @typedef {Object} BookSeries
 * @property {string} name - Series / collection name
 * @property {number | string} [number] - Book number / installment within the series
 * @property {BookMetadataSource} [source] - Metadata source providing the series
 */

/**
 * Structured target reading age guidance.
 * @typedef {Object} TargetAgeRange
 * @property {number} [min] - Minimum recommended age in years
 * @property {number} [max] - Maximum recommended age in years
 * @property {string} [label] - Human-readable label (e.g. 'Ages 3–6' or 'Grade 2–4')
 * @property {BookMetadataSource} [source] - Source of age guidance
 */

/**
 * Raw provider & Gemini payload archive entry persisted in IndexedDB `book_payloads`.
 * @typedef {Object} BookPayloadArchive
 * @property {string} bookId - Primary key referencing `books.id`
 * @property {string} updatedAt - ISO-8601 timestamp
 * @property {{
 *   fetchedAt: string,
 *   externalId?: string,
 *   volume?: Record<string, any>,
 *   searchItems?: Array<Record<string, any>>
 * }} [googleBooks]
 * @property {{
 *   fetchedAt: string,
 *   editionKey?: string,
 *   workKey?: string,
 *   edition?: Record<string, any>,
 *   work?: Record<string, any>,
 *   searchDoc?: Record<string, any>,
 *   ratings?: Record<string, any>
 * }} [openLibrary]
 * @property {{
 *   fetchedAt: string,
 *   pageTitle?: string,
 *   lang?: string,
 *   url?: string,
 *   summary?: Record<string, any>,
 *   extract?: Record<string, any>
 * }} [wikipedia]
 * @property {{
 *   fetchedAt: string,
 *   qid?: string,
 *   entity?: Record<string, any>,
 *   search?: Record<string, any>
 * }} [wikidata]
 * @property {{
 *   latestPromptVersion?: string,
 *   byPromptVersion: Record<string, {
 *     fetchedAt: string,
 *     promptVersion: string,
 *     model?: string,
 *     payload: Record<string, any>
 *   }>
 * }} [gemini]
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
 * Lean Core `Book` record persisted in IndexedDB `books` store.
 * @typedef {Object} Book
 * @property {string} id - Stable internal UUID/slug
 * @property {string} isbn13 - Normalized 13-digit ISBN (or empty string if unnumbered vintage book)
 * @property {string} [isbn10] - Optional 10-digit ISBN
 * @property {string} [openLibraryWorkKey] - Normalized Open Library Work key (e.g. '/works/OL45804W')
 * @property {string} [wikidataQid] - Normalized Wikidata QID (e.g. 'Q12345')
 * @property {string} title - Book title
 * @property {string} [subtitle] - Optional book subtitle
 * @property {string[]} authors - List of author names
 * @property {Array<{ name: string, role?: string }>} [contributors] - Optional contributor credits (illustrator, translator, editor)
 * @property {number} [publishedYear] - Publication year
 * @property {number} [pageCount] - Page count
 * @property {BookFormat} [format] - Optional physical binding format
 * @property {number} [ageMin] - Minimum recommended age in years (synced with targetAgeRange.min)
 * @property {number} [ageMax] - Maximum recommended age in years (synced with targetAgeRange.max)
 * @property {TargetAgeRange} [targetAgeRange] - Structured target age range with provenance
 * @property {ReadingStage} [readingStage] - Optional reading stage hint
 * @property {string} [readingLevelHint] - Human-readable reading complexity and read-aloud duration hint
 * @property {string[]} subjects - Normalized catalog subjects/categories from external providers
 * @property {BookTag[]} tags - Structured topic/theme tags with provenance & confidence
 * @property {CollectionStatus} [collectionStatus] - Acquisition/shelf status ('owned' default, 'wishlist', 'interested', 'library')
 * @property {BookCondition} [condition] - Physical book condition ('good' default, 'torn', 'broken', 'retired')
 * @property {boolean} [loved] - Legacy global favorite flag (superseded by lovedByProfileIds)
 * @property {string[]} [lovedByProfileIds] - Profile IDs that marked this book as loved
 * @property {string[]} [owners] - Assigned owners (ChildProfile IDs, 'shared', or custom labels)
 * @property {string} [coverUrl] - Optional verified cover image URL or data URL
 * @property {string} [summaryPitch] - Short 1-sentence editorial pitch shown to readers
 * @property {string} [synopsis] - Prioritized book synopsis / description prose
 * @property {string[]} [descriptionHighlights] - Short takeaway bullet highlights summarizing the book
 * @property {BookSeries} [series] - Structured series membership (name, optional number, source)
 * @property {string} [dominantColor] - Optional #RRGGBB hex extracted from cover art for dynamic card tinting
 * @property {string[]} [dominantColorSwatches] - Pre-sampled #RRGGBB palette swatches
 * @property {DynamicCoverTintMode} [dominantColorMode] - Extraction mode used when sampling dominantColor
 * @property {{ prominent?: string, dominant?: string, soft?: string }} [dominantColorByMode] - Pre-computed #RRGGBB tint per extraction mode for instant mode switching
 * @property {'auto' | 'manual'} [dominantColorSource] - Whether dominantColor was auto-extracted or manually chosen
 * @property {string} spineColor - Deterministic archival cloth palette key
 * @property {string} addedAt - ISO-8601 timestamp
 * @property {string} [lastRotatedAt] - ISO-8601 timestamp of most recent rotation inclusion
 * @property {number} [rotationCount] - Total number of times placed on a rotation shelf
 * @property {Array<{ rotatedAt: string, rotationId?: string, profileId?: string }>} [rotationHistory] - Bounded log of most recent shelf activations
 * @property {string} [lastReadAt] - ISO-8601 timestamp when most recently marked read
 * @property {string} [language] - Normalized language tag ('english', 'spanish', etc.)
 * @property {string | Record<string, unknown>} [dimensions] - Optional physical book dimensions
 * @property {string} [edition] - Optional edition label (e.g. 'First edition', '20th Anniversary')
 * @property {number} [estimatedValue] - User-entered estimated value of this copy
 * @property {string} [estimatedCurrency] - ISO currency code for estimatedValue (default 'USD')
 * @property {number} [listPriceAmount] - Publisher/catalog list or retail price amount
 * @property {string} [listPriceCurrency] - ISO currency code for catalog list price
 * @property {number} [averageRating] - Average rating from provider (e.g. 4.5)
 * @property {number} [ratingsCount] - Total number of ratings/votes
 * @property {'google-books' | 'open-library'} [averageRatingProvider] - Metadata source supplying community rating
 * @property {number} [editionCount] - Total editions known by provider
 * @property {string} [publisher] - Publisher name
 * @property {string} [previewLink] - Preview URL
 * @property {string} [discoveredAt] - ISO-8601 timestamp when saved automatically from a discovery/search query
 * @property {string} [discoveryQuery] - Search query or subject that surfaced this book
 * @property {string} [discoveryShelfKey] - Home shelf key that surfaced this book
 * @property {string} [discardedAt] - ISO-8601 timestamp when dismissed/discarded by user
 * @property {string[]} [discardedByProfileIds] - Profile IDs that dismissed/discarded this book
 * @property {Record<string, number>} [userRatings] - Per-reader star ratings keyed by ChildProfile ID (1 to 5 stars)
 * @property {boolean} [excludeFromRotations] - Exclude from automated shelf rotations
 * @property {BookNote[]} [bookNotes] - Multi-entry family quotes and reading notes with attribution
 * @property {BookAudioRecording[]} [recordings] - Family voice/reading audio clip metadata (blobs stored in IndexedDB)
 * @property {boolean} [needsScanReview] - True when newly scanned book awaits user verification
 * @property {string} [verifiedAt] - ISO-8601 timestamp when scan match was verified
 * @property {string} [book_key] - Optional canonical catalog book_key (e.g. normalized ISBN-13)
 * @property {SimilarBookNeighbor[]} [neighbors] - Optional precomputed similarity neighbors when available
 * @property {ProviderSource[]} sources - Compact metadata provenance list (without raw JSON blobs)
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
 * @typedef {'line' | 'corner'} HomeActiveRotationProgressStyle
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
 * @typedef {'all-books' | 'target-age-only'} HomeHubClickScope
 */

/**
 * @typedef {Object} ClientConfigCharacter
 * @property {string} id
 * @property {string} name
 * @property {string[]} aliases
 * @property {string[]} match_terms
 * @property {string[]} creator_ids
 * @property {string[]} tags
 * @property {string | null} image_url
 * @property {string | null} note
 */

/**
 * @typedef {Object} ClientConfigCreator
 * @property {string} id
 * @property {string} name
 * @property {string[]} aliases
 * @property {string[]} roles
 * @property {string[]} tags
 * @property {string | null} image_url
 * @property {string | null} note
 */

/**
 * @typedef {Object} ClientConfigSeries
 * @property {string} id
 * @property {string} name
 * @property {string[]} aliases
 * @property {string[]} match_terms
 * @property {string[]} book_keys
 * @property {string | null} image_url
 * @property {string | null} note
 */

/**
 * @typedef {Object} ClientConfigShelfSchedule
 * @property {{ start: string, end: string }} active_window
 * @property {boolean} [hide_outside_window]
 * @property {number} [priority_boost]
 */

/**
 * @typedef {Object} ClientConfigShelfRule
 * @property {string} id
 * @property {string} kind
 * @property {string} title
 * @property {string | null} [subtitle]
 * @property {string | null} [title_template]
 * @property {string | null} [badge]
 * @property {'owned' | 'unowned' | 'wishlist' | 'any'} [ownership]
 * @property {number} [max_items]
 * @property {number} [default_priority]
 * @property {boolean} [default_pinned]
 * @property {boolean} [default_hidden]
 * @property {string[]} [include_tags_any]
 * @property {string[]} [include_tags_all]
 * @property {string[]} [exclude_tags]
 * @property {string[]} [categories_any]
 * @property {string[]} [languages]
 * @property {number | null} [age_min_months]
 * @property {number | null} [age_max_months]
 * @property {string[]} [book_keys]
 * @property {string[]} [fallback_seed_book_keys]
 * @property {string | null} [role]
 * @property {string | null} [pinned_creator_id]
 * @property {string | null} [pinned_series_id]
 * @property {string | null} [pinned_character_id]
 * @property {string | null} [selection_mode]
 * @property {string | null} [sort_by]
 * @property {number | null} [min_days_since_last_read]
 * @property {number | null} [max_read_count]
 * @property {boolean} [require_favorite]
 * @property {ClientConfigShelfSchedule | null} [schedule]
 */

/**
 * @typedef {Object} ClientConfig
 * @property {number} schema_version
 * @property {ClientConfigCharacter[]} featured_characters
 * @property {ClientConfigCreator[]} featured_creators
 * @property {ClientConfigSeries[]} series
 * @property {ClientConfigShelfRule[]} shelves
 * @property {string[]} hidden_tags
 * @property {Array<{ id: string, label: string, description: string }>} similarity_presets
 */

/**
 * @typedef {'character' | 'author' | 'illustrator' | 'series'} HomeEntityHubKind
 */

/**
 * @typedef {Object} HomeEntityHubItem
 * @property {string} id
 * @property {HomeEntityHubKind} kind
 * @property {string} name
 * @property {string[]} aliases
 * @property {string[]} matchTerms
 * @property {string[]} roles
 * @property {string | null} imageUrl
 * @property {string[]} fallbackCoverUrls
 * @property {string | null} note
 * @property {string[]} tags
 * @property {string[]} creatorIds
 * @property {string[]} bookKeys
 * @property {number} totalCount
 * @property {number} ageMatchedCount
 * @property {number} ownedCount
 * @property {number} discoveryCount
 * @property {boolean} isCurated
 */

/**
 * @typedef {'circle' | 'square' | '4:3' | '3:4' | '2:3'} HomeHubImageAspect
 */

/**
 * @typedef {{ author: HomeHubImageAspect, illustrator: HomeHubImageAspect, character: HomeHubImageAspect, series: HomeHubImageAspect }} HomeHubImageAspectMap
 */

/**
 * @typedef {Object} DiscoverySettings
 * @property {number} candidatePoolSize - Candidate pool size to fetch per discovery run (20..150, default: 60)
 * @property {DiscoveryEmbeddingEngine} embeddingEngine - Embedding & semantic reranking engine
 * @property {boolean} useFlashQueryExpansion - Use Gemini Flash to expand queries/subjects with local fallback
 * @property {boolean} autoSaveQueriedAsSuggestions - Persist queried discovery/search candidates under Suggestions
 * @property {DiscoveryRecencyPreference} recencyPreference - Modern recency vs classic catalog balance
 * @property {number} [refreshIntervalHours] - Minimum hours between automatic Home discovery queries per profile (24 daily default, 12, 6, 0 always, -1 manual only)
 * @property {boolean} [filterHomeHubsByAge] - When true, filter Home character/author/illustrator/series hubs to those with >1 book fitting active reader target age
 * @property {HomeHubClickScope} [homeHubClickScope] - Whether clicking a Home hub opens all matching books or defaults to target age books
 * @property {HomeHubImageAspectMap} [homeHubImageAspect] - Per-hub image shape/aspect ratio for Author, Illustrator, Character, and Series carousels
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
 * @property {string[]} [searchLanguages] - Preferred ISO 639-1 book-search languages for external catalog providers (defaults to device/app language + English)
 * @property {string[]} [tasteCalibrationDefaultKeys] - Curated book IDs/ISBNs pinned as defaults for the onboarding Quick Book Taste check
 * @property {string} [householdName] - Optional parent or household display name
 * @property {string[]} [preferredBookTypes] - Selected book formats/types from onboarding
 * @property {OnboardingProgressState} [onboarding] - Guided first-time user onboarding progress
 * @property {boolean} [devModeUnlocked] - Unlocks Development & Testing tools in Settings
 * @property {boolean} [showMiniWizards] - Enable optional guided mini-wizards for new readers and new shelves
 * @property {ThemeMode} theme - UI color mode preference
 * @property {ThemePresetId} [themePreset] - Selected centralized theme preset
 * @property {BookDetailStyle} [bookDetailStyle] - Preferred Book Detail view ('compact' | 'editorial')
 * @property {'standard' | 'large'} [bookDetailCoverMode] - Cover size & scroll-shrink behavior in Book Details ('standard' | 'large')
 * @property {'cards' | 'flat'} [bookDetailSectionStyle] - Section framing in Book Details ('cards' boxed panels or 'flat' hairline-divided sections)
 * @property {boolean} [showBookDescription] - Show the About This Book synopsis section expanded in Book Details (default: true)
 * @property {BookViewMode} [bookViewMode] - Default shelf & catalog view ('grid' | 'list')
 * @property {BookCardSize} [bookCardSize] - Grid card density ('compact' | 'regular' | 'large' | 'custom')
 * @property {number} [bookCardCustomWidth] - Custom book card target width in pixels (88..260, default 136)
 * @property {BookCardInfoPlacement} [bookCardInfoPlacement] - Where metadata sits on cover cards ('below' | 'overlay' | 'cover-only')
 * @property {BookCardFrame} [bookCardFrame] - Card outer frame style ('framed' with margin, 'full-bleed' edge-to-edge top cover, or 'borderless' with shadow on cover only)
 * @property {boolean} [showBookCoverOverlays] - Show corner badges, loved hearts, and owner monograms on covers (default: true)
 * @property {'white' | 'tinted' | 'solid' | 'overlay'} [coverBadgeStyle] - Global cover badge backing style ('white' | 'tinted' | 'solid' | 'overlay', default: 'white')
 * @property {'none' | 'corners' | 'top'} [coverBadgeTopScrim] - Optional dark gradient scrim behind top cover badges ('none' | 'corners' | 'top', default: 'none')
 * @property {'inset' | 'flush'} [coverBadgePlacement] - Global cover badge edge spacing ('inset' with margin or 'flush' fixed to border, default: 'inset')
 * @property {'tab' | 'round'} [coverBadgeFlushShape] - Shape for flush-to-edge pills ('tab' corner tab or 'round' pill, default: 'tab')
 * @property {boolean} [showCoverBadgePill] - Show pill/tab backing behind cover badges (default: true)
 * @property {boolean} [showCoverBadgeBorder] - Show thin hairline border around cover badge pills/tabs (default: true)
 * @property {boolean} [coverBadgeKeepColor] - Keep each badge's configured icon color when using the overlay pill style (default: true)
 * @property {boolean} [showCoverOwners] - Show child owner initial monograms at the bottom-right corner of covers (default: false)
 * @property {Record<string, { enabled: boolean, icon: string, color: string, label: string, position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right', display: 'icon' | 'text' | 'both' }>} [coverBadgeConfig] - Per-badge visual overrides for book covers
 * @property {number} [coverBadgePaletteVersion] - Schema version for built-in cover badge default colors
 * @property {BookCardMetaField[]} [bookCardFields] - Ordered list of metadata fields displayed on book cards
 * @property {BookCardAgeFormat} [bookCardAgeFormat] - How age ranges display on book cards ('full' | 'short' | 'pill')
 * @property {BookCardTextAlign} [bookCardTextAlign] - Text alignment for book card details ('left' | 'center')
 * @property {BookCardSuggestionHintMode} [bookCardSuggestionHint] - Optional recommendation hint fields shown on Home suggestion cards (default: [])
 * @property {Partial<Record<BookCardSectionKey, BookCardDisplayConfig>>} [bookCardSectionOverrides] - Optional per-view card display overrides
 * @property {SidebarArtworkMode} [sidebarArtworkMode] - Sidebar decorative illustration style ('theme' | 'engraving' | 'illustration' | 'none')
 * @property {string} [sidebarArtworkId] - Selected sidebar illustration ID from the unified artwork library, or 'random' for daily rotation
 * @property {SidebarArtworkStyle} [sidebarArtworkStyle] - Visual integration treatment for sidebar artwork ('integrated' | 'natural' | 'muted')
 * @property {SidebarDividerStyle} [sidebarDividerStyle] - Separator above active reader card ('line' | 'laurel' | 'folio' | 'japanese' | 'minimal' | 'random')
 * @property {OnboardingLandingMode} [onboardingLandingMode] - Onboarding Step 0 layout ('slideshow' | 'compact')
 * @property {boolean} [nativeAppStyle] - Legacy combined native mobile chrome flag (default: true)
 * @property {boolean} [translucentTopBar] - Frosted translucent top app bar (default: true)
 * @property {TopNavStyle} [topNavStyle] - Mobile top navigation bar style ('minimal' | 'classic', default: 'minimal')
 * @property {boolean} [translucentBottomBar] - Frosted translucent bottom navigation bar (default: true)
 * @property {BottomNavStyle} [bottomNavStyle] - Mobile bottom dock geometry ('floating' | 'full', default: 'floating')
 * @property {BookCardShadowMode} [bookCardShadow] - Card & cover elevation shadow intensity ('none' | 'subtle' | 'elevated', default: 'subtle')
 * @property {boolean} [notificationsEnabled] - Opt-in flag for browser/swap reminders
 * @property {CoverAspectRatio} coverAspectRatio - Book cover display aspect ratio ('portrait' 3:4 or 'square' 1:1)
 * @property {CoverCornerStyle} [coverCorners] - Book cover corner geometry ('sharp' Waterstones-style or 'rounded')
 * @property {boolean} dynamicCoverTint - Lightly tint book card backgrounds with dominant cover art color (default: true)
 * @property {'circular' | 'linear'} [dynamicCoverTintStyle] - Shape of dynamic cover tint ('circular' behind cover or 'linear' top wash)
 * @property {'fixed' | 'scroll' | 'header'} [dynamicCoverTintBehavior] - Whether ambient cover tint stays fixed behind sheet, scrolls with header, or stops right before Format/Ages/Pages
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
 * @property {HomeActiveRotationProgressStyle} [homeActiveRotationProgressStyle] - Home active rotation progress style ('line' | 'corner')
 * @property {MatchingWeightsConfig} [matchingWeights] - Customizable recommendation, similarity, and rotation scoring weights
 * @property {TaggingRulesConfig} [taggingRules] - Customizable local rule-tagging overrides, extra keywords, and custom rules
 * @property {DiscoverySettings} [discoverySettings] - External discovery pool, embedding engine, recency, and shelf curation preferences
 * @property {string} [syncEndpointUrl] - Configurable HTTPS/localhost target endpoint URL for pushing books, overrides, and events
 * @property {string} [syncAuthToken] - Optional Bearer token sent to the configured sync endpoint (redacted from QA snapshots)
 * @property {boolean} [syncAutoPush] - Debounced push-on-change for explicit book additions, overrides, and interactions (default: true)
 * @property {boolean} [sync24hCatchUp] - Automatic bulk push when 24h has elapsed since last push (default: true)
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
 * @property {string} [restingLabel] - Explicit resting duration label (e.g. 'Resting 42d' or 'Never rotated')
 * @property {'owned' | 'wishlist' | 'interested' | 'library' | 'external'} matchSource
 * @property {string} whyText - Concise Bunko rationale tying back to reader/collection
 * @property {'liked' | 'disliked' | null} [feedback] - User feedback recorded on this pick
 * @property {Record<string, any>} [candidate] - Optional external BookCandidate payload for one-tap wishlist/library add
 */

/**
 * @typedef {Object} LibrarianProgressStep
 * @property {string} phase
 * @property {string} label
 * @property {'local' | 'gemini' | 'catalog'} sourceKind
 * @property {string} [detail]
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
 * @property {number} [initialVisibleCount] - Initial count displayed before inline "See more" expansion
 * @property {number} [totalMatchingCount] - Total matching count when subset or expandable batch is shown
 * @property {'local' | 'gemini' | 'catalog' | 'hybrid'} [responseSource] - Honest engine/agent source used for this response
 * @property {string} [agentModelUsed] - External model name when answered with an AI agent
 * @property {boolean} [agentConnected] - Whether an external AI agent was connected for this turn
 * @property {LibrarianProgressStep[]} [progressTrace] - Trace of local shelves / AI agent / catalog steps visited
 * @property {{ title: string, explanation: string, sharedThread: string, books: LibrarianBookPick[], pairKey?: string }} [unexpectedPairing]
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
 * @typedef {Object} LibrarianFocusedBook
 * @property {string} key
 * @property {string} [bookId]
 * @property {string} title
 * @property {string[]} authors
 * @property {string} [coverUrl]
 * @property {string} [isbn13]
 * @property {number} [ageMin]
 * @property {number} [ageMax]
 * @property {string} [readingStage]
 * @property {string} [format]
 * @property {string[]} [tags]
 * @property {string} [seriesName]
 * @property {string} [summaryPitch]
 * @property {string} [synopsis]
 * @property {number} [publishedYear]
 * @property {number} [pageCount]
 * @property {number} [averageRating]
 * @property {number} [ratingsCount]
 * @property {'owned' | 'wishlist' | 'interested' | 'library' | 'external'} [matchSource]
 */

/**
 * @typedef {Object} LibrarianConversation
 * @property {string} id
 * @property {string} profileId
 * @property {string} title
 * @property {string} [category]
 * @property {LibrarianFocusedBook | null} [focusedBook]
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

/**
 * Optional precomputed similar book neighbor entry for catalog items.
 * @typedef {Object} SimilarBookNeighbor
 * @property {string} [book_key] - Neighbor book_key / ISBN-13
 * @property {string} [id] - Neighbor canonical ID
 * @property {number} [score] - Precomputed similarity score (0..1 or weighted)
 * @property {string} [reason] - Concise similarity explanation
 */

/**
 * Canonical catalog book record aligned with `bunko-metadata` v2 stored in `catalog_books`.
 * @typedef {Object} CatalogBookRecord
 * @property {string} book_key - Primary lookup key (normalized ISBN-13 or canonical fallback key)
 * @property {string} id - Stable internal or canonical ID
 * @property {string} [canonical_id] - Upstream canonical ID if present
 * @property {string} [isbn_13] - 13-digit ISBN
 * @property {string} [isbn_10] - 10-digit ISBN
 * @property {string} title - Book title
 * @property {string} [subtitle] - Optional subtitle
 * @property {string[]} authors - Primary author names
 * @property {Array<{ name: string, role?: string }>} [contributors] - Full contributor list
 * @property {number} [published_year] - Publication year
 * @property {string} [publisher] - Publisher name
 * @property {string} [language] - Normalized language tag
 * @property {number} [page_count] - Page count
 * @property {BookFormat} [format] - Normalized binding format
 * @property {string} [edition] - Edition label
 * @property {string} [dimensions] - Physical dimensions label (e.g. '280 x 220 x 3 mm')
 * @property {number} [weight_grams] - Weight in grams
 * @property {number} [average_rating] - External community rating average
 * @property {number} [ratings_count] - External ratings count
 * @property {string} [rating_source] - External rating provider label
 * @property {string} [description] - Concise synopsis
 * @property {string[]} [subjects] - Normalized categories/subjects
 * @property {string[]} [tags] - Normalized tag slugs
 * @property {string} [series_name] - Optional series name
 * @property {number | string} [series_number] - Optional series installment number
 * @property {number} [age_min] - Minimum target age in years
 * @property {number} [age_max] - Maximum target age in years
 * @property {ReadingStage} [reading_stage] - Target reading stage
 * @property {string} [cover_url] - Cover image URL
 * @property {string} [source_url] - Upstream source URL
 * @property {SimilarBookNeighbor[]} [neighbors] - Optional precomputed similar book neighbors
 * @property {Record<string, any> | null} [curation_override] - Optional upstream curation override patch
 * @property {'canonical_catalog' | 'staged' | 'external'} source - Record origin
 * @property {number} [schema_version] - Upstream catalog schema version
 * @property {string} [updated_at] - ISO-8601 timestamp
 */

/**
 * @typedef {'pending' | 'synced' | 'approved' | 'rejected'} OverrideStatus
 */

/**
 * Field-level user edit override stored in IndexedDB `overrides`.
 * @typedef {Object} BookOverrideRecord
 * @property {string} id - Unique override record ID
 * @property {string} book_id - Local Book ID
 * @property {string} book_key - Canonical lookup key (ISBN-13 or fallback ID)
 * @property {string} field_name - Edited field name
 * @property {any} old_value - Value before edit
 * @property {any} new_value - Edited value
 * @property {OverrideStatus} status - Sync/reconciliation review status
 * @property {string} [profile_id] - Active reader profile ID when edited
 * @property {string} [device_id] - Persistent device identifier
 * @property {string} updated_at - ISO-8601 edit timestamp
 */

/**
 * @typedef {'heart' | 'wishlist' | 'rating' | 'book_open' | 'audio_save' | 'book_added' | 'reading_status' | 'note_added' | 'override_submitted' | 'discard' | 'restore'} UserEventType
 */

/**
 * @typedef {'explicit' | 'implicit'} UserEventSignalKind
 */

/**
 * Append-only user interaction/action record stored in IndexedDB `events`.
 * @typedef {Object} UserEventRecord
 * @property {string} id - Unique event ID
 * @property {UserEventType} event_type - Normalized action identifier
 * @property {UserEventSignalKind} signal_kind - Whether the signal is explicit user intent or implicit engagement
 * @property {string} [book_id] - Local Book ID
 * @property {string} [book_key] - Canonical lookup key (ISBN-13 or fallback ID)
 * @property {string} [profile_id] - Reader profile ID
 * @property {string} [device_id] - Persistent device identifier
 * @property {Record<string, any>} [payload] - Structured action metadata
 * @property {string} created_at - ISO-8601 timestamp
 */

/**
 * @typedef {'book' | 'override' | 'event'} SyncEntityType
 */

/**
 * @typedef {'create' | 'update' | 'upsert' | 'append'} SyncActionType
 */

/**
 * @typedef {'pending' | 'failed'} SyncQueueStatus
 */

/**
 * Outbox queue item persisted in IndexedDB `sync_queue`.
 * @typedef {Object} SyncQueueItem
 * @property {string} id - Unique outbox entry ID
 * @property {SyncEntityType} entity_type - Payload entity category
 * @property {string} entity_id - Referenced local entity ID
 * @property {SyncActionType} action - Mutation verb
 * @property {Record<string, any>} payload - Serializable payload to push for bunko-metadata reconciliation
 * @property {SyncQueueStatus} status - Delivery lifecycle state
 * @property {number} attempts - Number of failed push attempts
 * @property {string} [last_error] - Most recent error summary
 * @property {string} created_at - ISO-8601 timestamp when queued
 * @property {string} [next_retry_at] - ISO-8601 earliest next retry timestamp
 */

/**
 * Persistent sync state persisted in IndexedDB `sync_meta`.
 * @typedef {Object} SyncMetaState
 * @property {string} id - Singleton record key ('primary')
 * @property {string} deviceId - Stable client device identifier
 * @property {string} targetUrl - Configured webhook/Worker push endpoint URL
 * @property {string} [lastPushedAt] - ISO-8601 timestamp of last successful push
 * @property {string} [lastAttemptedAt] - ISO-8601 timestamp of most recent push attempt
 * @property {string} [lastError] - Last push failure summary if any
 * @property {number} [lastPushCount] - Number of items pushed in most recent successful batch
 * @property {string} [catalogVersion] - Cached canonical catalog version or exported_at
 * @property {string} [catalogHash] - Fast content hash of cached canonical catalog payload
 * @property {string} [catalogEtag] - HTTP ETag from last canonical catalog response
 * @property {string} [catalogLastModified] - HTTP Last-Modified header from last canonical catalog response
 * @property {string} [catalogLoadedAt] - ISO-8601 timestamp when catalog.json was cached locally
 * @property {number} [catalogCount] - Number of cached catalog records
 * @property {number} [catalogMappingVersion] - Catalog mapper revision used to populate cache
 * @property {string} updatedAt - ISO-8601 timestamp
 */

export const CURRENT_SCHEMA_VERSION = 5;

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
 * @param {ReadingStage | undefined | null | ''} stage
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
      return '';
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
 * @param {BookFormat | undefined | null | ''} format
 * @returns {string}
 */
export function formatBookBinding(format) {
  const key = String(format || '')
    .trim()
    .toLowerCase();
  switch (key) {
    case 'board-book':
    case 'board book':
      return 'Board Book';
    case 'hardcover':
    case 'hardback':
      return 'Hardcover';
    case 'paperback':
    case 'softcover':
      return 'Paperback';
    default:
      return '';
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
 * Returns the 1..5 star rating for a specific reader profile from `book.userRatings`.
 *
 * @param {Pick<Book, 'userRatings'> | null | undefined} book
 * @param {string | null | undefined} profileId
 * @returns {number}
 */
export function getBookUserRating(book, profileId) {
  if (!book || !book.userRatings || typeof book.userRatings !== 'object') return 0;
  if (profileId && typeof book.userRatings[profileId] === 'number') {
    const val = Math.trunc(book.userRatings[profileId]);
    return val >= 1 && val <= 5 ? val : 0;
  }
  return 0;
}

/**
 * Normalizes a list of profile IDs that loved a book (trimmed, deduplicated).
 *
 * @param {string[] | null | undefined} list
 * @returns {string[]}
 */
export function normalizeLovedByProfileIds(list) {
  if (!Array.isArray(list) || list.length === 0) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const id = String(item || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Returns whether a book is marked as loved for the given reader profile.
 * If no profileId is provided, returns true when any profile has loved it.
 *
 * @param {Pick<Book, 'lovedByProfileIds'> | null | undefined} book
 * @param {string | null | undefined} [profileId]
 * @returns {boolean}
 */
export function isBookLovedForProfile(book, profileId) {
  if (!book || !Array.isArray(book.lovedByProfileIds) || book.lovedByProfileIds.length === 0) {
    return false;
  }
  const cleanId = typeof profileId === 'string' ? profileId.trim() : '';
  if (!cleanId) return book.lovedByProfileIds.length > 0;
  return book.lovedByProfileIds.includes(cleanId);
}

/** @type {Set<BookTagSource>} */
export const VALID_BOOK_TAG_SOURCES = new Set([
  'rule',
  'openlibrary',
  'wikipedia',
  'wikidata',
  'gemini',
  'curated',
  'manual',
]);

/** @type {Record<BookTagSource, number>} */
export const BOOK_TAG_SOURCE_PRIORITY = {
  manual: 7,
  curated: 6,
  gemini: 5,
  wikidata: 4,
  wikipedia: 3,
  openlibrary: 2,
  rule: 1,
};

const TAG_LABEL_OVERRIDES = new Map([
  ['art-music', 'Art & Music'],
  ['fairy-tales', 'Fairy Tales'],
  ['lift-the-flap', 'Lift-the-Flap'],
  ['touch-and-feel', 'Touch & Feel'],
  ['pop-up', 'Pop-Up'],
  ['read-aloud', 'Read-Aloud'],
  ['stem', 'STEM'],
  ['abc', 'ABC'],
  ['valentines', "Valentine's"],
  ['board-book', 'Board Book'],
  ['picture-book', 'Picture Book'],
  ['early-reader', 'Early Reader'],
  ['chapter-book', 'Chapter Book'],
  ['middle-grade', 'Middle Grade'],
  ['teen-ya', 'Teen / YA'],
]);

/**
 * Normalizes a raw tag label/slug to a canonical lowercase ASCII hyphenated slug.
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeTagSlugValue(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

/**
 * Converts a lowercase slug into a crisp human-readable label.
 * @param {string} slug
 * @returns {string}
 */
export function humanizeTagSlug(slug) {
  const clean = normalizeTagSlugValue(slug);
  if (!clean) return '';
  const override = TAG_LABEL_OVERRIDES.get(clean);
  if (override) return override;
  return clean
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Maps legacy/provider source strings into canonical `BookTagSource`.
 * @param {unknown} rawSource
 * @returns {BookTagSource}
 */
export function normalizeBookTagSource(rawSource) {
  const val = String(rawSource || '').trim().toLowerCase();
  if (val === 'rule' || val === 'rules') return 'rule';
  if (val === 'openlibrary' || val === 'open-library' || val === 'provider') return 'openlibrary';
  if (val === 'wikipedia') return 'wikipedia';
  if (val === 'wikidata') return 'wikidata';
  if (val === 'gemini' || val === 'ai' || val.startsWith('ai:')) return 'gemini';
  if (val === 'curated') return 'curated';
  if (val === 'manual') return 'manual';
  return 'rule';
}

/**
 * Normalizes a single structured or string tag into a `BookTag`.
 * @param {BookTag | string | unknown} raw
 * @param {{ defaultSource?: BookTagSource, detail?: string, confidence?: BookTagConfidence }} [options]
 * @returns {BookTag | null}
 */
export function normalizeBookTag(raw, options = {}) {
  const defaultSource = options.defaultSource || 'rule';
  if (typeof raw === 'string') {
    const slug = normalizeTagSlugValue(raw);
    if (!slug || slug.length < 2) return null;
    return {
      slug,
      label: humanizeTagSlug(slug),
      source: defaultSource,
      ...(options.detail ? { detail: options.detail } : {}),
      ...(options.confidence ? { confidence: options.confidence } : {}),
    };
  }
  if (!raw || typeof raw !== 'object') return null;
  const obj = /** @type {Record<string, any>} */ (raw);
  const slug = normalizeTagSlugValue(obj.slug || obj.label || '');
  if (!slug || slug.length < 2) return null;
  const labelRaw = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 48) : '';
  const source = obj.source ? normalizeBookTagSource(obj.source) : defaultSource;
  const detail =
    typeof obj.detail === 'string' && obj.detail.trim()
      ? obj.detail.trim().slice(0, 140)
      : options.detail;
  const confidence =
    obj.confidence === 'high' || obj.confidence === 'medium'
      ? obj.confidence
      : options.confidence;
  return {
    slug,
    label: labelRaw || humanizeTagSlug(slug),
    source,
    ...(detail ? { detail } : {}),
    ...(confidence ? { confidence } : {}),
  };
}

/**
 * Deduplicates and normalizes mixed `BookTag | string` inputs cleanly into `BookTag[]`.
 * When duplicate slugs appear, keeps the higher-priority source (`manual > gemini > wikidata > wikipedia > openlibrary > rule`)
 * and prefers high confidence + non-empty `detail`.
 * @param {Iterable<BookTag | string | unknown> | null | undefined} rawTags
 * @param {{ defaultSource?: BookTagSource, maxTags?: number }} [options]
 * @returns {BookTag[]}
 */
export function normalizeBookTags(rawTags, options = {}) {
  if (!rawTags) return [];
  const defaultSource = options.defaultSource || 'rule';
  const maxTags = typeof options.maxTags === 'number' && options.maxTags > 0 ? options.maxTags : 24;
  /** @type {Map<string, BookTag>} */
  const bySlug = new Map();

  for (const item of rawTags) {
    const normalized = normalizeBookTag(item, { defaultSource });
    if (!normalized) continue;
    const prev = bySlug.get(normalized.slug);
    if (!prev) {
      bySlug.set(normalized.slug, normalized);
      continue;
    }
    const prevPrio = BOOK_TAG_SOURCE_PRIORITY[prev.source] || 0;
    const nextPrio = BOOK_TAG_SOURCE_PRIORITY[normalized.source] || 0;
    if (
      nextPrio > prevPrio ||
      (nextPrio === prevPrio && normalized.confidence === 'high' && prev.confidence !== 'high') ||
      (nextPrio === prevPrio && Boolean(normalized.detail) && !prev.detail)
    ) {
      bySlug.set(normalized.slug, {
        ...normalized,
        detail: normalized.detail || prev.detail,
        confidence: normalized.confidence || prev.confidence,
      });
    }
  }

  return Array.from(bySlug.values()).slice(0, maxTags);
}

/**
 * Merges two tag arrays cleanly while preserving provenance, deduplicating by slug.
 * @param {Array<BookTag | string> | null | undefined} existing
 * @param {Array<BookTag | string> | null | undefined} incoming
 * @param {{ maxTags?: number, preferIncomingSameSource?: boolean }} [options]
 * @returns {BookTag[]}
 */
export function mergeStructuredBookTags(existing, incoming, options = {}) {
  const maxTags = typeof options.maxTags === 'number' && options.maxTags > 0 ? options.maxTags : 20;
  /** @type {Map<string, BookTag>} */
  const bySlug = new Map();

  for (const tag of normalizeBookTags(existing, { maxTags: 40 })) {
    bySlug.set(tag.slug, tag);
  }
  for (const next of normalizeBookTags(incoming, { maxTags: 40 })) {
    const prev = bySlug.get(next.slug);
    if (!prev) {
      bySlug.set(next.slug, next);
      continue;
    }
    const prevPrio = BOOK_TAG_SOURCE_PRIORITY[prev.source] || 0;
    const nextPrio = BOOK_TAG_SOURCE_PRIORITY[next.source] || 0;
    if (
      nextPrio > prevPrio ||
      (nextPrio === prevPrio && options.preferIncomingSameSource) ||
      (nextPrio === prevPrio && Boolean(next.detail) && !prev.detail)
    ) {
      bySlug.set(next.slug, {
        ...next,
        detail: next.detail || prev.detail,
        confidence: next.confidence || prev.confidence,
      });
    }
  }

  return Array.from(bySlug.values()).slice(0, maxTags);
}

/**
 * Extracts normalized slug strings from a Book or partial tag container.
 * Accepts structured `BookTag[]` cleanly (and gracefully tolerates plain string arrays if encountered in drafts).
 * @param {Pick<Book, 'tags'> | { tags?: Array<BookTag | string> } | null | undefined} book
 * @returns {string[]}
 */
export function getBookTagSlugs(book) {
  if (!book || !Array.isArray(book.tags)) return [];
  /** @type {string[]} */
  const slugs = [];
  const seen = new Set();
  for (const t of book.tags) {
    const slug = typeof t === 'string' ? normalizeTagSlugValue(t) : normalizeTagSlugValue(t?.slug || '');
    if (slug && !seen.has(slug)) {
      seen.add(slug);
      slugs.push(slug);
    }
  }
  return slugs;
}

/**
 * Returns true if the book contains a tag matching `slug`.
 * @param {Pick<Book, 'tags'> | { tags?: Array<BookTag | string> } | null | undefined} book
 * @param {string} slug
 * @returns {boolean}
 */
export function hasBookTag(book, slug) {
  const norm = normalizeTagSlugValue(slug);
  if (!norm || !book || !Array.isArray(book.tags)) return false;
  return book.tags.some((t) =>
    typeof t === 'string' ? normalizeTagSlugValue(t) === norm : normalizeTagSlugValue(t?.slug) === norm
  );
}

/**
 * Finds the structured `BookTag` matching `slug` on a Book.
 * @param {Pick<Book, 'tags'> | null | undefined} book
 * @param {string} slug
 * @returns {BookTag | undefined}
 */
export function findBookTag(book, slug) {
  const norm = normalizeTagSlugValue(slug);
  if (!norm || !book || !Array.isArray(book.tags)) return undefined;
  return book.tags.find((t) => typeof t === 'object' && normalizeTagSlugValue(t?.slug) === norm);
}

/**
 * Normalizes an Open Library Work key into `/works/OL...W`.
 * @param {unknown} rawKey
 * @returns {string | undefined}
 */
export function normalizeOpenLibraryWorkKey(rawKey) {
  if (typeof rawKey !== 'string') return undefined;
  const trimmed = rawKey.trim();
  if (!trimmed) return undefined;
  const match = /(OL\d+W)/i.exec(trimmed);
  if (match && match[1]) {
    return `/works/${match[1].toUpperCase()}`;
  }
  return undefined;
}

/**
 * Normalizes a Wikidata QID into `Q<digits>`.
 * @param {unknown} rawQid
 * @returns {string | undefined}
 */
export function normalizeWikidataQid(rawQid) {
  if (typeof rawQid !== 'string') return undefined;
  const match = /\b(Q\d+)\b/i.exec(rawQid.trim());
  return match && match[1] ? match[1].toUpperCase() : undefined;
}

/**
 * Normalizes a structured `BookSeries` or legacy series string.
 * @param {BookSeries | string | null | undefined} rawSeries
 * @param {BookMetadataSource} [fallbackSource]
 * @returns {BookSeries | undefined}
 */
export function normalizeBookSeries(rawSeries, fallbackSource) {
  if (!rawSeries) return undefined;
  if (typeof rawSeries === 'string') {
    const clean = rawSeries.trim().slice(0, 100);
    if (!clean) return undefined;
    return {
      name: clean,
      ...(fallbackSource ? { source: fallbackSource } : {}),
    };
  }
  if (typeof rawSeries !== 'object') return undefined;
  const name = typeof rawSeries.name === 'string' ? rawSeries.name.trim().slice(0, 100) : '';
  if (!name) return undefined;
  let number;
  if (typeof rawSeries.number === 'number' && Number.isFinite(rawSeries.number) && rawSeries.number > 0) {
    number = rawSeries.number;
  } else if (typeof rawSeries.number === 'string' && rawSeries.number.trim()) {
    const trimmedNum = rawSeries.number.trim().slice(0, 16);
    const parsedNum = Number(trimmedNum);
    number = Number.isFinite(parsedNum) && /^\d+(?:\.\d+)?$/.test(trimmedNum) ? parsedNum : trimmedNum;
  }
  const source = rawSeries.source || fallbackSource;
  return {
    name,
    ...(number !== undefined ? { number } : {}),
    ...(source ? { source } : {}),
  };
}

/**
 * Returns the canonical series name for a Book or BookCandidate.
 * @param {Pick<Book, 'series'> | { series?: BookSeries | string, seriesName?: string } | null | undefined} book
 * @returns {string}
 */
export function getBookSeriesName(book) {
  if (!book) return '';
  if (typeof book.series === 'string' && book.series.trim()) {
    return book.series.trim();
  }
  if (book.series && typeof book.series === 'object' && typeof book.series.name === 'string' && book.series.name.trim()) {
    return book.series.name.trim();
  }
  if (typeof (/** @type {any} */ (book).seriesName) === 'string') {
    return String(/** @type {any} */ (book).seriesName).trim();
  }
  return '';
}

/**
 * Returns the optional series installment number for a Book.
 * @param {Pick<Book, 'series'> | null | undefined} book
 * @returns {number | string | undefined}
 */
export function getBookSeriesNumber(book) {
  return book?.series?.number;
}

/**
 * Formats a concise series label (`"Magic Tree House #1"` or `"Magic Tree House"`).
 * @param {BookSeries | string | null | undefined} rawSeries
 * @returns {string}
 */
export function formatBookSeriesLabel(rawSeries) {
  const s = normalizeBookSeries(rawSeries);
  if (!s) return '';
  return s.number !== undefined ? `${s.name} #${s.number}` : s.name;
}

/**
 * Returns the canonical synopsis prose for a Book or BookCandidate.
 * @param {Pick<Book, 'synopsis'> | { synopsis?: string, description?: string, summary?: string } | null | undefined} book
 * @returns {string}
 */
export function getBookSynopsis(book) {
  if (!book) return '';
  const anyBook = /** @type {any} */ (book);
  const raw = anyBook.synopsis ?? anyBook.description ?? anyBook.summary ?? '';
  return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * Derives a crisp 1-sentence editorial pitch (max 180 chars) from prose synopsis text.
 * @param {string | null | undefined} rawText
 * @param {number} [maxLen=180]
 * @returns {string}
 */
export function deriveSummaryPitch(rawText, maxLen = 180) {
  const clean = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  // Split at sentence-ending punctuation not preceded by common titles/abbreviations
  const match = clean.match(/^(.{12,}?(?<!\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|vs))[.!?])(?:\s|$)/i);
  const sentence = (match ? match[1] : clean).trim();
  if (sentence.length <= maxLen) return sentence;
  const sliced = sentence.slice(0, Math.max(24, maxLen - 1)).replace(/\s+\S*$/, '');
  return `${sliced}…`;
}

/**
 * Returns the explicit 1-sentence editorial pitch for a Book or candidate, falling back to a derived first sentence.
 * @param {Pick<Book, 'summaryPitch' | 'synopsis'> | { summaryPitch?: string, whyRecommended?: string, synopsis?: string, description?: string } | null | undefined} book
 * @returns {string}
 */
export function getBookSummaryPitch(book) {
  if (!book) return '';
  const anyBook = /** @type {any} */ (book);
  const explicit =
    typeof anyBook.summaryPitch === 'string' && anyBook.summaryPitch.trim()
      ? anyBook.summaryPitch.trim()
      : typeof anyBook.whyRecommended === 'string' && anyBook.whyRecommended.trim()
        ? anyBook.whyRecommended.trim()
        : '';
  if (explicit) return explicit;
  return deriveSummaryPitch(getBookSynopsis(book));
}

/**
 * Normalizes and deduplicates an array of catalog subject strings.
 * @param {unknown} rawSubjects
 * @param {number} [maxSubjects=16]
 * @returns {string[]}
 */
export function normalizeBookSubjectList(rawSubjects, maxSubjects = 16) {
  if (!Array.isArray(rawSubjects)) return [];
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  for (const item of rawSubjects) {
    const clean = String(item || '').replace(/\s+/g, ' ').trim().slice(0, 72);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxSubjects) break;
  }
  return out;
}

/**
 * Returns normalized catalog subjects from a Book or BookCandidate.
 * @param {Pick<Book, 'subjects'> | { subjects?: string[], categories?: string[] } | null | undefined} book
 * @returns {string[]}
 */
export function getBookSubjects(book) {
  if (!book) return [];
  const anyBook = /** @type {any} */ (book);
  if (Array.isArray(anyBook.subjects)) return anyBook.subjects;
  if (Array.isArray(anyBook.categories)) return anyBook.categories;
  return [];
}

/**
 * Synchronizes `targetAgeRange` with numeric `ageMin`/`ageMax`.
 * @param {TargetAgeRange | null | undefined} rawRange
 * @param {number | undefined} rawMin
 * @param {number | undefined} rawMax
 * @param {BookMetadataSource} [fallbackSource]
 * @returns {{ targetAgeRange?: TargetAgeRange, ageMin?: number, ageMax?: number }}
 */
export function syncTargetAgeRange(rawRange, rawMin, rawMax, fallbackSource) {
  const minCandidate =
    typeof rawRange?.min === 'number' && Number.isFinite(rawRange.min)
      ? Math.max(0, Math.round(rawRange.min))
      : typeof rawMin === 'number' && Number.isFinite(rawMin)
        ? Math.max(0, Math.round(rawMin))
        : undefined;
  const maxCandidateRaw =
    typeof rawRange?.max === 'number' && Number.isFinite(rawRange.max)
      ? Math.round(rawRange.max)
      : typeof rawMax === 'number' && Number.isFinite(rawMax)
        ? Math.round(rawMax)
        : undefined;
  const maxCandidate =
    minCandidate !== undefined && maxCandidateRaw !== undefined
      ? Math.max(minCandidate, Math.min(99, maxCandidateRaw))
      : maxCandidateRaw !== undefined
        ? Math.max(0, Math.min(99, maxCandidateRaw))
        : undefined;

  const explicitLabel =
    typeof rawRange?.label === 'string' && rawRange.label.trim()
      ? rawRange.label.trim().slice(0, 48)
      : minCandidate !== undefined
        ? formatBookAgeLabel(minCandidate, maxCandidate)
        : undefined;

  const source = rawRange?.source || fallbackSource;

  if (minCandidate === undefined && maxCandidate === undefined && !explicitLabel) {
    return {};
  }

  /** @type {TargetAgeRange} */
  const targetAgeRange = {
    ...(minCandidate !== undefined ? { min: minCandidate } : {}),
    ...(maxCandidate !== undefined ? { max: maxCandidate } : {}),
    ...(explicitLabel ? { label: explicitLabel } : {}),
    ...(source ? { source } : {}),
  };

  return {
    targetAgeRange,
    ...(minCandidate !== undefined ? { ageMin: minCandidate } : {}),
    ...(maxCandidate !== undefined ? { ageMax: maxCandidate } : {}),
  };
}

/**
 * Resolves provenance of a tag on a Book, supporting structured `BookTag[]`.
 * @param {Pick<Book, 'tags' | 'sources'> | null | undefined} book
 * @param {string} slug
 * @returns {BookTagSource}
 */
export function resolveBookTagSource(book, slug) {
  const found = findBookTag(book, slug);
  if (found && VALID_BOOK_TAG_SOURCES.has(found.source)) {
    return found.source;
  }
  const sources = Array.isArray(book?.sources) ? book.sources : [];
  const providers = new Set(
    sources.map((s) => String(s?.provider || '').trim().toLowerCase()).filter(Boolean)
  );
  if (providers.has('curated')) return 'curated';
  if (providers.has('open-library')) return 'openlibrary';
  if (providers.has('wikidata')) return 'wikidata';
  if (providers.has('wikipedia')) return 'wikipedia';
  if (Array.from(providers).some((p) => p === 'gemini' || p.startsWith('ai:'))) return 'gemini';
  if (providers.has('manual')) return 'manual';
  return 'rule';
}



