import type {
  ArkState,
  ShowbizFanCommentTone,
  ShowbizMusicComment,
  ShowbizMusicRelease,
  ShowbizMusicReleaseType,
  ShowbizNewsArticle,
  ShowbizNewsCategory,
  ShowbizPhoneState,
  ShowbizTrendingCategory,
  ShowbizTrendingItem,
} from '../types/ark';
import { hasImageGeneratorConfigured } from '../types/ark';
import {
  callAiJsonOrTextDetailed,
  requestComfyUiImage,
  requestCustomImage,
  requestLatentImage,
  requestSeedreamImage,
  stripStoryPlanningAndMeta,
} from './api';
import {
  importExternalAvatarFromFile,
  resolveAvatarSourceForStorage,
} from './avatarUpload';
import { normalizeCharacterKey } from './characterUtils';
import {
  buildShowbizPhoneEffectiveState,
  getShowbizMcProfile,
  makeShowbizHandle,
  resolveShowbizPhoneRuntimeSummary,
} from './showbizPhone';
import { formatStoryClock } from './storyClock';

const SHOWBIZ_BOUNDARY_RULE =
  'RANH GIỚI THỂ LOẠI BẮT BUỘC: Chỉ viết theo bối cảnh đời thường, hiện đại, giải trí, âm nhạc, idol, showbiz, truyền thông. TUYỆT ĐỐI KHÔNG trộn yếu tố tu tiên, kiếm hiệp, cảnh giới, linh khí, tông môn hay hệ thống tu luyện.';

const TRENDING_GRADIENTS = [
  'linear-gradient(135deg, #991b1b 0%, #be123c 48%, #1e1b4b 100%)',
  'linear-gradient(135deg, #1d4ed8 0%, #4338ca 52%, #0f172a 100%)',
  'linear-gradient(135deg, #b45309 0%, #db2777 55%, #1e293b 100%)',
  'linear-gradient(135deg, #0f766e 0%, #0369a1 52%, #0f172a 100%)',
  'linear-gradient(135deg, #6d28d9 0%, #c026d3 52%, #111827 100%)',
  'linear-gradient(135deg, #334155 0%, #1e293b 50%, #020617 100%)',
];

const NEWS_GRADIENTS: Record<ShowbizNewsCategory, string> = {
  drama: 'linear-gradient(135deg, #881337 0%, #be123c 45%, #111827 100%)',
  interview: 'linear-gradient(135deg, #1e3a8a 0%, #0284c7 48%, #0f172a 100%)',
  music: 'linear-gradient(135deg, #581c87 0%, #db2777 50%, #0f172a 100%)',
  fashion: 'linear-gradient(135deg, #78350f 0%, #d97706 48%, #1c1917 100%)',
  industry: 'linear-gradient(135deg, #115e59 0%, #0f766e 48%, #0f172a 100%)',
};

export function formatCompactMediaCount(n?: number): string {
  const num = typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 10_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(num);
}

export function getStoryClockCompactLabel(state: ArkState): string {
  const clock = state.memory?.storyClock;
  if (clock?.initialized) {
    const formatted = formatStoryClock(clock);
    return `${formatted.timeStr} · ${formatted.dateStr}`;
  }
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} · Hôm nay`;
}

function buildCompactStoryContext(state: ArkState, phone: ShowbizPhoneState): string {
  const mc = getShowbizMcProfile(state);
  const clockLabel = getStoryClockCompactLabel(state);
  const recentTurns = (state.turns || [])
    .slice(-4)
    .map((t, idx) => {
      const u = String(t.user || '').trim().slice(0, 180);
      const a = stripStoryPlanningAndMeta(String(t.assistant || ''))
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 420);
      return `[Lượt gần #${idx + 1}] Hành động: ${u || '(tiếp diễn)'} | Diễn biến: ${a || '(trống)'}`;
    })
    .join('\n');

  const contactsLine = (phone.contacts || [])
    .slice(0, 14)
    .map((c) => `${c.name} (${c.role || 'Showbiz'}${c.relation ? `, ${c.relation}` : ''})`)
    .join('; ');

  const postsLine = (phone.posts || [])
    .slice(0, 8)
    .map(
      (p) =>
        `- ${p.authorName} (${p.authorHandle}${p.isDrama ? ' · DRAMA' : ''}): "${p.content.slice(0, 140)}" [♥${p.likes}, 💬${p.comments?.length || 0}]`,
    )
    .join('\n');

  const releasesLine = (phone.musicReleases || [])
    .slice(0, 6)
    .map(
      (r) =>
        `- "${r.title}" (${r.releaseType.toUpperCase()} · ${r.genre}) bởi ${r.artistName} (${r.artistHandle}): ${formatCompactMediaCount(r.viewsCount)} view, ${formatCompactMediaCount(r.likesCount)} tim — ${r.description.slice(0, 110)}`,
    )
    .join('\n');

  const recentMemories = (state.memory?.entries || [])
    .slice(0, 6)
    .map((m) => `- ${m.title}: ${m.content.slice(0, 120)}`)
    .join('\n');

  return [
    `THỜI GIAN TRONG GAME: ${clockLabel}`,
    `NHÂN VẬT CHÍNH (CHỦ ĐIỆN THOẠI): ${mc.name} (${mc.handle})${mc.hasCustomSocialIdentity ? ` [Tên thật trong truyện: ${mc.realName}]` : ''}${mc.role ? ` — ${mc.role}` : ''}`,
    `BỐI CẢNH: ${state.world?.name || 'Đô thị & Showbiz hiện đại'} — ${state.world?.setting?.slice(0, 220) || 'Giới giải trí hiện đại'}`,
    contactsLine ? `NHÂN VẬT / NPC TRONG SAVE: ${contactsLine}` : '',
    releasesLine ? `SẢN PHẨM ÂM NHẠC ĐÃ UPLOAD CỦA MAIN:\n${releasesLine}` : '',
    postsLine ? `BÀI ĐĂNG MXH GẦN ĐÂY:\n${postsLine}` : '',
    recentMemories ? `TRÍ NHỚ CỐT TRUYỆN:\n${recentMemories}` : '',
    recentTurns ? `DIỄN BIẾN TRUYỆN CHÍNH GẦN NHẤT:\n${recentTurns}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function tryParseJsonPayload<T>(rawText: string): T | null {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) return null;
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const startBrace = candidate.indexOf('{');
  const startBracket = candidate.indexOf('[');
  let start = -1;
  if (startBrace !== -1 && startBracket !== -1) {
    start = Math.min(startBrace, startBracket);
  } else {
    start = startBrace !== -1 ? startBrace : startBracket;
  }
  if (start === -1) return null;
  const slice = candidate.slice(start);
  const endChar = slice[0] === '[' ? ']' : '}';
  const end = slice.lastIndexOf(endChar);
  if (end === -1) return null;
  try {
    return JSON.parse(slice.slice(0, end + 1)) as T;
  } catch {
    return null;
  }
}

/**
 * Compresses any uploaded File, data URL, or external image URL into a lightweight
 * square-friendly cover avatar thumbnail (<= 220px, ~8–28 KB) stored exclusively inside
 * `ShowbizMusicRelease.coverAvatarData` so it stays crisp and light and is never pruned
 * by chat-turn temporary image cleanup.
 */
export async function compressMusicCoverAvatar(
  source: File | string,
  options?: { maxEdge?: number; quality?: number },
): Promise<{
  ok: boolean;
  imageData?: string;
  approxKb?: number;
  error?: string;
}> {
  const maxEdge = options?.maxEdge ?? 220;
  const quality = options?.quality ?? 0.78;
  if (typeof source === 'string') {
    const res = await resolveAvatarSourceForStorage(source, {
      maxEdge,
      quality,
    });
    return {
      ok: res.ok,
      imageData: res.imageData,
      approxKb: res.approxKb,
      error: res.error,
    };
  }
  const res = await importExternalAvatarFromFile(source, {
    maxEdge,
    quality,
  });
  return {
    ok: res.ok,
    imageData: res.imageData,
    approxKb: res.approxKb,
    error: res.error,
  };
}

async function renderImageWithConfiguredProvider(
  state: ArkState,
  prompt: string,
  size = '1024x1024',
  logPrefix = '[ShowbizCover]',
): Promise<{ ok: boolean; imageUrl?: string; error?: string }> {
  const cfg = state.config;
  if (!hasImageGeneratorConfigured(cfg)) {
    return {
      ok: false,
      error: 'Chưa cấu hình API tạo ảnh (Seedream / Custom / ComfyUI / Latent) trong mục Cấu hình.',
    };
  }
  const provider = cfg.imageProvider || 'seedream';
  if (provider === 'comfyui') {
    const activeWf =
      cfg.activeComfyuiWorkflowId && Array.isArray(cfg.comfyuiWorkflows)
        ? cfg.comfyuiWorkflows.find((wf) => wf.id === cfg.activeComfyuiWorkflowId)
        : undefined;
    const workflowJson = (cfg.comfyuiWorkflowJson || activeWf?.workflowJson || '').trim();
    const res = await requestComfyUiImage({
      baseUrlRaw: (cfg.comfyuiUrl || '').trim(),
      workflowJson,
      prompt,
      negativePrompt: cfg.comfyuiNegativePrompt || activeWf?.negativePrompt || '',
      size,
      nodeMapping: cfg.comfyuiNodeMapping || activeWf?.nodeMapping,
      logPrefix,
    });
    return { ok: res.ok, imageUrl: res.imageUrl, error: res.error };
  }
  if (provider === 'custom') {
    const res = await requestCustomImage({
      endpointRaw: (cfg.customImageUrl || '').trim(),
      apiKey: cfg.customImageApiKey || cfg.proxyKey || '',
      authHeader: cfg.customImageAuthHeader,
      model: cfg.customImageModel,
      formatMode: cfg.customImageFormatMode,
      jsonTemplate: cfg.customImageJsonTemplate,
      prompt,
      negativePrompt: cfg.customImageNegativePrompt,
      size,
      useServerProxy: cfg.customImageUseServerProxy ?? cfg.useServerProxy ?? true,
      preserveOriginalPrompt: true,
      logPrefix,
    });
    return { ok: res.ok, imageUrl: res.imageUrl, error: res.error };
  }
  if (provider === 'latent') {
    const res = await requestLatentImage({
      endpointRaw: cfg.latentUrl,
      apiKey: cfg.latentApiKey || '',
      model: cfg.latentModel,
      prompt,
      positivePrefix: cfg.latentPositivePrefix,
      negativePrompt: cfg.latentNegativePrompt,
      size: cfg.latentSize || '832x832',
      steps: cfg.latentSteps,
      scale: cfg.latentScale,
      sampler: cfg.latentSampler,
      noiseSchedule: cfg.latentNoiseSchedule,
      ucPreset: cfg.latentUcPreset,
      qualityToggle: cfg.latentQualityToggle,
      useServerProxy: cfg.latentUseServerProxy ?? cfg.useServerProxy ?? true,
      logPrefix,
    });
    return { ok: res.ok, imageUrl: res.imageUrl, error: res.error };
  }
  const res = await requestSeedreamImage({
    endpointRaw: (cfg.seedreamUrl || cfg.proxyUrl || '').trim(),
    apiKey: (cfg.seedreamApiKey || cfg.proxyKey || '').trim(),
    model: (cfg.seedreamModel || 'seedream-5.0-pro').trim(),
    prompt,
    size,
    usingProxyFallback: !cfg.seedreamUrl?.trim(),
    useServerProxy: cfg.useServerProxy ?? true,
    preserveOriginalPrompt: true,
    logPrefix,
  });
  return { ok: res.ok, imageUrl: res.imageUrl, error: res.error };
}

/**
 * Uses Showbiz Phone AI to craft a crisp album/single cover art prompt in English,
 * and if the user has an image generator configured, renders & compresses it down
 * into a lightweight cover avatar thumbnail (<= 220px).
 */
export async function composeAndGenerateMusicCoverWithAi(
  state: ArkState,
  draft: {
    title: string;
    genre: string;
    releaseType: ShowbizMusicReleaseType;
    description: string;
    artistName: string;
  },
): Promise<{
  ok: boolean;
  coverPrompt: string;
  coverAvatarData?: string;
  approxKb?: number;
  note: string;
}> {
  const runtime = resolveShowbizPhoneRuntimeSummary(state.config);
  const cleanTitle = draft.title.trim() || 'Untitled Single';
  const cleanGenre = draft.genre.trim() || 'Modern Pop / R&B';
  const cleanDesc = draft.description.trim();

  let coverPrompt = `Modern minimalist editorial music album cover artwork for "${cleanTitle}" (${cleanGenre}), moody studio lighting, sleek contemporary fashion photography aesthetic, rich tonal contrast, square 1:1 composition, no watermark, no messy text, ultra clean commercial release cover`;

  if (runtime.isReady) {
    try {
      const effectiveState = buildShowbizPhoneEffectiveState(state);
      const aiRes = await callAiJsonOrTextDetailed(
        effectiveState,
        [
          `Hãy viết 1 prompt tiếng Anh ngắn gọn (35–65 từ) để tạo ảnh bìa album/single âm nhạc hiện đại cho bản phát hành sau:`,
          `- Tên bài: ${cleanTitle}`,
          `- Loại: ${draft.releaseType.toUpperCase()}`,
          `- Thể loại: ${cleanGenre}`,
          `- Nghệ sĩ: ${draft.artistName}`,
          cleanDesc ? `- Concept / Mô tả / Lời: ${cleanDesc.slice(0, 320)}` : '',
          `Yêu cầu: Phong cách bìa nhạc thương mại hiện đại (editorial photography / vinyl album cover), không chứa chữ lộn xộn, không watermark, tỷ lệ 1:1, hoàn toàn hiện đại (không cổ trang/tu tiên). Chỉ trả về đúng 1 đoạn prompt tiếng Anh.`,
        ]
          .filter(Boolean)
          .join('\n'),
        {
          systemPrompt: `Bạn là Giám đốc nghệ thuật (Art Director) chuyên thiết kế ảnh bìa album & single cho nghệ sĩ showbiz hiện đại. ${SHOWBIZ_BOUNDARY_RULE}`,
          taskSlot: 'showbizPhone',
          timeoutMs: 32000,
          maxTokens: 220,
          logPrefix: '[ShowbizMusic:CoverPrompt]',
        },
      );
      if (aiRes.ok && aiRes.text?.trim()) {
        coverPrompt = aiRes.text
          .trim()
          .replace(/^["'`]+|["'`]+$/g, '')
          .replace(/^Prompt:\s*/i, '')
          .slice(0, 420);
      }
    } catch {
      // Keep clean default prompt if text AI call fails
    }
  }

  if (!hasImageGeneratorConfigured(state.config)) {
    return {
      ok: true,
      coverPrompt,
      note: 'AI đã viết xong prompt ảnh bìa nhạc. (Chưa cấu hình API tạo ảnh nên bạn có thể dán/chọn ảnh từ máy hoặc cấu hình Seedream/Image API để vẽ tự động.)',
    };
  }

  const gen = await renderImageWithConfiguredProvider(
    state,
    coverPrompt,
    '1024x1024',
    '[ShowbizMusic:CoverArt]',
  );
  if (!gen.ok || !gen.imageUrl) {
    return {
      ok: true,
      coverPrompt,
      note: `AI đã viết prompt ảnh bìa, nhưng gọi máy tạo ảnh chưa thành công (${gen.error || 'lỗi kết nối'}). Bạn vẫn có thể chọn ảnh từ máy.`,
    };
  }

  const compressed = await compressMusicCoverAvatar(gen.imageUrl, {
    maxEdge: 220,
    quality: 0.78,
  });
  if (compressed.ok && compressed.imageData) {
    return {
      ok: true,
      coverPrompt,
      coverAvatarData: compressed.imageData,
      approxKb: compressed.approxKb,
      note: `Đã tạo & thu gọn ảnh bìa avatar cho bài nhạc (~${compressed.approxKb || 18} KB).`,
    };
  }

  return {
    ok: true,
    coverPrompt,
    coverAvatarData: gen.imageUrl,
    note: 'Đã tạo ảnh bìa nhạc từ prompt AI.',
  };
}

function resolveBestThumbnailFromSave(
  state: ArkState,
  phone: ShowbizPhoneState,
  hints: string[],
): string | undefined {
  const normHints = hints
    .map((h) => normalizeCharacterKey(h))
    .filter((k) => k.length >= 2);
  if (!normHints.length) return undefined;

  // 1. Check Main music releases cover avatars first
  for (const rel of phone.musicReleases || []) {
    if (!rel.coverAvatarData) continue;
    const relKey = normalizeCharacterKey(`${rel.title} ${rel.artistName}`);
    if (normHints.some((h) => relKey.includes(h) || h.includes(relKey))) {
      return rel.coverAvatarData;
    }
  }

  // 2. Check recent MXH posts with images
  for (const post of phone.posts || []) {
    if (!post.imageData) continue;
    const pKey = normalizeCharacterKey(`${post.authorName} ${post.content.slice(0, 80)}`);
    if (normHints.some((h) => pKey.includes(h))) {
      return post.imageData;
    }
  }

  // 3. Check Showbiz contacts & Portrait Bank
  for (const c of phone.contacts || []) {
    if (!c.avatarData) continue;
    const cKey = normalizeCharacterKey(c.name);
    if (cKey && normHints.some((h) => h.includes(cKey) || cKey.includes(h))) {
      return c.avatarData;
    }
  }
  for (const p of state.portraitBank?.portraits || []) {
    if (!p.imageData) continue;
    const pKey = normalizeCharacterKey(p.name);
    if (pKey && normHints.some((h) => h.includes(pKey) || pKey.includes(h))) {
      return p.imageData;
    }
  }
  return undefined;
}

function buildFallbackTrendingVideos(
  state: ArkState,
  phone: ShowbizPhoneState,
): ShowbizTrendingItem[] {
  const mc = getShowbizMcProfile(state);
  const clockLabel = getStoryClockCompactLabel(state);
  const now = Date.now();
  const prevMap = new Map(
    (phone.trendingVideos || []).map((v) => [normalizeCharacterKey(v.title), v.rank]),
  );
  const items: ShowbizTrendingItem[] = [];

  // Put Main's latest uploaded releases straight onto the real-time Trending board
  for (const rel of (phone.musicReleases || []).slice(0, 3)) {
    const title = `${rel.artistName} — "${rel.title}" (${rel.releaseType.toUpperCase()} Official)`;
    items.push({
      id: `sb_tr_rel_${rel.id}`,
      rank: items.length + 1,
      prevRank: prevMap.get(normalizeCharacterKey(title)),
      title,
      channelName: rel.artistName,
      channelHandle: rel.artistHandle,
      verified: true,
      category: rel.releaseType === 'live' ? 'stage' : 'music',
      viewsCount: Math.max(rel.viewsCount, 128_000),
      likesCount: Math.max(rel.likesCount, 18_400),
      commentsCount: Math.max(rel.comments.length * 140, 2_100),
      durationLabel: rel.releaseType === 'mv' ? '3:48' : rel.releaseType === 'demo' ? '2:14' : '3:26',
      publishedLabel: rel.storyTimeLabel || clockLabel,
      summary:
        rel.description.slice(0, 180) ||
        `Bản phát hành ${rel.genre} mới nhất của ${rel.artistName} đang leo thẳng Top Trending.`,
      storyReason: rel.fanBuzzSummary || `Đang bùng nổ thảo luận từ cộng đồng fan của ${mc.name}.`,
      isMcRelated: true,
      releaseId: rel.id,
      thumbnailData: rel.coverAvatarData || mc.avatarData,
      accentGradient: TRENDING_GRADIENTS[0],
      updatedAt: now,
    });
  }

  // Pull drama/viral MXH posts
  const hotPosts = [...(phone.posts || [])]
    .sort((a, b) => b.likes + (b.comments?.length || 0) * 15 - (a.likes + (a.comments?.length || 0) * 15))
    .slice(0, 2);

  for (const post of hotPosts) {
    const snippet = post.content.replace(/\s+/g, ' ').trim().slice(0, 72);
    const title = post.isDrama
      ? `[NÓNG] Toàn cảnh drama liên quan ${post.authorName}: "${snippet}..."`
      : `Phản ứng CĐM trước bài đăng gây bão của ${post.authorName}`;
    items.push({
      id: `sb_tr_post_${post.id}`,
      rank: items.length + 1,
      prevRank: prevMap.get(normalizeCharacterKey(title)),
      title,
      channelName: post.isDrama ? 'Showbiz Radar 24h' : `${post.authorName} FanCam`,
      channelHandle: post.isDrama ? '@showbizradar24h' : makeShowbizHandle(post.authorName),
      verified: true,
      category: post.isDrama ? 'drama' : 'vlog',
      viewsCount: Math.max(240_000, post.likes * 18 + 95_000),
      likesCount: Math.max(19_500, post.likes * 2),
      commentsCount: Math.max(1_850, (post.comments?.length || 4) * 320),
      durationLabel: post.isDrama ? '8:16' : '5:04',
      publishedLabel: clockLabel,
      summary: post.content.slice(0, 200),
      storyReason: post.isDrama
        ? 'Từ khóa drama đang chiếm top tìm kiếm trên mạng xã hội trong game.'
        : `Tương tác tăng đột biến sau bài đăng của ${post.authorName}.`,
      isMcRelated: post.isMc || post.content.toLowerCase().includes(mc.name.toLowerCase()),
      thumbnailData: post.imageData || post.authorAvatarData,
      accentGradient: TRENDING_GRADIENTS[items.length % TRENDING_GRADIENTS.length],
      updatedAt: now,
    });
  }

  // Fill remaining slots with story-aware entertainment trending videos
  const topContacts = (phone.contacts || []).slice(0, 4);
  const fillerTemplates: Array<{
    title: string;
    channelName: string;
    category: ShowbizTrendingCategory;
    duration: string;
    summary: string;
    reason: string;
    hint: string;
    isMc?: boolean;
  }> = [
    {
      title: `Hậu trường studio đêm muộn cùng ${mc.name} — Bản nháp beat mới lộ diện?`,
      channelName: 'Backstage Uncut',
      category: 'vlog',
      duration: '11:42',
      summary: `Góc quay cận cảnh không khí làm việc tập trung của ${mc.name} và ekip sản xuất trong phòng thu.`,
      reason: `Lượt tìm kiếm tên ${mc.name} tăng mạnh trong khung giờ ${clockLabel}.`,
      hint: mc.name,
      isMc: true,
    },
    {
      title: topContacts[0]
        ? `Phỏng vấn nhanh ${topContacts[0].name}: "Làm việc cùng ${mc.name} áp lực nhưng cực cuốn"`
        : `Bảng xếp hạng tân binh & ngôi sao bứt phá nhất tuần này`,
      channelName: 'Vibe Interview',
      category: 'interview',
      duration: '14:25',
      summary: topContacts[0]
        ? `${topContacts[0].name} chia sẻ thẳng thắn về mối quan hệ công việc và những khoảnh khắc hậu trường chưa từng kể.`
        : `Tổng hợp những cái tên thống trị lượt stream và độ phủ sóng truyền thông tuần qua.`,
      reason: 'Đoạn trích trả lời đang được fan cắt clip lan truyền dày đặc.',
      hint: topContacts[0]?.name || mc.name,
      isMc: Boolean(topContacts[0]),
    },
    {
      title: topContacts[1]
        ? `[FANCAM 4K] ${topContacts[1].name} đốt cháy sân khấu đêm nhạc Showcase`
        : `[LIVE STAGE 4K] Đêm nhạc Showcase quy tụ dàn sao hàng đầu`,
      channelName: 'StageFocus 4K',
      category: 'stage',
      duration: '4:19',
      summary: 'Màn trình diễn live band bùng nổ ánh sáng với tiếng fanchant vang dội cả khán đài.',
      reason: 'Fancam tăng tốc lượt xem liên tục ngay sau đêm diễn.',
      hint: topContacts[1]?.name || '',
    },
    {
      title: `Phản ứng dàn producer trước xu hướng nhạc R&B / Pop thế hệ mới`,
      channelName: 'SoundCheck Studio',
      category: 'variety',
      duration: '18:05',
      summary: 'Các nhà sản xuất kỳ cựu phân tích cách nghệ sĩ trẻ phá vỡ công thức hit cũ để dẫn đầu xu hướng.',
      reason: 'Chủ đề âm nhạc đang được cộng đồng fan idol tranh luận sôi nổi.',
      hint: mc.name,
    },
  ];

  for (const tpl of fillerTemplates) {
    if (items.length >= 6) break;
    items.push({
      id: `sb_tr_fill_${items.length}_${now}`,
      rank: items.length + 1,
      prevRank: prevMap.get(normalizeCharacterKey(tpl.title)),
      title: tpl.title,
      channelName: tpl.channelName,
      channelHandle: makeShowbizHandle(tpl.channelName),
      verified: true,
      category: tpl.category,
      viewsCount: Math.round(920_000 / (items.length + 1) + 84_000),
      likesCount: Math.round(64_000 / (items.length + 1) + 6_200),
      commentsCount: Math.round(5_800 / (items.length + 1) + 480),
      durationLabel: tpl.duration,
      publishedLabel: clockLabel,
      summary: tpl.summary,
      storyReason: tpl.reason,
      isMcRelated: tpl.isMc,
      thumbnailData: resolveBestThumbnailFromSave(state, phone, [tpl.hint]),
      accentGradient: TRENDING_GRADIENTS[items.length % TRENDING_GRADIENTS.length],
      updatedAt: now,
    });
  }

  return items.map((it, idx) => ({ ...it, rank: idx + 1 }));
}

export async function refreshShowbizTrendingWithAi(
  state: ArkState,
  phone: ShowbizPhoneState,
): Promise<{ ok: boolean; items: ShowbizTrendingItem[]; usedAi: boolean; note: string }> {
  const runtime = resolveShowbizPhoneRuntimeSummary(state.config);
  const mc = getShowbizMcProfile(state);
  const clockLabel = getStoryClockCompactLabel(state);
  const now = Date.now();
  const prevRanks = new Map(
    (phone.trendingVideos || []).map((v) => [normalizeCharacterKey(v.title), v.rank]),
  );

  if (!runtime.isReady) {
    const fallback = buildFallbackTrendingVideos(state, phone);
    return {
      ok: true,
      items: fallback,
      usedAi: false,
      note: 'Đã cập nhật bảng Top Trending theo diễn biến & nhạc hiện có trong save.',
    };
  }

  try {
    const effectiveState = buildShowbizPhoneEffectiveState(state);
    const context = buildCompactStoryContext(state, phone);
    const prompt = [
      `Dựa trên ngữ cảnh hiện tại trong game, hãy tạo bảng TOP TRENDING (6–8 video/MV/sự kiện hot nhất theo thời gian thực lúc ${clockLabel}) trên nền tảng Video & Âm nhạc kiểu YouTube.`,
      `Quy tắc:`,
      `- Nếu Main (${mc.name}) có bản nhạc đã upload ở danh sách bên dưới, ưu tiên đưa ít nhất 1–2 bản nhạc mới nhất của Main vào Top Trending với releaseId tương ứng (hoặc phản ứng fan về sản phẩm đó).`,
      `- Kết hợp các sự kiện, drama, phỏng vấn, fancam sân khấu của NPC/idol có trong save và diễn biến truyện gần nhất.`,
      `- Toàn bộ tiếng Việt tự nhiên, chân thực như YouTube Trending Showbiz.`,
      `- Chỉ trả về JSON thuần theo cấu trúc:`,
      `{"items":[{"rank":1,"title":"...","channelName":"...","channelHandle":"@...", "verified":true,"category":"music|drama|stage|variety|vlog|interview","viewsCount":450000,"likesCount":42000,"commentsCount":3800,"durationLabel":"3:45","publishedLabel":"Vừa lên sóng · ${clockLabel}","summary":"1-2 câu mô tả video","storyReason":"Lý do lọt Top Trending gắn với diễn biến truyện","isMcRelated":true,"relatedCharacter":"tên nhân vật chính của video"}]}`,
      ``,
      context,
    ].join('\n');

    const res = await callAiJsonOrTextDetailed(effectiveState, prompt, {
      systemPrompt: `Bạn là hệ thống thuật toán YouTube Trending trong thế giới giải trí hiện đại. Luôn bám sát thời gian thực trong game (${clockLabel}) và diễn biến save hiện tại. ${SHOWBIZ_BOUNDARY_RULE}`,
      taskSlot: 'showbizPhone',
      timeoutMs: 45000,
      maxTokens: 1700,
      logPrefix: '[ShowbizVideo:Trending]',
    });

    if (!res.ok || !res.text) {
      const fallback = buildFallbackTrendingVideos(state, phone);
      return {
        ok: true,
        items: fallback,
        usedAi: false,
        note: `Đã cập nhật Top Trending cục bộ (${res.errorMessage || 'AI không phản hồi'}).`,
      };
    }

    const parsed = tryParseJsonPayload<{ items?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(res.text);
    const rawList = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.items)
        ? parsed.items
        : [];

    if (!rawList.length) {
      const fallback = buildFallbackTrendingVideos(state, phone);
      return {
        ok: true,
        items: fallback,
        usedAi: false,
        note: 'Đã cập nhật Top Trending từ dữ liệu save hiện tại.',
      };
    }

    const validCats = new Set<ShowbizTrendingCategory>([
      'music',
      'drama',
      'stage',
      'variety',
      'vlog',
      'interview',
    ]);

    const items: ShowbizTrendingItem[] = rawList
      .map((raw, idx): ShowbizTrendingItem | null => {
        const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 140) : '';
        if (!title) return null;
        const channelName =
          typeof raw.channelName === 'string' && raw.channelName.trim()
            ? raw.channelName.trim().slice(0, 64)
            : 'Showbiz Official';
        const catRaw = String(raw.category || 'music').trim().toLowerCase() as ShowbizTrendingCategory;
        const category: ShowbizTrendingCategory = validCats.has(catRaw) ? catRaw : 'music';
        const relatedHint = typeof raw.relatedCharacter === 'string' ? raw.relatedCharacter : '';

        // Link to an uploaded Main music release if title matches
        const matchedRelease = (phone.musicReleases || []).find((r) => {
          const rKey = normalizeCharacterKey(r.title);
          return rKey.length >= 2 && normalizeCharacterKey(title).includes(rKey);
        });

        const thumbnailData =
          matchedRelease?.coverAvatarData ||
          resolveBestThumbnailFromSave(state, phone, [relatedHint, channelName, title]);

        return {
          id: `sb_tr_ai_${now}_${idx}`,
          rank: idx + 1,
          prevRank: prevRanks.get(normalizeCharacterKey(title)),
          title,
          channelName,
          channelHandle:
            typeof raw.channelHandle === 'string' && raw.channelHandle.trim()
              ? raw.channelHandle.trim().startsWith('@')
                ? raw.channelHandle.trim().slice(0, 36)
                : `@${raw.channelHandle.trim().slice(0, 35)}`
              : makeShowbizHandle(channelName, idx + 1),
          verified: raw.verified !== false,
          category,
          viewsCount:
            typeof raw.viewsCount === 'number' && Number.isFinite(raw.viewsCount)
              ? Math.max(1_200, Math.round(raw.viewsCount))
              : Math.round(620_000 / (idx + 1) + 45_000),
          likesCount:
            typeof raw.likesCount === 'number' && Number.isFinite(raw.likesCount)
              ? Math.max(180, Math.round(raw.likesCount))
              : Math.round(48_000 / (idx + 1) + 4_200),
          commentsCount:
            typeof raw.commentsCount === 'number' && Number.isFinite(raw.commentsCount)
              ? Math.max(35, Math.round(raw.commentsCount))
              : Math.round(4_100 / (idx + 1) + 320),
          durationLabel:
            typeof raw.durationLabel === 'string' && raw.durationLabel.trim()
              ? raw.durationLabel.trim().slice(0, 14)
              : category === 'music'
                ? '3:42'
                : '9:18',
          publishedLabel:
            typeof raw.publishedLabel === 'string' && raw.publishedLabel.trim()
              ? raw.publishedLabel.trim().slice(0, 48)
              : clockLabel,
          summary:
            typeof raw.summary === 'string' && raw.summary.trim()
              ? raw.summary.trim().slice(0, 240)
              : '',
          storyReason:
            typeof raw.storyReason === 'string' && raw.storyReason.trim()
              ? raw.storyReason.trim().slice(0, 180)
              : `Đang thịnh hành lúc ${clockLabel}.`,
          isMcRelated: Boolean(raw.isMcRelated || matchedRelease),
          ...(matchedRelease ? { releaseId: matchedRelease.id } : {}),
          ...(thumbnailData ? { thumbnailData } : {}),
          accentGradient: TRENDING_GRADIENTS[idx % TRENDING_GRADIENTS.length],
          updatedAt: now,
        };
      })
      .filter((x): x is ShowbizTrendingItem => Boolean(x))
      .slice(0, 10);

    return {
      ok: true,
      items: items.length ? items : buildFallbackTrendingVideos(state, phone),
      usedAi: items.length > 0,
      note: `Đã làm mới Top Trending theo thời gian thực (${clockLabel}).`,
    };
  } catch {
    const fallback = buildFallbackTrendingVideos(state, phone);
    return {
      ok: true,
      items: fallback,
      usedAi: false,
      note: 'Đã cập nhật Top Trending từ dữ liệu hiện tại trong save.',
    };
  }
}

function buildFallbackMusicComments(
  state: ArkState,
  phone: ShowbizPhoneState,
  release: ShowbizMusicRelease,
  isInitialUpload: boolean,
): {
  comments: ShowbizMusicComment[];
  deltaViews: number;
  deltaLikes: number;
  deltaShares: number;
  buzzSummary: string;
} {
  const clockLabel = getStoryClockCompactLabel(state);
  const now = Date.now();
  const knownNpc = (phone.contacts || [])[0];
  const wave = isInitialUpload ? 'đợt mở bát' : 'đợt tăng tốc view';
  const comments: ShowbizMusicComment[] = [
    {
      id: `sb_mc_${now}_1`,
      authorName: 'Mây Đu Idol 24/7',
      authorHandle: '@mayduidol',
      tone: 'stan',
      badgeLabel: 'Fan cứng',
      text: isInitialUpload
        ? `Cắm tai nghe ngay giây đầu tiên!! "${release.title}" của ${release.artistName} đúng kiểu ${release.genre} gây nghiện, đoạn điệp khúc nghe nổi da gà thật sự 🔥`
        : `Quay lại cày view lần thứ 15 rồi mà vẫn chưa chán "${release.title}"! Mọi người đừng quên share cho lên Top 1 Trending nha!!`,
      likes: isInitialUpload ? 1420 : 2840,
      createdAt: now - 4000,
      storyTimeLabel: clockLabel,
    },
    {
      id: `sb_mc_${now}_2`,
      authorName: 'Khách Qua Đường Nghe Nhạc',
      authorHandle: '@passerby_ears',
      tone: 'netizen',
      badgeLabel: 'CĐM',
      text: `Không phải fan nhưng lướt thấy "${release.title}" trên tab thịnh hành nên bấm nghe thử. Công nhận màu nhạc của ${release.artistName} lần này có gu và dễ nghe hơn hẳn mấy bài đại trà.`,
      likes: isInitialUpload ? 860 : 1930,
      createdAt: now - 3000,
      storyTimeLabel: clockLabel,
    },
    {
      id: `sb_mc_${now}_3`,
      authorName: 'Anti Thích Soi Beat',
      authorHandle: '@soibeat_kpop',
      tone: 'hater',
      badgeLabel: 'Anti-fan',
      text: isInitialUpload
        ? `Mới ra mà fan khen tận mây xanh rồi, để xem trụ nổi top trending qua 48 tiếng không hay lại toàn fan tự cày view?`
        : `Nghe cũng tạm ổn thôi chứ làm gì tới mức "siêu phẩm", nhưng công nhận lần này ${release.artistName} đầu tư hình ảnh kỹ phết.`,
      likes: isInitialUpload ? 195 : 412,
      createdAt: now - 2000,
      storyTimeLabel: clockLabel,
    },
    {
      id: `sb_mc_${now}_4`,
      authorName: 'Minh Khoa Mixing',
      authorHandle: '@khoa_mixmaster',
      tone: 'critic',
      badgeLabel: 'Producer',
      text: `Phần phối khí ${release.genre} xử lý vocal sạch, nhịp chuyển đoạn mượt. Nếu ${release.artistName} mang "${release.title}" lên sân khấu live band chắc chắn bùng nổ.`,
      likes: isInitialUpload ? 640 : 1290,
      createdAt: now - 1000,
      storyTimeLabel: clockLabel,
    },
  ];

  if (knownNpc) {
    comments.push({
      id: `sb_mc_${now}_5`,
      authorName: knownNpc.name,
      authorHandle: knownNpc.handle,
      tone: 'npc',
      badgeLabel: knownNpc.role || 'Quen biết',
      text: `Chúc mừng ra mắt "${release.title}" nhé ${release.artistName}! Nghe xong là nhớ ngay không khí hôm trước luôn.`,
      likes: isInitialUpload ? 3200 : 5400,
      createdAt: now,
      storyTimeLabel: clockLabel,
    });
  }

  return {
    comments,
    deltaViews: isInitialUpload ? 148_000 : 215_000,
    deltaLikes: isInitialUpload ? 24_600 : 31_400,
    deltaShares: isInitialUpload ? 6_800 : 9_200,
    buzzSummary: `Bùng nổ ${wave} lúc ${clockLabel}: fan khen mạnh phần giai điệu ${release.genre}, cộng đồng mạng tranh luận sôi nổi.`,
  };
}

export async function generateMusicFanReactionsWithAi(
  state: ArkState,
  phone: ShowbizPhoneState,
  release: ShowbizMusicRelease,
  options?: { isInitialUpload?: boolean },
): Promise<{
  ok: boolean;
  newComments: ShowbizMusicComment[];
  deltaViews: number;
  deltaLikes: number;
  deltaShares: number;
  trendingRank?: number;
  fanBuzzSummary: string;
  usedAi: boolean;
}> {
  const isInitialUpload = Boolean(options?.isInitialUpload);
  const runtime = resolveShowbizPhoneRuntimeSummary(state.config);
  const clockLabel = getStoryClockCompactLabel(state);
  const now = Date.now();

  if (!runtime.isReady) {
    const fb = buildFallbackMusicComments(state, phone, release, isInitialUpload);
    return {
      ok: true,
      newComments: fb.comments,
      deltaViews: fb.deltaViews,
      deltaLikes: fb.deltaLikes,
      deltaShares: fb.deltaShares,
      trendingRank: release.trendingRank || (isInitialUpload ? 4 : Math.max(1, (release.trendingRank || 4) - 1)),
      fanBuzzSummary: fb.buzzSummary,
      usedAi: false,
    };
  }

  try {
    const effectiveState = buildShowbizPhoneEffectiveState(state);
    const context = buildCompactStoryContext(state, phone);
    const existingPreview = (release.comments || [])
      .slice(0, 6)
      .map((c) => `- ${c.authorName} [${c.tone}]: ${c.text}`)
      .join('\n');

    const prompt = [
      `Nghệ sĩ ${release.artistName} (${release.artistHandle}) vừa ${isInitialUpload ? 'UPLOAD MỚI' : 'CẬP NHẬT TƯƠNG TÁC THỜI GIAN THỰC CHO'} sản phẩm âm nhạc sau:`,
      `- Tên bài: "${release.title}" (${release.releaseType.toUpperCase()})`,
      `- Thể loại / Phong cách: ${release.genre}`,
      `- Mô tả / Lời / Concept: ${release.description || '(không ghi thêm)'}`,
      `- Chỉ số hiện tại: ${release.viewsCount} lượt xem · ${release.likesCount} tim · ${release.sharesCount} chia sẻ`,
      existingPreview ? `Bình luận trước đó (không lặp lại nguyên văn):\n${existingPreview}` : '',
      ``,
      `Hãy tạo 6 bình luận thời gian thực sống động của fan MXH idol & cộng đồng mạng (gồm đa dạng sắc thái: stan/fan đu idol, netizen qua đường, hater/anti-fan bám sát drama nếu có trong save, critic/producer nhận xét chuyên môn, và 1 NPC trong danh bạ save nếu hợp lý).`,
      `Chỉ trả về JSON thuần theo đúng cấu trúc:`,
      `{"deltaViews":185000,"deltaLikes":26400,"deltaShares":7200,"trendingRank":2,"fanBuzzSummary":"Tóm tắt 1 câu ngắn phản ứng cộng đồng mạng hiện tại","comments":[{"authorName":"...","authorHandle":"@...","tone":"stan|fan|netizen|hater|critic|npc","badgeLabel":"Fan cứng|Đu idol|CĐM|Anti-fan|Producer|Đồng nghiệp","text":"Nội dung bình luận tự nhiên như fan showbiz thật","likes":1240}]}`,
      ``,
      context,
    ]
      .filter(Boolean)
      .join('\n');

    const res = await callAiJsonOrTextDetailed(effectiveState, prompt, {
      systemPrompt: `Bạn là hệ thống mô phỏng phản ứng fan MXH idol & bình luận YouTube/âm nhạc thời gian thực. Viết sinh động, đời thường, bám sát danh tiếng/drama/bối cảnh trong save. ${SHOWBIZ_BOUNDARY_RULE}`,
      taskSlot: 'showbizPhone',
      timeoutMs: 45000,
      maxTokens: 1500,
      logPrefix: '[ShowbizMusic:FanReactions]',
    });

    if (!res.ok || !res.text) {
      const fb = buildFallbackMusicComments(state, phone, release, isInitialUpload);
      return {
        ok: true,
        newComments: fb.comments,
        deltaViews: fb.deltaViews,
        deltaLikes: fb.deltaLikes,
        deltaShares: fb.deltaShares,
        trendingRank: release.trendingRank || 4,
        fanBuzzSummary: fb.buzzSummary,
        usedAi: false,
      };
    }

    const parsed = tryParseJsonPayload<{
      deltaViews?: number;
      deltaLikes?: number;
      deltaShares?: number;
      trendingRank?: number;
      fanBuzzSummary?: string;
      comments?: Array<Record<string, unknown>>;
    }>(res.text);

    const validTones = new Set<ShowbizFanCommentTone>([
      'fan',
      'stan',
      'netizen',
      'hater',
      'critic',
      'npc',
    ]);
    const rawComments = Array.isArray(parsed?.comments) ? parsed.comments : [];
    const newComments: ShowbizMusicComment[] = rawComments
      .map((c, idx): ShowbizMusicComment | null => {
        const text = typeof c.text === 'string' ? c.text.trim().slice(0, 360) : '';
        if (!text) return null;
        const rawTone = String(c.tone || 'fan').trim().toLowerCase() as ShowbizFanCommentTone;
        const tone: ShowbizFanCommentTone = validTones.has(rawTone) ? rawTone : 'fan';
        const authorName =
          typeof c.authorName === 'string' && c.authorName.trim()
            ? c.authorName.trim().slice(0, 56)
            : 'Fan Showbiz';
        return {
          id: `sb_mc_ai_${now}_${idx}`,
          authorName,
          authorHandle:
            typeof c.authorHandle === 'string' && c.authorHandle.trim()
              ? c.authorHandle.trim().startsWith('@')
                ? c.authorHandle.trim().slice(0, 36)
                : `@${c.authorHandle.trim().slice(0, 35)}`
              : makeShowbizHandle(authorName, idx + 1),
          tone,
          badgeLabel:
            typeof c.badgeLabel === 'string' && c.badgeLabel.trim()
              ? c.badgeLabel.trim().slice(0, 28)
              : undefined,
          text,
          likes:
            typeof c.likes === 'number' && Number.isFinite(c.likes)
              ? Math.max(12, Math.round(c.likes))
              : Math.round(980 / (idx + 1) + 95),
          createdAt: now - (rawComments.length - idx) * 1000,
          storyTimeLabel: clockLabel,
        };
      })
      .filter((x): x is ShowbizMusicComment => Boolean(x))
      .slice(0, 10);

    if (!newComments.length) {
      const fb = buildFallbackMusicComments(state, phone, release, isInitialUpload);
      return {
        ok: true,
        newComments: fb.comments,
        deltaViews: fb.deltaViews,
        deltaLikes: fb.deltaLikes,
        deltaShares: fb.deltaShares,
        trendingRank: release.trendingRank || 4,
        fanBuzzSummary: fb.buzzSummary,
        usedAi: false,
      };
    }

    return {
      ok: true,
      newComments,
      deltaViews:
        typeof parsed?.deltaViews === 'number' && Number.isFinite(parsed.deltaViews)
          ? Math.max(5_000, Math.round(parsed.deltaViews))
          : isInitialUpload
            ? 165_000
            : 240_000,
      deltaLikes:
        typeof parsed?.deltaLikes === 'number' && Number.isFinite(parsed.deltaLikes)
          ? Math.max(800, Math.round(parsed.deltaLikes))
          : isInitialUpload
            ? 24_000
            : 34_000,
      deltaShares:
        typeof parsed?.deltaShares === 'number' && Number.isFinite(parsed.deltaShares)
          ? Math.max(200, Math.round(parsed.deltaShares))
          : isInitialUpload
            ? 5_400
            : 8_900,
      trendingRank:
        typeof parsed?.trendingRank === 'number' && Number.isFinite(parsed.trendingRank)
          ? Math.max(1, Math.min(30, Math.round(parsed.trendingRank)))
          : release.trendingRank || 3,
      fanBuzzSummary:
        typeof parsed?.fanBuzzSummary === 'string' && parsed.fanBuzzSummary.trim()
          ? parsed.fanBuzzSummary.trim().slice(0, 190)
          : `Phản ứng fan MXH tăng nhiệt lúc ${clockLabel}.`,
      usedAi: true,
    };
  } catch {
    const fb = buildFallbackMusicComments(state, phone, release, isInitialUpload);
    return {
      ok: true,
      newComments: fb.comments,
      deltaViews: fb.deltaViews,
      deltaLikes: fb.deltaLikes,
      deltaShares: fb.deltaShares,
      trendingRank: release.trendingRank || 4,
      fanBuzzSummary: fb.buzzSummary,
      usedAi: false,
    };
  }
}

function buildFallbackNewsArticles(
  state: ArkState,
  phone: ShowbizPhoneState,
): ShowbizNewsArticle[] {
  const mc = getShowbizMcProfile(state);
  const clockLabel = getStoryClockCompactLabel(state);
  const now = Date.now();
  const articles: ShowbizNewsArticle[] = [];

  const latestTurn = (state.turns || []).length
    ? state.turns[state.turns.length - 1]
    : null;
  const latestSceneText = latestTurn
    ? stripStoryPlanningAndMeta(latestTurn.assistant || '').replace(/\s+/g, ' ').trim()
    : '';
  const dramaPost = (phone.posts || []).find((p) => p.isDrama) || (phone.posts || [])[0];
  const latestRelease = (phone.musicReleases || [])[0];
  const topNpc = (phone.contacts || [])[0];

  if (latestRelease) {
    articles.push({
      id: `sb_news_rel_${latestRelease.id}`,
      headline: `${latestRelease.artistName} gây sốt với "${latestRelease.title}": Phản ứng fan vượt kỳ vọng`,
      subheadline: `Ngay sau khi ra mắt bản ${latestRelease.releaseType.toUpperCase()} mang màu sắc ${latestRelease.genre}, lượng thảo luận trên MXH đã tăng vọt.`,
      category: 'music',
      sourceOutlet: 'Billboard Showbiz VN',
      authorByline: 'Ban Âm Nhạc',
      publishedLabel: clockLabel,
      readMinutes: 3,
      bodyParagraphs: [
        `Không cần chiêu trò ồn ào, "${latestRelease.title}" của ${latestRelease.artistName} (${latestRelease.artistHandle}) nhanh chóng thu về ${formatCompactMediaCount(latestRelease.viewsCount)} lượt xem cùng hàng nghìn bình luận sôi nổi ngay trong ngày phát hành.`,
        latestRelease.description || `Bản thu mang đậm dấu ấn cá nhân với cách xử lý giai điệu hiện đại, dễ chạm cảm xúc khán giả trẻ.`,
        latestRelease.fanBuzzSummary || `Nhiều người nghe đánh giá đây là bước chuyển mình đáng chú ý, mở ra khả năng công phá các bảng xếp hạng âm nhạc trong tuần tới.`,
      ],
      relatedCharacters: [latestRelease.artistName, mc.realName].filter(Boolean),
      quoteHighlight: `"Khán giả tìm thấy đúng chất riêng không lẫn vào đâu được trong từng đoạn điệp khúc của ${latestRelease.artistName}."`,
      thumbnailData: latestRelease.coverAvatarData || mc.avatarData,
      accentGradient: NEWS_GRADIENTS.music,
      viewsCount: Math.max(84_000, Math.round(latestRelease.viewsCount * 0.45)),
      isBreaking: true,
      createdAt: now,
    });
  }

  if (dramaPost) {
    articles.push({
      id: `sb_news_post_${dramaPost.id}`,
      headline: dramaPost.isDrama
        ? `CĐM dậy sóng trước động thái mới của ${dramaPost.authorName} trên MXH`
        : `Bài đăng mới của ${dramaPost.authorName} thu hút bão tương tác từ giới giải trí`,
      subheadline: dramaPost.content.slice(0, 150),
      category: dramaPost.isDrama ? 'drama' : 'industry',
      sourceOutlet: 'Dispatch Entertainment',
      authorByline: 'Phóng viên Hiện trường',
      publishedLabel: clockLabel,
      readMinutes: 4,
      bodyParagraphs: [
        `Vào thời điểm ${clockLabel}, tài khoản ${dramaPost.authorName} (${dramaPost.authorHandle}) bất ngờ đăng tải nội dung khiến cộng đồng mạng lập tức chia làm nhiều luồng tranh luận: "${dramaPost.content.slice(0, 220)}".`,
        `Chỉ trong thời gian ngắn, bài viết đã ghi nhận ${formatCompactMediaCount(dramaPost.likes)} lượt thích và ${dramaPost.comments?.length || 0} bình luận nổi bật từ cả fan lẫn các tài khoản giải trí.`,
        `Giới quan sát nhận định diễn biến này có thể kéo theo những màn đáp trả hoặc động thái bất ngờ tiếp theo từ các nhân vật liên quan.`,
      ],
      relatedCharacters: [dramaPost.authorName, mc.name].filter(Boolean),
      quoteHighlight: `"Một bài đăng tưởng như vu vơ lại đủ sức xoay chuyển toàn bộ cục diện dư luận tối nay."`,
      thumbnailData: dramaPost.imageData || dramaPost.authorAvatarData,
      accentGradient: dramaPost.isDrama ? NEWS_GRADIENTS.drama : NEWS_GRADIENTS.industry,
      viewsCount: Math.max(62_000, dramaPost.likes * 6 + 18_000),
      isBreaking: Boolean(dramaPost.isDrama),
      createdAt: now - 1000,
    });
  }

  articles.push({
    id: `sb_news_story_${now}`,
    headline: topNpc
      ? `Phỏng vấn độc quyền: ${topNpc.name} nói gì về lịch trình gần đây cùng ${mc.name}?`
      : `Tiêu điểm Showbiz: Lịch trình kín tiếng và bước đi tiếp theo của ${mc.name}`,
    subheadline: latestSceneText
      ? `${latestSceneText.slice(0, 155)}...`
      : `Giới truyền thông đồng loạt đổ dồn sự chú ý vào những chuyển động mới nhất xoay quanh ${mc.name}.`,
    category: 'interview',
    sourceOutlet: 'StarVibe Magazine',
    authorByline: 'Biên tập viên Văn hóa',
    publishedLabel: clockLabel,
    readMinutes: 5,
    bodyParagraphs: [
      `Trong buổi trò chuyện nhanh bên lề sự kiện lúc ${clockLabel}, những câu chuyện xoay quanh ${mc.name}${topNpc ? ` và ${topNpc.name}` : ''} tiếp tục trở thành tâm điểm được giới phóng viên săn đón.`,
      latestSceneText
        ? `Theo ghi nhận từ những diễn biến mới nhất: ${latestSceneText.slice(0, 320)}`
        : `Dù giữ lịch trình khá kín tiếng, mỗi lần xuất hiện của ${mc.name} đều nhanh chóng lọt top chủ đề nóng trên các diễn đàn giải trí.`,
      `PV: "Kế hoạch lớn tiếp theo trong thời gian tới là gì?" — Đại diện ekip cho biết mọi bất ngờ đang được chuẩn bị kỹ lưỡng và sẽ sớm công bố với người hâm mộ.`,
    ],
    relatedCharacters: [mc.name, topNpc?.name || ''].filter(Boolean),
    quoteHighlight: `"Áp lực dư luận luôn ở đó, nhưng sản phẩm và bản lĩnh trên sân khấu mới là câu trả lời thuyết phục nhất."`,
    thumbnailData: resolveBestThumbnailFromSave(state, phone, [topNpc?.name || '', mc.name]),
    accentGradient: NEWS_GRADIENTS.interview,
    viewsCount: 54_800,
    createdAt: now - 2000,
  });

  articles.push({
    id: `sb_news_fashion_${now}`,
    headline: `Góc thời trang & ống kính paparazzi: Gu ăn mặc nổi bật của dàn sao tuần này`,
    subheadline: `Phong cách tối giản pha chất đường phố cao cấp đang phủ sóng từ phòng thu đến thảm đỏ sự kiện.`,
    category: 'fashion',
    sourceOutlet: 'Vogue Street Insider',
    authorByline: 'Stylist Desk',
    publishedLabel: clockLabel,
    readMinutes: 3,
    bodyParagraphs: [
      `Bên cạnh âm nhạc và drama hậu trường, phong cách xuất hiện đời thường của ${mc.name} cùng giới nghệ sĩ trẻ đang tạo nên làn sóng tìm kiếm phụ kiện trên các nền tảng mua sắm.`,
      `Các thương hiệu lớn cũng bắt đầu theo sát độ thảo luận tự nhiên của từng nghệ sĩ để chuẩn bị cho mùa chiến dịch quảng bá sắp tới.`,
    ],
    relatedCharacters: [mc.name],
    thumbnailData: mc.avatarData,
    accentGradient: NEWS_GRADIENTS.fashion,
    viewsCount: 31_400,
    createdAt: now - 3000,
  });

  return articles;
}

export async function refreshShowbizNewsWithAi(
  state: ArkState,
  phone: ShowbizPhoneState,
): Promise<{ ok: boolean; articles: ShowbizNewsArticle[]; usedAi: boolean; note: string }> {
  const runtime = resolveShowbizPhoneRuntimeSummary(state.config);
  const clockLabel = getStoryClockCompactLabel(state);
  const now = Date.now();

  if (!runtime.isReady) {
    const fallback = buildFallbackNewsArticles(state, phone);
    return {
      ok: true,
      articles: fallback,
      usedAi: false,
      note: 'Đã tổng hợp bản tin Showbiz từ diễn biến truyện và MXH hiện tại.',
    };
  }

  try {
    const effectiveState = buildShowbizPhoneEffectiveState(state);
    const context = buildCompactStoryContext(state, phone);
    const prompt = [
      `Hãy đóng vai tòa soạn báo giải trí chuyên nghiệp và tổng hợp 5–6 bài báo "Tin tức Showbiz" mới nhất vào thời điểm ${clockLabel}, dựa TRỰC TIẾP trên diễn biến câu chuyện chính, bài đăng/drama MXH, sản phẩm âm nhạc và các nhân vật trong save.`,
      `Yêu cầu đa dạng thể loại: ít nhất 1 bài drama/tin nóng (category:"drama"), 1–2 bài phỏng vấn nghệ sĩ có hỏi-đáp ngắn (category:"interview"), 1 bài âm nhạc/sản phẩm (category:"music"), và tin hậu trường/thời trang (category:"fashion" hoặc "industry").`,
      `Mỗi bài cần có tiêu đề sắc nét kiểu báo showbiz, sapo ngắn, 3–4 đoạn nội dung chi tiết đọc đã mắt, 1 câu trích dẫn đắt giá (quoteHighlight), danh sách nhân vật liên quan (relatedCharacters) để tự khớp ảnh đại diện/thumbnail, và 1 gợi ý ảnh ngắn tiếng Anh (thumbnailPrompt).`,
      `Chỉ trả về JSON thuần theo cấu trúc:`,
      `{"articles":[{"headline":"...","subheadline":"...","category":"drama|interview|music|fashion|industry","sourceOutlet":"Dispatch Showbiz|StarDaily|Vibe Magazine|Billboard Insider","authorByline":"Tên phóng viên","publishedLabel":"${clockLabel}","readMinutes":3,"bodyParagraphs":["Đoạn 1...","Đoạn 2...","Đoạn 3..."],"relatedCharacters":["Tên NV 1"],"quoteHighlight":"Câu trích dẫn nổi bật","thumbnailPrompt":"editorial press photo of ...","viewsCount":95000,"isBreaking":true}]}`,
      ``,
      context,
    ].join('\n');

    const res = await callAiJsonOrTextDetailed(effectiveState, prompt, {
      systemPrompt: `Bạn là Tổng biên tập ứng dụng Tin tức Showbiz hiện đại. Tổng hợp chính xác sự kiện từ truyện chính và MXH thành bài báo chân thực, hấp dẫn, không bịa yếu tố siêu nhiên hay cổ trang. ${SHOWBIZ_BOUNDARY_RULE}`,
      taskSlot: 'showbizPhone',
      timeoutMs: 48000,
      maxTokens: 2200,
      logPrefix: '[ShowbizNews:Synthesize]',
    });

    if (!res.ok || !res.text) {
      const fallback = buildFallbackNewsArticles(state, phone);
      return {
        ok: true,
        articles: fallback,
        usedAi: false,
        note: `Đã tổng hợp tin cục bộ (${res.errorMessage || 'AI không phản hồi'}).`,
      };
    }

    const parsed = tryParseJsonPayload<{ articles?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(res.text);
    const rawList = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.articles)
        ? parsed.articles
        : [];

    if (!rawList.length) {
      const fallback = buildFallbackNewsArticles(state, phone);
      return {
        ok: true,
        articles: fallback,
        usedAi: false,
        note: 'Đã tổng hợp bản tin từ dữ liệu truyện & MXH hiện tại.',
      };
    }

    const validCats = new Set<ShowbizNewsCategory>([
      'drama',
      'interview',
      'music',
      'fashion',
      'industry',
    ]);

    const articles: ShowbizNewsArticle[] = rawList
      .map((raw, idx): ShowbizNewsArticle | null => {
        const headline =
          typeof raw.headline === 'string' ? raw.headline.trim().slice(0, 160) : '';
        if (!headline) return null;
        const rawCat = String(raw.category || 'drama').trim().toLowerCase() as ShowbizNewsCategory;
        const category: ShowbizNewsCategory = validCats.has(rawCat) ? rawCat : 'drama';
        const relatedCharacters = Array.isArray(raw.relatedCharacters)
          ? raw.relatedCharacters
              .map((c) => (typeof c === 'string' ? c.trim().slice(0, 48) : ''))
              .filter(Boolean)
              .slice(0, 6)
          : [];
        const bodyParagraphs = Array.isArray(raw.bodyParagraphs)
          ? raw.bodyParagraphs
              .map((p) => (typeof p === 'string' ? p.trim().slice(0, 600) : ''))
              .filter(Boolean)
              .slice(0, 10)
          : [];
        const subheadline =
          typeof raw.subheadline === 'string'
            ? raw.subheadline.trim().slice(0, 240)
            : bodyParagraphs[0]?.slice(0, 180) || headline;

        const thumbnailData = resolveBestThumbnailFromSave(state, phone, [
          ...relatedCharacters,
          headline,
        ]);

        return {
          id: `sb_news_ai_${now}_${idx}`,
          headline,
          subheadline,
          category,
          sourceOutlet:
            typeof raw.sourceOutlet === 'string' && raw.sourceOutlet.trim()
              ? raw.sourceOutlet.trim().slice(0, 56)
              : 'Showbiz Daily',
          authorByline:
            typeof raw.authorByline === 'string' && raw.authorByline.trim()
              ? raw.authorByline.trim().slice(0, 64)
              : undefined,
          publishedLabel:
            typeof raw.publishedLabel === 'string' && raw.publishedLabel.trim()
              ? raw.publishedLabel.trim().slice(0, 48)
              : clockLabel,
          readMinutes:
            typeof raw.readMinutes === 'number' && Number.isFinite(raw.readMinutes)
              ? Math.max(1, Math.min(15, Math.round(raw.readMinutes)))
              : 3,
          bodyParagraphs: bodyParagraphs.length ? bodyParagraphs : [subheadline],
          relatedCharacters,
          quoteHighlight:
            typeof raw.quoteHighlight === 'string' && raw.quoteHighlight.trim()
              ? raw.quoteHighlight.trim().slice(0, 260)
              : undefined,
          ...(thumbnailData ? { thumbnailData } : {}),
          ...(typeof raw.thumbnailPrompt === 'string' && raw.thumbnailPrompt.trim()
            ? { thumbnailPrompt: raw.thumbnailPrompt.trim().slice(0, 340) }
            : {}),
          accentGradient: NEWS_GRADIENTS[category],
          viewsCount:
            typeof raw.viewsCount === 'number' && Number.isFinite(raw.viewsCount)
              ? Math.max(1_500, Math.round(raw.viewsCount))
              : Math.round(115_000 / (idx + 1) + 12_000),
          isBreaking: Boolean(raw.isBreaking || idx === 0),
          createdAt: now - idx * 1000,
        };
      })
      .filter((x): x is ShowbizNewsArticle => Boolean(x))
      .slice(0, 10);

    return {
      ok: true,
      articles: articles.length ? articles : buildFallbackNewsArticles(state, phone),
      usedAi: articles.length > 0,
      note: `AI đã tổng hợp ${articles.length} tin tức Showbiz mới nhất theo truyện & MXH.`,
    };
  } catch {
    const fallback = buildFallbackNewsArticles(state, phone);
    return {
      ok: true,
      articles: fallback,
      usedAi: false,
      note: 'Đã tổng hợp bản tin Showbiz từ diễn biến hiện tại.',
    };
  }
}

export async function generateNewsThumbnailWithAi(
  state: ArkState,
  article: ShowbizNewsArticle,
): Promise<{ ok: boolean; thumbnailData?: string; note: string }> {
  const prompt =
    article.thumbnailPrompt ||
    `Editorial entertainment press photography representing modern showbiz headline: ${article.headline}, cinematic press lighting, magazine cover quality, 4:3 horizontal framing, realistic modern setting, no text, no watermark`;
  const gen = await renderImageWithConfiguredProvider(
    state,
    prompt,
    '1024x768',
    '[ShowbizNews:Thumbnail]',
  );
  if (!gen.ok || !gen.imageUrl) {
    return {
      ok: false,
      note: gen.error || 'Chưa tạo được ảnh thumbnail cho bài báo.',
    };
  }
  const compressed = await compressMusicCoverAvatar(gen.imageUrl, {
    maxEdge: 420,
    quality: 0.72,
  });
  return {
    ok: true,
    thumbnailData: compressed.ok && compressed.imageData ? compressed.imageData : gen.imageUrl,
    note: `Đã tạo ảnh thumbnail báo chí (~${compressed.approxKb || 32} KB).`,
  };
}

export function buildMusicReleaseStoryBridgePrompt(
  release: ShowbizMusicRelease,
  mcName: string,
  focus: 'release' | 'comments' = 'release',
): string {
  const topComments = (release.comments || [])
    .slice(0, 3)
    .map((c) => `- ${c.authorName} (${c.badgeLabel || c.tone}): "${c.text}"`)
    .join('\n');

  if (focus === 'comments') {
    return [
      `${mcName} mở ứng dụng Video & Âm nhạc trên điện thoại xem luồng bình luận thời gian thực của fan MXH idol dưới sản phẩm "${release.title}" (${release.releaseType.toUpperCase()} · ${release.genre}, hiện đạt ${formatCompactMediaCount(release.viewsCount)} lượt xem và ${formatCompactMediaCount(release.likesCount)} lượt thích).`,
      release.fanBuzzSummary ? `Tình hình dư luận: ${release.fanBuzzSummary}` : '',
      topComments ? `Một số bình luận nổi bật của fan & cộng đồng mạng:\n${topComments}` : '',
      `Hãy tiếp diễn mạch truyện chính theo bối cảnh hiện tại của ${mcName}, khắc họa phản ứng tự nhiên của ${mcName} và những người xung quanh trước làn sóng bình luận này.`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  return [
    `${mcName} (tài khoản ${release.artistName} ${release.artistHandle}) vừa đăng tải sản phẩm âm nhạc mới "${release.title}" (${release.releaseType.toUpperCase()} · thể loại ${release.genre}) lên nền tảng Video & Âm nhạc.`,
    release.description ? `Nội dung / concept bài nhạc: ${release.description.slice(0, 260)}` : '',
    `Hiện sản phẩm đang đạt ${formatCompactMediaCount(release.viewsCount)} lượt xem, ${formatCompactMediaCount(release.likesCount)} tim${release.trendingRank ? `, giữ hạng #${release.trendingRank} Top Trending` : ''}.`,
    topComments ? `Phản ứng ban đầu từ fan MXH idol:\n${topComments}` : '',
    `Hãy diễn giải sự kiện ra mắt sản phẩm âm nhạc này và dư âm thực tế của nó vào thẳng mạch truyện chính, bám sát bối cảnh và nhân vật đang có mặt quanh ${mcName}.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function buildTrendingStoryBridgePrompt(
  item: ShowbizTrendingItem,
  mcName: string,
): string {
  return [
    `${mcName} lướt bảng Top Trending Video & Âm nhạc trên điện thoại và chú ý tới video đang đứng #${item.rank} Thịnh hành: "${item.title}" từ kênh ${item.channelName} (${item.channelHandle}) với ${formatCompactMediaCount(item.viewsCount)} lượt xem.`,
    item.summary ? `Tóm tắt nội dung: ${item.summary}` : '',
    item.storyReason ? `Lý do gây bão: ${item.storyReason}` : '',
    `Hãy đưa diễn biến Top Trending này vào mạch truyện chính một cách tự nhiên, bám sát vị trí, cảm xúc và mối quan hệ hiện tại của ${mcName}.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function buildNewsArticleStoryBridgePrompt(
  article: ShowbizNewsArticle,
  mcName: string,
): string {
  return [
    `${mcName} đọc được bài báo mới trên ứng dụng Tin tức Showbiz (${article.sourceOutlet} · ${article.publishedLabel}): "${article.headline}".`,
    article.subheadline ? `Tóm tắt: ${article.subheadline}` : '',
    article.quoteHighlight ? `Trích dẫn gây chú ý: ${article.quoteHighlight}` : '',
    `Hãy tiếp diễn mạch truyện chính khi thông tin từ bài báo này lan truyền và tác động thực tế tới ${mcName} cùng các nhân vật liên quan trong bối cảnh hiện tại.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}
