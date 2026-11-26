import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BadgeCheck,
  BookOpenCheck,
  Disc3,
  Eye,
  Flame,
  Heart,
  ImagePlus,
  Loader2,
  MessageSquare,
  Music2,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ArkState,
  ShowbizFanCommentTone,
  ShowbizMusicComment,
  ShowbizMusicRelease,
  ShowbizMusicReleaseType,
  ShowbizPhoneState,
  ShowbizTrendingCategory,
  ShowbizTrendingItem,
} from '../types/ark';
import { hasImageGeneratorConfigured } from '../types/ark';
import { useResolvedMediaUrl } from '../hooks/useResolvedMediaUrl';
import {
  buildMusicReleaseStoryBridgePrompt,
  buildTrendingStoryBridgePrompt,
  composeAndGenerateMusicCoverWithAi,
  compressMusicCoverAvatar,
  formatCompactMediaCount,
  generateMusicFanReactionsWithAi,
  getStoryClockCompactLabel,
  refreshShowbizTrendingWithAi,
} from '../utils/showbizMediaEngine';
import { getShowbizMcProfile, makeShowbizHandle } from '../utils/showbizPhone';

type VideoMusicSubTab = 'trending' | 'upload' | 'my_music';
type FanToneFilter = 'all' | 'fan' | 'netizen' | 'hater' | 'critic';

interface ShowbizVideoMusicAppProps {
  state: ArkState;
  phone: ShowbizPhoneState;
  onUpdatePhone: (
    updater: (prev: ShowbizPhoneState) => ShowbizPhoneState,
  ) => void;
  onBridgeToStory: (
    storyPrompt: string,
    options?: { autoSend?: boolean },
  ) => void;
  onShowBanner?: (text: string, type?: 'info' | 'err') => void;
}

const RELEASE_TYPE_LABELS: Record<ShowbizMusicReleaseType, string> = {
  single: 'Single',
  mv: 'MV Official',
  demo: 'Demo / Audio',
  live: 'Live Stage',
  ep: 'EP / Mini Album',
};

const TRENDING_CATEGORY_LABELS: Record<ShowbizTrendingCategory, string> = {
  music: 'Âm nhạc',
  drama: 'Drama / Nóng',
  stage: 'Sân khấu',
  variety: 'Giải trí',
  vlog: 'Hậu trường',
  interview: 'Phỏng vấn',
};

const GENRE_PRESETS = [
  'Pop / R&B',
  'Hip-Hop / Rap',
  'Ballad / Acoustic',
  'K-Pop / Dance',
  'Indie / Synthpop',
  'City Pop / Funk',
];

function getToneLabel(tone: ShowbizFanCommentTone, badgeLabel?: string): string {
  if (badgeLabel) return badgeLabel;
  switch (tone) {
    case 'stan':
      return 'Fan cứng';
    case 'fan':
      return 'Fan idol';
    case 'hater':
      return 'Anti-fan';
    case 'critic':
      return 'Chuyên môn';
    case 'npc':
      return 'Trong giới';
    default:
      return 'CĐM';
  }
}

function getToneTextColor(tone: ShowbizFanCommentTone): string {
  switch (tone) {
    case 'stan':
    case 'fan':
      return 'text-rose-300';
    case 'hater':
      return 'text-amber-300';
    case 'critic':
      return 'text-sky-300';
    case 'npc':
      return 'text-emerald-300';
    default:
      return 'text-slate-400';
  }
}

/**
 * Small crisp cover avatar stored strictly inside each Main music release record.
 * Never depends on or shares chat-turn temporary image arrays.
 */
const MusicCoverAvatar: React.FC<{
  src?: string;
  title: string;
  size?: 'sm' | 'md' | 'lg';
}> = React.memo(({ src, title, size = 'md' }) => {
  const { resolvedUrl } = useResolvedMediaUrl(src, {
    keyHint: `sb_music_cov_${title.slice(0, 18)}`,
    pageIndex: null,
    kind: 'misc',
    enabled: Boolean(src),
  });
  const [imgFailed, setImgFailed] = useState(false);

  const sizeClass =
    size === 'sm'
      ? 'h-11 w-11 rounded-xl'
      : size === 'lg'
        ? 'h-16 w-16 rounded-2xl'
        : 'h-13 w-13 rounded-xl';

  if (resolvedUrl && !imgFailed) {
    return (
      <div
        className={`${sizeClass} relative shrink-0 overflow-hidden bg-slate-900 ring-1 ring-white/15`}
      >
        <img
          src={resolvedUrl}
          alt={`Ảnh bìa ${title}`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} flex shrink-0 items-center justify-center bg-gradient-to-br from-rose-600/80 via-fuchsia-700/75 to-slate-900 text-white ring-1 ring-white/15`}
      aria-label={`Bìa nhạc mặc định ${title}`}
    >
      <Disc3 className={size === 'lg' ? 'h-7 w-7' : 'h-5 w-5'} />
    </div>
  );
});

const TrendingThumb: React.FC<{
  item: ShowbizTrendingItem;
}> = React.memo(({ item }) => {
  const { resolvedUrl } = useResolvedMediaUrl(item.thumbnailData, {
    keyHint: `sb_tr_thumb_${item.id}`,
    pageIndex: null,
    kind: 'misc',
    enabled: Boolean(item.thumbnailData),
  });
  const [failed, setFailed] = useState(false);

  return (
    <div
      className="relative h-[74px] w-[118px] shrink-0 overflow-hidden rounded-xl ring-1 ring-white/12 sm:h-[82px] sm:w-[134px]"
      style={{
        background:
          item.accentGradient ||
          'linear-gradient(135deg, #991b1b 0%, #be123c 50%, #111827 100%)',
      }}
    >
      {resolvedUrl && !failed ? (
        <>
          <img
            src={resolvedUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
        </>
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/25">
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          </div>
        </div>
      )}
      <span className="absolute top-1.5 left-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
        #{item.rank}
      </span>
      <span className="absolute right-1.5 bottom-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-100 tabular-nums">
        {item.durationLabel}
      </span>
    </div>
  );
});

export const ShowbizVideoMusicApp: React.FC<ShowbizVideoMusicAppProps> =
  React.memo(({ state, phone, onUpdatePhone, onBridgeToStory, onShowBanner }) => {
    const mc = useMemo(
      () => getShowbizMcProfile(state),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [
        state.player,
        state.companions,
        state.activeCompanionId,
        state.activeStoryCompanionId,
        state.portraitBank?.portraits,
        state.showbizPhone?.customDisplayName,
        state.showbizPhone?.customHandle,
      ],
    );

    const storyClockLabel = getStoryClockCompactLabel(state);
    const trendingItems = phone.trendingVideos || [];
    const musicReleases = phone.musicReleases || [];
    const canGenImages = hasImageGeneratorConfigured(state.config);

    const [subTab, setSubTab] = useState<VideoMusicSubTab>(
      musicReleases.length > 0 && trendingItems.length === 0
        ? 'my_music'
        : 'trending',
    );
    const [refreshingTrending, setRefreshingTrending] = useState(false);

    // Upload Music draft state (isolated from chat-turn pendingImages!)
    const [titleDraft, setTitleDraft] = useState('');
    const [releaseTypeDraft, setReleaseTypeDraft] =
      useState<ShowbizMusicReleaseType>('single');
    const [genreDraft, setGenreDraft] = useState('Pop / R&B');
    const [artistDraft, setArtistDraft] = useState(mc.name);
    const [handleDraft, setHandleDraft] = useState(mc.handle);
    const [descDraft, setDescDraft] = useState('');
    const [coverAvatarDraft, setCoverAvatarDraft] = useState<string | undefined>(
      undefined,
    );
    const [coverPromptDraft, setCoverPromptDraft] = useState('');
    const [generatingCover, setGeneratingCover] = useState(false);
    const [uploadingCoverFile, setUploadingCoverFile] = useState(false);
    const [submittingRelease, setSubmittingRelease] = useState(false);

    // Selected track in "Danh sách nhạc của Main"
    const [selectedReleaseId, setSelectedReleaseId] = useState<string>(
      musicReleases[0]?.id || '',
    );
    const [toneFilter, setToneFilter] = useState<FanToneFilter>('all');
    const [refreshingReleaseId, setRefreshingReleaseId] = useState<string | null>(
      null,
    );
    const [generatingTrackCoverId, setGeneratingTrackCoverId] = useState<
      string | null
    >(null);
    const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

    const uploadCoverInputRef = useRef<HTMLInputElement | null>(null);
    const trackCoverInputRef = useRef<HTMLInputElement | null>(null);
    const pendingTrackCoverIdRef = useRef<string | null>(null);

    const selectedRelease = useMemo(() => {
      if (!musicReleases.length) return null;
      return (
        musicReleases.find((r) => r.id === selectedReleaseId) || musicReleases[0]
      );
    }, [musicReleases, selectedReleaseId]);

    const filteredComments = useMemo(() => {
      if (!selectedRelease) return [];
      const list = selectedRelease.comments || [];
      if (toneFilter === 'all') return list;
      if (toneFilter === 'fan') {
        return list.filter(
          (c) => c.tone === 'fan' || c.tone === 'stan' || c.tone === 'npc',
        );
      }
      return list.filter((c) => c.tone === toneFilter);
    }, [selectedRelease, toneFilter]);

    const handleRefreshTrending = async () => {
      if (refreshingTrending) return;
      setRefreshingTrending(true);
      try {
        const res = await refreshShowbizTrendingWithAi(state, phone);
        if (res.ok) {
          onUpdatePhone((prev) => ({
            ...prev,
            trendingVideos: res.items,
            lastTrendingUpdatedAt: Date.now(),
          }));
          onShowBanner?.(res.note, 'info');
        }
      } finally {
        setRefreshingTrending(false);
      }
    };

    const handlePickDraftCoverFile = async (file: File) => {
      setUploadingCoverFile(true);
      try {
        const compressed = await compressMusicCoverAvatar(file, {
          maxEdge: 220,
          quality: 0.78,
        });
        if (!compressed.ok || !compressed.imageData) {
          onShowBanner?.(
            compressed.error || 'Không thể nén ảnh bìa đã chọn.',
            'err',
          );
          return;
        }
        setCoverAvatarDraft(compressed.imageData);
        onShowBanner?.(
          `Đã gắn ảnh bìa avatar gọn nhẹ (~${compressed.approxKb || 16} KB).`,
          'info',
        );
      } finally {
        setUploadingCoverFile(false);
      }
    };

    const handleGenerateDraftCover = async () => {
      if (generatingCover) return;
      if (!titleDraft.trim()) {
        onShowBanner?.(
          'Hãy nhập Tên bài hát trước để AI viết prompt ảnh bìa khớp concept.',
          'err',
        );
        return;
      }
      setGeneratingCover(true);
      try {
        const res = await composeAndGenerateMusicCoverWithAi(state, {
          title: titleDraft.trim(),
          genre: genreDraft.trim() || 'Pop / R&B',
          releaseType: releaseTypeDraft,
          description: descDraft.trim(),
          artistName: artistDraft.trim() || mc.name,
        });
        setCoverPromptDraft(res.coverPrompt);
        if (res.coverAvatarData) {
          setCoverAvatarDraft(res.coverAvatarData);
        }
        onShowBanner?.(res.note, 'info');
      } finally {
        setGeneratingCover(false);
      }
    };

    const handleUploadMusicRelease = async () => {
      if (submittingRelease) return;
      const cleanTitle = titleDraft.trim();
      if (!cleanTitle) {
        onShowBanner?.('Hãy nhập tên bài hát / demo / MV trước khi đăng.', 'err');
        return;
      }

      setSubmittingRelease(true);
      try {
        const cleanArtist = artistDraft.trim() || mc.name;
        const cleanHandle = handleDraft.trim()
          ? handleDraft.trim().startsWith('@')
            ? handleDraft.trim()
            : `@${handleDraft.trim()}`
          : makeShowbizHandle(cleanArtist);

        const now = Date.now();
        const baseRelease: ShowbizMusicRelease = {
          id: `sb_rel_${now}_${Math.random().toString(36).slice(2, 6)}`,
          title: cleanTitle,
          releaseType: releaseTypeDraft,
          genre: genreDraft.trim() || 'Pop / R&B',
          artistName: cleanArtist,
          artistHandle: cleanHandle,
          description: descDraft.trim(),
          ...(coverAvatarDraft ? { coverAvatarData: coverAvatarDraft } : {}),
          ...(coverPromptDraft.trim()
            ? { coverPrompt: coverPromptDraft.trim() }
            : {}),
          viewsCount: 0,
          likesCount: 0,
          sharesCount: 0,
          comments: [],
          createdAt: now,
          storyTimeLabel: storyClockLabel,
          lastRefreshedAt: now,
        };

        const reactRes = await generateMusicFanReactionsWithAi(
          state,
          phone,
          baseRelease,
          { isInitialUpload: true },
        );

        const finalizedRelease: ShowbizMusicRelease = {
          ...baseRelease,
          viewsCount: reactRes.deltaViews,
          likesCount: reactRes.deltaLikes,
          sharesCount: reactRes.deltaShares,
          trendingRank: reactRes.trendingRank,
          fanBuzzSummary: reactRes.fanBuzzSummary,
          comments: reactRes.newComments,
          lastRefreshedAt: Date.now(),
        };

        const promotedTrending: ShowbizTrendingItem = {
          id: `sb_tr_rel_${finalizedRelease.id}`,
          rank: 1,
          title: `${finalizedRelease.artistName} — "${finalizedRelease.title}" (${RELEASE_TYPE_LABELS[finalizedRelease.releaseType]})`,
          channelName: finalizedRelease.artistName,
          channelHandle: finalizedRelease.artistHandle,
          verified: true,
          category: finalizedRelease.releaseType === 'live' ? 'stage' : 'music',
          viewsCount: finalizedRelease.viewsCount,
          likesCount: finalizedRelease.likesCount,
          commentsCount: Math.max(finalizedRelease.comments.length * 120, 960),
          durationLabel:
            finalizedRelease.releaseType === 'mv'
              ? '3:48'
              : finalizedRelease.releaseType === 'demo'
                ? '2:18'
                : '3:32',
          publishedLabel: `Vừa đăng · ${storyClockLabel}`,
          summary:
            finalizedRelease.description.slice(0, 180) ||
            `Bản phát hành ${finalizedRelease.genre} mới của ${finalizedRelease.artistName}.`,
          storyReason: finalizedRelease.fanBuzzSummary || 'Vừa đăng tải và đang tăng tốc tương tác fan.',
          isMcRelated: true,
          releaseId: finalizedRelease.id,
          ...(finalizedRelease.coverAvatarData
            ? { thumbnailData: finalizedRelease.coverAvatarData }
            : {}),
          accentGradient:
            'linear-gradient(135deg, #991b1b 0%, #be123c 48%, #1e1b4b 100%)',
          updatedAt: Date.now(),
        };

        onUpdatePhone((prev) => {
          const prevReleases = prev.musicReleases || [];
          const prevTrending = (prev.trendingVideos || []).filter(
            (v) => v.releaseId !== finalizedRelease.id,
          );
          const mergedTrending = [promotedTrending, ...prevTrending]
            .slice(0, 10)
            .map((item, idx) => ({
              ...item,
              prevRank: item.rank,
              rank: idx + 1,
            }));
          return {
            ...prev,
            musicReleases: [finalizedRelease, ...prevReleases].slice(0, 40),
            trendingVideos: mergedTrending,
            lastTrendingUpdatedAt: Date.now(),
          };
        });

        setSelectedReleaseId(finalizedRelease.id);
        setTitleDraft('');
        setDescDraft('');
        setCoverAvatarDraft(undefined);
        setCoverPromptDraft('');
        setSubTab('my_music');
        onShowBanner?.(
          `Đã phát hành "${finalizedRelease.title}" kèm ${finalizedRelease.comments.length} bình luận fan thời gian thực!`,
          'info',
        );
      } finally {
        setSubmittingRelease(false);
      }
    };

    const handleRefreshTrackFanComments = async (
      release: ShowbizMusicRelease,
    ) => {
      if (refreshingReleaseId === release.id) return;
      setRefreshingReleaseId(release.id);
      try {
        const res = await generateMusicFanReactionsWithAi(
          state,
          phone,
          release,
          { isInitialUpload: false },
        );
        const now = Date.now();
        onUpdatePhone((prev) => {
          const nextReleases = (prev.musicReleases || []).map((r) => {
            if (r.id !== release.id) return r;
            const nextViews = r.viewsCount + res.deltaViews;
            const nextLikes = r.likesCount + res.deltaLikes;
            const nextShares = r.sharesCount + res.deltaShares;
            return {
              ...r,
              viewsCount: nextViews,
              likesCount: nextLikes,
              sharesCount: nextShares,
              trendingRank: res.trendingRank ?? r.trendingRank,
              fanBuzzSummary: res.fanBuzzSummary || r.fanBuzzSummary,
              comments: [...res.newComments, ...(r.comments || [])].slice(0, 80),
              lastRefreshedAt: now,
            };
          });
          const nextTrending = (prev.trendingVideos || []).map((t) =>
            t.releaseId === release.id
              ? {
                  ...t,
                  viewsCount: t.viewsCount + res.deltaViews,
                  likesCount: t.likesCount + res.deltaLikes,
                  commentsCount: t.commentsCount + res.newComments.length * 140,
                  storyReason: res.fanBuzzSummary || t.storyReason,
                  updatedAt: now,
                }
              : t,
          );
          return {
            ...prev,
            musicReleases: nextReleases,
            trendingVideos: nextTrending,
          };
        });
        onShowBanner?.(
          `Đã cập nhật +${res.newComments.length} bình luận fan & +${formatCompactMediaCount(res.deltaViews)} lượt xem cho "${release.title}".`,
          'info',
        );
      } finally {
        setRefreshingReleaseId(null);
      }
    };

    const handleReplaceTrackCoverFile = async (
      releaseId: string,
      file: File,
    ) => {
      const compressed = await compressMusicCoverAvatar(file, {
        maxEdge: 220,
        quality: 0.78,
      });
      if (!compressed.ok || !compressed.imageData) {
        onShowBanner?.(
          compressed.error || 'Không thể nén ảnh bìa cho bài nhạc.',
          'err',
        );
        return;
      }
      onUpdatePhone((prev) => ({
        ...prev,
        musicReleases: (prev.musicReleases || []).map((r) =>
          r.id === releaseId
            ? { ...r, coverAvatarData: compressed.imageData }
            : r,
        ),
        trendingVideos: (prev.trendingVideos || []).map((t) =>
          t.releaseId === releaseId
            ? { ...t, thumbnailData: compressed.imageData }
            : t,
        ),
      }));
      onShowBanner?.(
        `Đã cập nhật ảnh bìa avatar cho bài nhạc (~${compressed.approxKb || 16} KB).`,
        'info',
      );
    };

    const handleGenerateTrackCoverWithAi = async (
      release: ShowbizMusicRelease,
    ) => {
      if (generatingTrackCoverId === release.id) return;
      setGeneratingTrackCoverId(release.id);
      try {
        const res = await composeAndGenerateMusicCoverWithAi(state, {
          title: release.title,
          genre: release.genre,
          releaseType: release.releaseType,
          description: release.description,
          artistName: release.artistName,
        });
        onUpdatePhone((prev) => ({
          ...prev,
          musicReleases: (prev.musicReleases || []).map((r) =>
            r.id === release.id
              ? {
                  ...r,
                  coverPrompt: res.coverPrompt,
                  ...(res.coverAvatarData
                    ? { coverAvatarData: res.coverAvatarData }
                    : {}),
                }
              : r,
          ),
          ...(res.coverAvatarData
            ? {
                trendingVideos: (prev.trendingVideos || []).map((t) =>
                  t.releaseId === release.id
                    ? { ...t, thumbnailData: res.coverAvatarData }
                    : t,
                ),
              }
            : {}),
        }));
        onShowBanner?.(res.note, 'info');
      } finally {
        setGeneratingTrackCoverId(null);
      }
    };

    const handleRemoveTrackCoverExplicit = (releaseId: string) => {
      onUpdatePhone((prev) => ({
        ...prev,
        musicReleases: (prev.musicReleases || []).map((r) => {
          if (r.id !== releaseId) return r;
          const next = { ...r };
          delete next.coverAvatarData;
          return next;
        }),
      }));
      onShowBanner?.('Đã gỡ ảnh bìa riêng của bài nhạc này.', 'info');
    };

    const handleDeleteTrackExplicit = (release: ShowbizMusicRelease) => {
      onUpdatePhone((prev) => ({
        ...prev,
        musicReleases: (prev.musicReleases || []).filter(
          (r) => r.id !== release.id,
        ),
        trendingVideos: (prev.trendingVideos || []).filter(
          (t) => t.releaseId !== release.id,
        ),
      }));
      if (selectedReleaseId === release.id) {
        const remaining = musicReleases.filter((r) => r.id !== release.id);
        setSelectedReleaseId(remaining[0]?.id || '');
      }
      onShowBanner?.(`Đã xóa bài "${release.title}" khỏi danh sách nhạc.`, 'info');
    };

    const handleToggleLikeComment = (releaseId: string, commentId: string) => {
      onUpdatePhone((prev) => ({
        ...prev,
        musicReleases: (prev.musicReleases || []).map((r) => {
          if (r.id !== releaseId) return r;
          return {
            ...r,
            comments: (r.comments || []).map((c) => {
              if (c.id !== commentId) return c;
              const nextLiked = !c.likedByMc;
              return {
                ...c,
                likedByMc: nextLiked,
                likes: Math.max(0, c.likes + (nextLiked ? 1 : -1)),
              };
            }),
          };
        }),
      }));
    };

    const handleSubmitMcReply = (release: ShowbizMusicRelease) => {
      const text = (replyDrafts[release.id] || '').trim();
      if (!text) return;
      const mcComment: ShowbizMusicComment = {
        id: `sb_mc_self_${Date.now()}`,
        authorName: release.artistName || mc.name,
        authorHandle: release.artistHandle || mc.handle,
        tone: 'npc',
        badgeLabel: 'Chủ kênh',
        text,
        likes: 1,
        likedByMc: true,
        createdAt: Date.now(),
        storyTimeLabel: storyClockLabel,
        isMc: true,
      };
      onUpdatePhone((prev) => ({
        ...prev,
        musicReleases: (prev.musicReleases || []).map((r) =>
          r.id === release.id
            ? { ...r, comments: [mcComment, ...(r.comments || [])].slice(0, 80) }
            : r,
        ),
      }));
      setReplyDrafts((prev) => ({ ...prev, [release.id]: '' }));
    };

    const handleBridgeReleaseToMainStory = (
      release: ShowbizMusicRelease,
      focus: 'release' | 'comments',
    ) => {
      const prompt = buildMusicReleaseStoryBridgePrompt(
        release,
        mc.realName || mc.name,
        focus,
      );
      onUpdatePhone((prev) => ({
        ...prev,
        musicReleases: (prev.musicReleases || []).map((r) =>
          r.id === release.id ? { ...r, bridgedToStoryAt: Date.now() } : r,
        ),
      }));
      onBridgeToStory(prompt, { autoSend: true });
    };

    const handleBridgeTrendingToMainStory = (item: ShowbizTrendingItem) => {
      const prompt = buildTrendingStoryBridgePrompt(
        item,
        mc.realName || mc.name,
      );
      onUpdatePhone((prev) => ({
        ...prev,
        trendingVideos: (prev.trendingVideos || []).map((t) =>
          t.id === item.id ? { ...t, bridgedToStoryAt: Date.now() } : t,
        ),
      }));
      onBridgeToStory(prompt, { autoSend: true });
    };

    return (
      <div className="space-y-3">
        {/* Hidden inputs strictly for cover avatars (separated from chat pendingImages) */}
        <input
          ref={uploadCoverInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void handlePickDraftCoverFile(file);
          }}
        />
        <input
          ref={trackCoverInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            const targetId = pendingTrackCoverIdRef.current;
            if (file && targetId) {
              void handleReplaceTrackCoverFile(targetId, file);
            }
          }}
        />

        {/* YouTube / Video & Trending App Header */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#101829] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-red-600 to-rose-600 text-white shadow-sm">
                <Play className="ml-0.5 h-4 w-4 fill-current" />
              </div>
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-white">
                  ShowbizTube · Video &amp; Nhạc
                </h3>
                <p className="truncate text-[11px] text-slate-400">
                  {storyClockLabel} · {trendingItems.length} video thịnh hành ·{' '}
                  {musicReleases.length} bài của {mc.name}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleRefreshTrending()}
              disabled={refreshingTrending}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-rose-500/20 px-3 text-xs font-semibold text-rose-100 ring-1 ring-inset ring-rose-400/35 transition-colors hover:bg-rose-500/30 disabled:opacity-50 whitespace-nowrap"
            >
              {refreshingTrending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>Cập nhật Trending</span>
            </button>
          </div>

          {/* Segmented Sub-App Tabs */}
          <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl bg-[#090f1d] p-1 ring-1 ring-white/[0.06]">
            {(
              [
                {
                  id: 'trending' as const,
                  label: 'Top Trending',
                  icon: Flame,
                  count: trendingItems.length,
                },
                {
                  id: 'upload' as const,
                  label: 'Upload nhạc',
                  icon: Upload,
                  count: 0,
                },
                {
                  id: 'my_music' as const,
                  label: 'Nhạc của Main',
                  icon: Music2,
                  count: musicReleases.length,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-rose-500/22 text-white ring-1 ring-inset ring-rose-400/40'
                      : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                  {tab.count > 0 && (
                    <span className="text-[10.5px] opacity-80 tabular-nums">
                      ({tab.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* SUB-TAB 1: REAL-TIME TOP TRENDING */}
        {subTab === 'trending' && (
          <div className="space-y-2.5">
            {trendingItems.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#101829] p-5 text-center">
                <Flame className="mx-auto h-7 w-7 text-rose-400" />
                <p className="mt-2 text-xs font-semibold text-slate-100">
                  Bảng Top Trending chưa được quét cho khung giờ này
                </p>
                <p className="mt-1 text-[11.5px] text-slate-400">
                  Bấm cập nhật để tổng hợp MV, fancam, drama và sản phẩm đang gây sốt theo diễn biến thực tế trong game.
                </p>
                <button
                  type="button"
                  onClick={() => void handleRefreshTrending()}
                  disabled={refreshingTrending}
                  className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-500/25 px-4 text-xs font-semibold text-rose-50 ring-1 ring-inset ring-rose-400/40 hover:bg-rose-500/35 disabled:opacity-50"
                >
                  {refreshingTrending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>Tải Top Trending ngay</span>
                </button>
              </div>
            ) : (
              trendingItems.map((item) => {
                const rankDelta =
                  typeof item.prevRank === 'number'
                    ? item.prevRank - item.rank
                    : null;
                return (
                  <article
                    key={item.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#101829] p-3 transition-colors hover:border-white/[0.15]"
                  >
                    <div className="flex gap-3">
                      <TrendingThumb item={item} />

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400">
                          <span className="font-semibold text-rose-300">
                            {TRENDING_CATEGORY_LABELS[item.category]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{item.publishedLabel}</span>
                          {rankDelta !== null && rankDelta !== 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`inline-flex items-center font-semibold tabular-nums ${
                                  rankDelta > 0
                                    ? 'text-emerald-300'
                                    : 'text-rose-300'
                                }`}
                              >
                                {rankDelta > 0 ? (
                                  <ArrowUpRight className="h-3 w-3" />
                                ) : (
                                  <ArrowDownRight className="h-3 w-3" />
                                )}
                                {Math.abs(rankDelta)}
                              </span>
                            </>
                          )}
                        </div>

                        <h4 className="line-clamp-2 text-[13px] font-bold leading-snug text-slate-50">
                          {item.title}
                        </h4>

                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-300">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <span>{item.channelName}</span>
                            {item.verified && (
                              <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                            )}
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-slate-400 tabular-nums">
                            {formatCompactMediaCount(item.viewsCount)} lượt xem
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-slate-400 tabular-nums">
                            ♥ {formatCompactMediaCount(item.likesCount)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {(item.storyReason || item.summary) && (
                      <p className="mt-2 text-[11.5px] leading-relaxed text-slate-300">
                        {item.storyReason || item.summary}
                      </p>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
                      <div className="flex items-center gap-2 text-[11px] text-slate-400 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="h-3 w-3" />
                          {formatCompactMediaCount(item.commentsCount)} bình luận
                        </span>
                        {item.releaseId && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedReleaseId(item.releaseId!);
                              setSubTab('my_music');
                            }}
                            className="font-semibold text-sky-300 hover:text-sky-200"
                          >
                            Xem bình luận fan →
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleBridgeTrendingToMainStory(item)}
                        className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl bg-sky-500/20 px-3 text-[11.5px] font-semibold text-sky-100 ring-1 ring-inset ring-sky-400/40 transition-colors hover:bg-sky-500/30 whitespace-nowrap"
                      >
                        <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                        <span>Đưa vào truyện</span>
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {/* SUB-TAB 2: UPLOAD MUSIC */}
        {subTab === 'upload' && (
          <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#101829] p-3.5">
            <div className="space-y-0.5">
              <h4 className="text-sm font-bold text-white">
                Đăng tải sản phẩm âm nhạc / Demo / MV
              </h4>
              <p className="text-[11.5px] text-slate-400">
                Bài hát sẽ được lưu vào Danh sách nhạc của {mc.name} kèm ảnh bìa avatar gọn nhẹ và mở luồng bình luận fan thời gian thực.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Tên bài hát / MV
                </span>
                <input
                  type="text"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  maxLength={110}
                  placeholder="VD: Midnight Neon, Đêm Không Ngủ..."
                  className="min-h-[40px] w-full rounded-xl bg-[#090f1d] px-3 text-xs text-slate-100 placeholder:text-slate-500 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-rose-400/50"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Loại phát hành
                </span>
                <select
                  value={releaseTypeDraft}
                  onChange={(e) =>
                    setReleaseTypeDraft(
                      e.target.value as ShowbizMusicReleaseType,
                    )
                  }
                  className="min-h-[40px] w-full rounded-xl bg-[#090f1d] px-3 text-xs text-slate-100 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-rose-400/50"
                >
                  {(
                    Object.entries(RELEASE_TYPE_LABELS) as Array<
                      [ShowbizMusicReleaseType, string]
                    >
                  ).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Phong cách / Thể loại
                </span>
                <input
                  type="text"
                  value={genreDraft}
                  onChange={(e) => setGenreDraft(e.target.value)}
                  maxLength={48}
                  placeholder="VD: Pop / R&B, Hip-Hop, Ballad..."
                  className="min-h-[38px] w-full rounded-xl bg-[#090f1d] px-3 text-xs text-slate-100 placeholder:text-slate-500 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-rose-400/50"
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {GENRE_PRESETS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGenreDraft(g)}
                    className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-medium ring-1 ring-inset transition-colors whitespace-nowrap ${
                      genreDraft === g
                        ? 'bg-rose-500/22 text-rose-100 ring-rose-400/40'
                        : 'bg-white/[0.04] text-slate-300 ring-white/[0.08] hover:bg-white/[0.09]'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Nghệ sĩ / Kênh đăng tải
                </span>
                <input
                  type="text"
                  value={artistDraft}
                  onChange={(e) => setArtistDraft(e.target.value)}
                  maxLength={64}
                  placeholder={mc.name}
                  className="min-h-[38px] w-full rounded-xl bg-[#090f1d] px-3 text-xs text-slate-100 placeholder:text-slate-500 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-rose-400/50"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Tài khoản (@handle)
                </span>
                <input
                  type="text"
                  value={handleDraft}
                  onChange={(e) => setHandleDraft(e.target.value)}
                  maxLength={36}
                  placeholder={mc.handle}
                  className="min-h-[38px] w-full rounded-xl bg-[#090f1d] px-3 text-xs text-slate-100 placeholder:text-slate-500 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-rose-400/50"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-300">
                Mô tả / Lời nổi bật / Concept bài hát
              </span>
              <textarea
                rows={3}
                value={descDraft}
                onChange={(e) => setDescDraft(e.target.value)}
                maxLength={800}
                placeholder="Nhập vài câu lyrics, cảm hứng sáng tác, không khí MV hoặc câu chuyện đằng sau bản thu..."
                className="w-full rounded-xl bg-[#090f1d] p-3 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-rose-400/50"
              />
            </label>

            {/* Dedicated Small Cover Avatar Section */}
            <div className="rounded-xl border border-white/[0.08] bg-[#0a1120] p-3 space-y-2.5">
              <div className="flex items-center gap-3">
                <div className="relative shrink-0">
                  <MusicCoverAvatar
                    src={coverAvatarDraft}
                    title={titleDraft || 'Bìa nhạc'}
                    size="lg"
                  />
                  {coverAvatarDraft && (
                    <button
                      type="button"
                      onClick={() => setCoverAvatarDraft(undefined)}
                      aria-label="Gỡ ảnh bìa nháp"
                      title="Gỡ ảnh bìa nháp"
                      className="absolute -top-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-slate-950/90 text-rose-200 ring-1 ring-rose-400/50 hover:bg-rose-600 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-100">
                    Ảnh bìa nhỏ (Avatar riêng của bài nhạc)
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Tự động nén gọn dạng avatar và lưu tách biệt trong Danh sách nhạc của Main — không bị xóa khi dọn ảnh cũ của màn Truyện.
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={uploadingCoverFile}
                      onClick={() => uploadCoverInputRef.current?.click()}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-white/[0.07] px-2.5 text-[11px] font-semibold text-slate-100 ring-1 ring-inset ring-white/[0.1] hover:bg-white/[0.12] disabled:opacity-50 whitespace-nowrap"
                    >
                      {uploadingCoverFile ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="h-3.5 w-3.5 text-sky-300" />
                      )}
                      <span>Chọn ảnh từ máy</span>
                    </button>

                    <button
                      type="button"
                      disabled={generatingCover}
                      onClick={() => void handleGenerateDraftCover()}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-fuchsia-500/20 px-2.5 text-[11px] font-semibold text-fuchsia-100 ring-1 ring-inset ring-fuchsia-400/35 hover:bg-fuchsia-500/30 disabled:opacity-50 whitespace-nowrap"
                    >
                      {generatingCover ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {canGenImages
                          ? 'AI viết prompt & tạo bìa'
                          : 'AI viết prompt ảnh bìa'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {coverPromptDraft && (
                <div className="rounded-lg bg-white/[0.03] px-2.5 py-2 text-[11px] text-slate-300 ring-1 ring-white/[0.06]">
                  <span className="font-semibold text-fuchsia-200">
                    Prompt ảnh bìa AI:{' '}
                  </span>
                  <span>{coverPromptDraft}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleUploadMusicRelease()}
              disabled={submittingRelease || !titleDraft.trim()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 px-4 text-xs font-bold text-white shadow-lg shadow-rose-950/40 transition-all hover:brightness-110 disabled:opacity-45"
            >
              {submittingRelease ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              <span>
                {submittingRelease
                  ? 'Đang đăng tải & tạo làn sóng bình luận fan...'
                  : 'Đăng tải nhạc & Mở bình luận fan thời gian thực'}
              </span>
            </button>
          </div>
        )}

        {/* SUB-TAB 3: MAIN'S MUSIC LIST + REAL-TIME FAN COMMENTS */}
        {subTab === 'my_music' && (
          <div className="space-y-3">
            {musicReleases.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#101829] p-5 text-center">
                <Music2 className="mx-auto h-7 w-7 text-rose-400" />
                <p className="mt-2 text-xs font-semibold text-slate-100">
                  Danh sách nhạc của {mc.name} đang trống
                </p>
                <p className="mt-1 text-[11.5px] text-slate-400">
                  Upload single, demo hoặc MV đầu tiên để theo dõi lượt view, ảnh bìa riêng và phản ứng fan MXH idol.
                </p>
                <button
                  type="button"
                  onClick={() => setSubTab('upload')}
                  className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-500/25 px-4 text-xs font-semibold text-rose-50 ring-1 ring-inset ring-rose-400/40 hover:bg-rose-500/35"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload bài nhạc đầu tiên</span>
                </button>
              </div>
            ) : (
              <>
                {/* Main's Music Catalog List (each item stores its own protected small cover avatar) */}
                <div className="space-y-2 rounded-2xl border border-white/[0.08] bg-[#101829] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-100 tabular-nums">
                      Danh sách nhạc của {mc.name} ({musicReleases.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setSubTab('upload')}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-rose-500/18 px-2.5 text-[11px] font-semibold text-rose-100 ring-1 ring-inset ring-rose-400/30 hover:bg-rose-500/28 whitespace-nowrap"
                    >
                      <Upload className="h-3 w-3" />
                      <span>Upload thêm</span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {musicReleases.map((rel) => {
                      const isSelected = selectedRelease?.id === rel.id;
                      return (
                        <div
                          key={rel.id}
                          onClick={() => setSelectedReleaseId(rel.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedReleaseId(rel.id);
                            }
                          }}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-xl p-2 transition-colors ${
                            isSelected
                              ? 'bg-rose-500/16 ring-1 ring-inset ring-rose-400/40'
                              : 'bg-[#0a1120] ring-1 ring-inset ring-white/[0.06] hover:bg-[#111c33]'
                          }`}
                        >
                          <MusicCoverAvatar
                            src={rel.coverAvatarData}
                            title={rel.title}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-bold text-slate-50">
                                {rel.title}
                              </span>
                              {rel.trendingRank && (
                                <span className="shrink-0 text-[10.5px] font-bold text-rose-300 tabular-nums">
                                  #{rel.trendingRank}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10.5px] text-slate-400 tabular-nums">
                              <span>{RELEASE_TYPE_LABELS[rel.releaseType]}</span>
                              <span aria-hidden="true">·</span>
                              <span>{rel.genre}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatCompactMediaCount(rel.viewsCount)} view</span>
                              <span aria-hidden="true">·</span>
                              <span>{rel.comments.length} bình luận</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Track Detail + Cover Avatar Controls + Real-Time Idol Fan Comments */}
                {selectedRelease && (
                  <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#101829] p-3.5">
                    <div className="flex items-start gap-3">
                      <MusicCoverAvatar
                        src={selectedRelease.coverAvatarData}
                        title={selectedRelease.title}
                        size="lg"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-400">
                          <span className="font-semibold text-rose-300">
                            {RELEASE_TYPE_LABELS[selectedRelease.releaseType]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{selectedRelease.genre}</span>
                          {selectedRelease.storyTimeLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{selectedRelease.storyTimeLabel}</span>
                            </>
                          )}
                        </div>
                        <h4 className="text-sm font-bold text-white">
                          {selectedRelease.title}
                        </h4>
                        <div className="text-[11.5px] text-slate-300">
                          {selectedRelease.artistName}{' '}
                          <span className="text-slate-400">
                            {selectedRelease.artistHandle}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px] text-slate-300 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Eye className="h-3.5 w-3.5 text-slate-400" />
                            {formatCompactMediaCount(selectedRelease.viewsCount)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Heart className="h-3.5 w-3.5 text-rose-400" />
                            {formatCompactMediaCount(selectedRelease.likesCount)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare className="h-3.5 w-3.5 text-sky-400" />
                            {selectedRelease.comments.length} bình luận
                          </span>
                        </div>
                      </div>
                    </div>

                    {selectedRelease.description && (
                      <p className="rounded-xl bg-[#0a1120] p-2.5 text-xs leading-relaxed text-slate-300 ring-1 ring-white/[0.06]">
                        {selectedRelease.description}
                      </p>
                    )}

                    {selectedRelease.fanBuzzSummary && (
                      <p className="text-[11.5px] text-amber-200/95">
                        Dư luận hiện tại: {selectedRelease.fanBuzzSummary}
                      </p>
                    )}

                    {/* Action Toolbar: Cover controls + Refresh Fan Comments + Bridge to Story */}
                    <div className="flex flex-wrap items-center gap-1.5 border-y border-white/[0.06] py-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handleRefreshTrackFanComments(selectedRelease)
                        }
                        disabled={refreshingReleaseId === selectedRelease.id}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-rose-500/20 px-3 text-[11.5px] font-semibold text-rose-100 ring-1 ring-inset ring-rose-400/35 hover:bg-rose-500/30 disabled:opacity-50 whitespace-nowrap"
                      >
                        {refreshingReleaseId === selectedRelease.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        <span>Làm mới tương tác fan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleBridgeReleaseToMainStory(
                            selectedRelease,
                            'release',
                          )
                        }
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-sky-500/22 px-3 text-[11.5px] font-semibold text-sky-100 ring-1 ring-inset ring-sky-400/40 hover:bg-sky-500/32 whitespace-nowrap"
                      >
                        <BookOpenCheck className="h-3.5 w-3.5" />
                        <span>Đưa bài hát vào truyện</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleBridgeReleaseToMainStory(
                            selectedRelease,
                            'comments',
                          )
                        }
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-indigo-500/20 px-3 text-[11.5px] font-semibold text-indigo-100 ring-1 ring-inset ring-indigo-400/35 hover:bg-indigo-500/30 whitespace-nowrap"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Đưa bình luận fan vào truyện</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          pendingTrackCoverIdRef.current = selectedRelease.id;
                          trackCoverInputRef.current?.click();
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 text-[11px] font-medium text-slate-200 ring-1 ring-inset ring-white/[0.08] hover:bg-white/[0.11] whitespace-nowrap"
                      >
                        <ImagePlus className="h-3.5 w-3.5 text-sky-300" />
                        <span>Đổi bìa</span>
                      </button>

                      <button
                        type="button"
                        disabled={generatingTrackCoverId === selectedRelease.id}
                        onClick={() =>
                          void handleGenerateTrackCoverWithAi(selectedRelease)
                        }
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 text-[11px] font-medium text-fuchsia-200 ring-1 ring-inset ring-white/[0.08] hover:bg-white/[0.11] disabled:opacity-50 whitespace-nowrap"
                      >
                        {generatingTrackCoverId === selectedRelease.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        <span>AI tạo bìa</span>
                      </button>

                      {selectedRelease.coverAvatarData && (
                        <button
                          type="button"
                          onClick={() =>
                            handleRemoveTrackCoverExplicit(selectedRelease.id)
                          }
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white/[0.04] px-2.5 text-[11px] font-medium text-slate-300 ring-1 ring-inset ring-white/[0.08] hover:bg-rose-500/18 hover:text-rose-200 whitespace-nowrap"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Gỡ ảnh bìa</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteTrackExplicit(selectedRelease)
                        }
                        className="ml-auto inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-rose-500/12 px-2.5 text-[11px] font-medium text-rose-200 ring-1 ring-inset ring-rose-400/25 hover:bg-rose-500/22 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Xóa bài</span>
                      </button>
                    </div>

                    {/* Fan Comments Filter Controls */}
                    <div className="space-y-2">
                      <div className="no-scrollbar flex items-center gap-1 overflow-x-auto pb-0.5">
                        {(
                          [
                            { id: 'all', label: 'Tất cả bình luận' },
                            { id: 'fan', label: 'Fan / Đu idol' },
                            { id: 'netizen', label: 'Cộng đồng mạng' },
                            { id: 'hater', label: 'Anti / Tranh cãi' },
                            { id: 'critic', label: 'Chuyên môn' },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setToneFilter(f.id)}
                            className={`min-h-[32px] shrink-0 rounded-lg px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                              toneFilter === f.id
                                ? 'bg-white/[0.14] text-white'
                                : 'bg-white/[0.04] text-slate-400 hover:bg-white/[0.08] hover:text-slate-200'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>

                      {/* Real-time Comment Stream */}
                      <div className="space-y-2">
                        {filteredComments.length === 0 ? (
                          <p className="py-3 text-center text-xs text-slate-400">
                            Chưa có bình luận nào ở nhóm này. Bấm "Làm mới tương tác fan" để xem thêm phản ứng mới.
                          </p>
                        ) : (
                          filteredComments.map((cm) => (
                            <div
                              key={cm.id}
                              className="rounded-xl bg-[#0a1120] p-2.5 ring-1 ring-white/[0.06]"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-x-1.5 text-[11px]">
                                    <span
                                      className={`font-bold ${
                                        cm.isMc ? 'text-sky-300' : 'text-slate-100'
                                      }`}
                                    >
                                      {cm.authorName}
                                    </span>
                                    <span className="text-slate-500">
                                      {cm.authorHandle}
                                    </span>
                                    <span aria-hidden="true" className="text-slate-600">
                                      ·
                                    </span>
                                    <span
                                      className={`font-medium ${getToneTextColor(cm.tone)}`}
                                    >
                                      {getToneLabel(cm.tone, cm.badgeLabel)}
                                    </span>
                                    {cm.storyTimeLabel && (
                                      <>
                                        <span aria-hidden="true" className="text-slate-600">
                                          ·
                                        </span>
                                        <span className="text-slate-500">
                                          {cm.storyTimeLabel}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <p className="mt-1 text-xs leading-relaxed text-slate-200">
                                    {cm.text}
                                  </p>
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleToggleLikeComment(
                                      selectedRelease.id,
                                      cm.id,
                                    )
                                  }
                                  aria-label="Thả tim bình luận"
                                  className={`inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold tabular-nums transition-colors ${
                                    cm.likedByMc
                                      ? 'bg-rose-500/20 text-rose-200'
                                      : 'text-slate-400 hover:bg-white/[0.06] hover:text-rose-200'
                                  }`}
                                >
                                  <Heart
                                    className={`h-3.5 w-3.5 ${
                                      cm.likedByMc ? 'fill-current' : ''
                                    }`}
                                  />
                                  <span>{formatCompactMediaCount(cm.likes)}</span>
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      {/* Inline Reply from Main */}
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={replyDrafts[selectedRelease.id] || ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({
                              ...prev,
                              [selectedRelease.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSubmitMcReply(selectedRelease);
                            }
                          }}
                          placeholder={`Trả lời fan với tư cách ${selectedRelease.artistName}...`}
                          className="min-h-[40px] min-w-0 flex-1 rounded-xl bg-[#090f1d] px-3 text-xs text-slate-100 placeholder:text-slate-500 ring-1 ring-inset ring-white/[0.08] focus:outline-none focus:ring-rose-400/50"
                        />
                        <button
                          type="button"
                          onClick={() => handleSubmitMcReply(selectedRelease)}
                          disabled={!(replyDrafts[selectedRelease.id] || '').trim()}
                          className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl bg-white/[0.08] px-3 text-xs font-semibold text-slate-100 ring-1 ring-inset ring-white/[0.1] hover:bg-white/[0.14] disabled:opacity-40 whitespace-nowrap"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>Gửi</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  });
